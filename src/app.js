import { BrowserProvider, Contract, getAddress, keccak256 } from 'ethers';
import abi from './secureportfolio-abi.json';
import deployment from './deployment.json';
import { categories, makeArchive, maxDossierBytes } from './dossier.js';
import { decryptArchive, encryptArchive, generateRecruiterIdentity, unwrapKey, wrapKey } from './crypto.js';
import { downloadEncrypted, uploadToLocalIpfs, uploadToPinata, validCid } from './ipfs.js';
import './style.css';

const $ = id => document.getElementById(id);
const local = import.meta.env.DEV && import.meta.env.VITE_CHAIN_ID === '1337';
const chainId = local ? 1337 : deployment.chainId;
const chainHex = '0x' + chainId.toString(16);
const network = local ? 'Ganache local' : 'Ethereum Sepolia';
const chainOptions = {
  chainId: chainHex,
  chainName: network,
  nativeCurrency: { name: local ? 'ETH local' : 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: [local ? 'http://127.0.0.1:8545' : 'https://ethereum-sepolia-rpc.publicnode.com'],
  ...(local ? {} : { blockExplorerUrls: ['https://sepolia.etherscan.io'] }),
};
const contractAddress = getAddress(local ? import.meta.env.VITE_CONTRACT_ADDRESS : deployment.address);
const gateway = local ? 'http://127.0.0.1:8787/ipfs' : 'https://indigo-broad-lark-414.mypinata.cloud/ipfs';
const state = { wallet: null, account: null, contract: null, epoch: 0, docs: [], profile: {}, archive: null, identities: new Map() };
const wallets = new Map();

window.addEventListener('eip6963:announceProvider', ({ detail }) => {
  wallets.set(detail.info.rdns, detail.provider);
});
window.dispatchEvent(new Event('eip6963:requestProvider'));

$('network-label').textContent = network;
$('signed-field').hidden = local;
for (const [value, label] of Object.entries(categories)) $('category').add(new Option(label, value));

function status(id, message, kind = '') {
  const output = $(id);
  output.hidden = !message;
  output.textContent = message;
  output.classList.toggle('error', kind === 'error');
}

function details(id, entries) {
  const list = $(id);
  list.hidden = !entries.length;
  list.replaceChildren();
  for (const [label, value] of entries) {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = label;
    if (value instanceof Node) dd.append(value);
    else dd.textContent = value;
    list.append(dt, dd);
  }
}

function readable(error) {
  const message = error.reason ?? error.shortMessage ?? error.message ?? 'Une erreur est survenue.';
  const messages = {
    'Recruiter not authorized': 'Accès refusé — recruteur non autorisé.',
    'Portfolio not found': 'Aucun portfolio pour cette adresse.',
    'Portfolio already exists': 'Ce portefeuille a déjà un dossier. Utilisez la nouvelle version.',
    'Already authorized': 'Ce recruteur dispose déjà d’un accès.',
    'Request pending': 'Une demande est déjà en attente.',
  };
  for (const [reason, translation] of Object.entries(messages)) {
    if (message.includes(reason)) return translation;
  }
  if (error.code === 'ACTION_REJECTED' || error.code === 4001) return 'Action refusée dans MetaMask.';
  if (error.code === 'INVALID_ARGUMENT' && error.argument === 'address') return 'Adresse Ethereum invalide.';
  return message;
}

function act(id, output, callback) {
  const control = $(id);
  control.addEventListener(control.type === 'file' ? 'change' : 'click', async () => {
    const epoch = state.epoch;
    control.disabled = true;
    status(output, '');
    const report = (message, kind) => {
      if (epoch === state.epoch || id === 'connect') status(output, message, kind);
    };
    try {
      await callback(report);
    } catch (error) {
      report(readable(error), 'error');
    } finally {
      control.disabled = false;
    }
  });
}

function clearReads() {
  for (const id of ['read-details', 'verify-details']) details(id, []);
  $('verify-empty').hidden = false;
  for (const id of ['recruiter-status', 'decrypt-status', 'verify-status', 'access-status', 'candidate-status']) status(id, '');
}

function setWallet(account, contract) {
  state.epoch++;
  clearReads();
  state.account = account;
  state.contract = contract;
  $('connect').textContent = account ? `${account.slice(0, 8)}…${account.slice(-6)}` : 'Connecter MetaMask';
  $('connect').title = account ?? '';
}

function pickWallet() {
  return wallets.get('io.metamask')
    ?? window.ethereum?.providers?.find(candidate => candidate.isMetaMask && !candidate.isBraveWallet)
    ?? (window.ethereum?.isMetaMask ? window.ethereum : null);
}

async function refreshWallet(accounts) {
  const wallet = state.wallet;
  const chain = await wallet.request({ method: 'eth_chainId' });
  if (BigInt(chain) !== BigInt(chainId) || !accounts.length) {
    setWallet(null, null);
    return;
  }
  const account = getAddress(accounts[0]);
  const provider = new BrowserProvider(wallet);
  setWallet(account, new Contract(contractAddress, abi, await provider.getSigner(account)));
}

act('connect', 'wallet-status', async report => {
  const wallet = pickWallet();
  if (!wallet) throw new Error('MetaMask est nécessaire pour accéder au contrat.');
  if (wallet !== state.wallet) {
    state.wallet = wallet;
    const refresh = async () => {
      setWallet(null, null);
      try {
        await refreshWallet(await wallet.request({ method: 'eth_accounts' }));
      } catch (error) {
        status('wallet-status', readable(error), 'error');
      }
    };
    wallet.on('accountsChanged', refresh);
    wallet.on('chainChanged', refresh);
  }
  if (BigInt(await wallet.request({ method: 'eth_chainId' })) !== BigInt(chainId)) {
    try {
      await wallet.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: chainHex }] });
    } catch (error) {
      if (error.code !== 4902 && error.data?.originalError?.code !== 4902) throw error;
      await wallet.request({ method: 'wallet_addEthereumChain', params: [chainOptions] });
      await wallet.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: chainHex }] });
    }
  }
  await refreshWallet(await wallet.request({ method: 'eth_requestAccounts' }));
  if (!state.account) throw new Error(`Sélectionnez ${network} dans MetaMask.`);
  report(`Portefeuille connecté sur ${network}.`);
});

function connected() {
  if (!state.account || !state.contract) throw new Error(`Connectez MetaMask sur ${network}.`);
  return { account: state.account, contract: state.contract, epoch: state.epoch };
}

function requireCurrent(session) {
  if (session.epoch !== state.epoch) throw new Error('Le compte ou le réseau a changé. Recommencez l’action.');
}

function download(bytes, filename, type = 'application/octet-stream') {
  const link = document.createElement('a');
  const object = URL.createObjectURL(new Blob([bytes], { type }));
  link.href = object;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(object), 30000);
}

function localFile(id) {
  const file = $(id).files[0];
  if (!file) throw new Error('Sélectionnez le fichier demandé.');
  return file;
}

async function encryptedFile(id) {
  const file = localFile(id);
  if (file.size > maxDossierBytes + 1024 * 1024) throw new Error('Le fichier dépasse la taille du dossier autorisée.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < 32 || new TextDecoder().decode(bytes.subarray(0, 4)) !== 'SPG1') {
    throw new Error('Sélectionnez une archive SecurePortfolio SPG1.');
  }
  return bytes;
}

function drawDocs() {
  const files = $('documents');
  files.replaceChildren();
  state.docs.forEach(({ name }, index) => {
    const item = document.createElement('li');
    const label = document.createElement('span');
    const remove = document.createElement('button');
    label.textContent = name;
    remove.textContent = 'Retirer';
    remove.setAttribute('aria-label', `Retirer ${name}`);
    remove.addEventListener('click', () => {
      state.docs.splice(index, 1);
      drawDocs();
    });
    item.append(label, remove);
    files.append(item);
  });
  $('document-count').textContent = state.docs.length ? `${state.docs.length} PDF dans le dossier` : 'Aucun PDF ajouté.';
}

async function addDocs(files) {
  const total = sumSize(state.docs.map(doc => doc.file)) + sumSize(files.map(doc => doc.file));
  if (total > maxDossierBytes) throw new Error('Le dossier dépasse 48 Mio.');
  state.docs.push(...files);
  drawDocs();
}

function sumSize(files) {
  return files.reduce((total, file) => total + file.size, 0);
}

function setProfile(profile) {
  state.profile = profile;
  const candidate = profile.candidate ?? {};
  $('full-name').value = candidate.name ?? '';
  $('email').value = candidate.email ?? '';
  $('headline').value = candidate.headline ?? '';
  $('education').value = typeof profile.education === 'string' ? profile.education
    : profile.education?.map(row => Object.values(row).join(' · ')).join('\n') ?? '';
  $('experience').value = typeof profile.experience === 'string' ? profile.experience
    : profile.experience?.map(row => Object.values(row).join(' · ')).join('\n') ?? '';
  $('education').dataset.imported = $('education').value;
  $('experience').dataset.imported = $('experience').value;
}

act('folder', 'candidate-status', async report => {
  const files = Array.from($('folder').files);
  if (!files.length) return;
  const json = files.find(file => file.name === 'candidate-portfolio.json');
  const profile = json ? JSON.parse(await json.text()) : {};
  const docs = files.filter(file => file.name.toLowerCase().endsWith('.pdf')).map(file => ({
    file, name: file.name, category: file.webkitRelativePath.split('/').at(-2),
  }));
  if (!docs.length || docs.some(doc => !Object.hasOwn(categories, doc.category))) {
    throw new Error('Importez un dossier contenant les sous-dossiers des catégories SecurePortfolio.');
  }
  if (sumSize(docs.map(doc => doc.file)) > maxDossierBytes) throw new Error('Le dossier dépasse 48 Mio.');
  state.docs = docs;
  setProfile(profile);
  drawDocs();
  report(`Dossier importé avec ${docs.length} PDF.`);
});

act('pdfs', 'candidate-status', async () => {
  const files = Array.from($('pdfs').files);
  await addDocs(files.map(file => ({ file, name: file.name, category: $('category').value })));
  $('pdfs').value = '';
});

function pinState(archive) {
  state.archive = archive;
  $('cid').value = '';
  $('candidate-key-file').value = '';
  $('save-encrypted').disabled = false;
  $('save-key').disabled = !archive.key;
  details('archive-details', [
    ['Chiffrement', 'AES-256-GCM · IV 12 octets · tag 16 octets'],
    ['Taille', `${archive.encrypted.length.toLocaleString('fr-FR')} octets`],
    ['Keccak-256', archive.hash],
  ]);
}

act('encrypt', 'candidate-status', async report => {
  const email = $('email');
  if (!email.checkValidity()) throw new Error('L’adresse électronique n’est pas valide.');
  const profile = {
    ...state.profile,
    candidate: {
      ...state.profile.candidate,
      name: $('full-name').value.trim(), email: email.value.trim(), headline: $('headline').value.trim(),
    },
  };
  for (const id of ['education', 'experience']) {
    if ($(id).value !== $(id).dataset.imported) profile[id] = $(id).value.trim();
  }
  const docs = await Promise.all(state.docs.map(async ({ file, ...rest }) => ({
    ...rest, data: new Uint8Array(await file.arrayBuffer()),
  })));
  pinState(await encryptArchive(await makeArchive(profile, docs)));
  report('Archive chiffrée dans le navigateur. Sauvegardez la clé locale avant de fermer cet onglet.');
});

act('candidate-encrypted', 'candidate-status', async report => {
  const encrypted = await encryptedFile('candidate-encrypted');
  pinState({ encrypted, hash: keccak256(encrypted), key: null });
  report('Archive importée et empreinte recalculée.');
});
$('save-encrypted').addEventListener('click', () => download(state.archive.encrypted, 'candidate-dossier.enc'));
$('save-key').addEventListener('click', () => download(state.archive.key + '\n', 'candidate-key.hex', 'text/plain'));

function requireArchive() {
  if (!state.archive) throw new Error('Chiffrez ou importez d’abord une archive.');
  return state.archive;
}

act('pin', 'candidate-status', async report => {
  const { encrypted } = requireArchive();
  report('Envoi de l’archive chiffrée en cours…');
  const url = $('signed-url');
  const cid = local ? await uploadToLocalIpfs(encrypted, gateway) : await uploadToPinata(encrypted, url.value.trim());
  url.value = '';
  $('cid').value = cid;
  report(`Archive enregistrée sur IPFS. CID ${cid}`);
});

function explorerLink(hash) {
  const a = document.createElement('a');
  a.textContent = hash;
  a.href = 'https://sepolia.etherscan.io/tx/' + hash;
  a.target = '_blank';
  a.rel = 'noreferrer';
  return a;
}

async function send(session, method, args, report) {
  requireCurrent(session);
  report('Confirmez la transaction dans MetaMask…');
  const transaction = await session.contract[method](...args);
  report(`Transaction envoyée · ${transaction.hash}`);
  const receipt = await transaction.wait();
  report(`Transaction confirmée · bloc ${receipt.blockNumber} · ${transaction.hash}`);
  return transaction.hash;
}

for (const [id, method] of [['publish', 'createPortfolio'], ['update', 'updatePortfolio']]) {
  act(id, 'candidate-status', async report => {
    const session = connected();
    const { hash } = requireArchive();
    const cid = validCid($('cid').value);
    report('Contrôle de l’archive disponible à ce CID…');
    if (keccak256(await downloadEncrypted(cid, gateway)) !== hash) {
      throw new Error('Le fichier IPFS diffère de l’archive sélectionnée.');
    }
    const tx = await send(session, method, [cid, hash], report);
    requireCurrent(session);
    details('archive-details', [
      ['CID', cid], ['Keccak-256', hash], ['Transaction', local ? tx : explorerLink(tx)],
    ]);
  });
}

function address(id) {
  const value = $(id).value.trim();
  if (!value) throw new Error('Saisissez l’adresse Ethereum.');
  return getAddress(value);
}

for (const [id, method] of [['authorize', 'authorizeRecruiter'], ['revoke', 'revokeRecruiter']]) {
  act(id, 'access-status', async report => {
    const session = connected();
    const recruiter = address('recruiter-address');
    const tx = await send(session, method, [recruiter], report);
    requireCurrent(session);
    const permission = await session.contract.isRecruiterAuthorized(session.account, recruiter);
    report(`Autorisation : ${permission} · transaction ${tx}`);
  });
}

act('permission', 'access-status', async report => {
  const { account, contract } = connected();
  const recruiter = address('recruiter-address');
  const allowed = await contract.isRecruiterAuthorized(account, recruiter);
  const pending = await contract.accessRequested(account, recruiter);
  report(`Autorisation : ${allowed} · demande en attente : ${pending}`);
});

const keyContext = (candidate, recruiter, hash) => ({
  candidate, recruiter, hash, contract: contractAddress, chainId,
});

act('wrap', 'access-status', async report => {
  const session = connected();
  const recruiter = address('recruiter-address');
  const { key, hash, encrypted } = requireArchive();
  const request = JSON.parse(await localFile('public-key-file').text());
  if (!await session.contract.isRecruiterAuthorized(session.account, recruiter)) {
    throw new Error('Autorisez ce recruteur avant de partager la clé.');
  }
  const reference = await session.contract.getPortfolio(session.account);
  if (reference.portfolioHash !== hash) throw new Error('Cette archive ne correspond pas à la version inscrite.');
  const rawKey = key ?? (await localFile('candidate-key-file').text()).trim();
  if (!key) await decryptArchive(encrypted, rawKey);
  const envelope = await wrapKey(rawKey, request, keyContext(session.account, recruiter, hash));
  requireCurrent(session);
  download(JSON.stringify(envelope, null, 2), 'candidate-key.wrap.json', 'application/json');
  report('Enveloppe chiffrée pour le portefeuille autorisé.');
});

act('request', 'recruiter-status', async report => {
  await send(connected(), 'requestAccess', [address('candidate-address')], report);
});

function referenceDetails(p) {
  return [
    ['CID', p.ipfsCID], ['Keccak-256', p.portfolioHash], ['Version', p.version.toString()],
    ['Création', new Date(Number(p.createdAt) * 1000).toLocaleString('fr-FR')],
    ['Mise à jour', new Date(Number(p.updatedAt) * 1000).toLocaleString('fr-FR')],
  ];
}

act('read', 'recruiter-status', async report => {
  details('read-details', []);
  const session = connected();
  const candidate = address('candidate-address');
  const p = await session.contract.getPortfolio(candidate);
  requireCurrent(session);
  details('read-details', referenceDetails(p));
  $('verify-address').value = candidate;
  report('Accès autorisé · référence lue sur la blockchain.');
});

$('candidate-address').addEventListener('input', () => details('read-details', []));
$('verify-address').addEventListener('input', clearVerification);
$('verify-file').addEventListener('change', clearVerification);

function clearVerification() {
  details('verify-details', []);
  $('verify-empty').hidden = false;
  status('verify-status', '');
}

act('identity', 'decrypt-status', async report => {
  const session = connected();
  report('Signez l’empreinte de la clé publique dans MetaMask…');
  const identity = await generateRecruiterIdentity(session.contract.runner);
  requireCurrent(session);
  state.identities.set(session.account, identity.privateKey);
  download(JSON.stringify(identity.request, null, 2), 'recruiter-public-key.json', 'application/json');
  report('Clé publique signée exportée. La clé privée reste en mémoire dans cet onglet.');
});

async function checkFile(session, candidate, encrypted) {
  const p = await session.contract.getPortfolio(candidate);
  const bytes = encrypted ?? await downloadEncrypted(p.ipfsCID, gateway);
  const hash = keccak256(bytes);
  const valid = hash === p.portfolioHash && await session.contract.isPortfolioHashValid(candidate, hash);
  return { p, bytes, hash, valid };
}

act('decrypt', 'decrypt-status', async report => {
  const session = connected();
  const candidate = address('candidate-address');
  report('Téléchargement IPFS et vérification Keccak-256…');
  const { p, bytes, valid } = await checkFile(session, candidate);
  if (!valid) throw new Error('Empreinte différente. Déchiffrement interrompu.');
  let key;
  if ($('envelope-file').files.length) {
    const privateKey = state.identities.get(session.account);
    if (!privateKey) throw new Error('La clé privée de session est introuvable. Générez une nouvelle clé et demandez une nouvelle enveloppe.');
    const envelope = JSON.parse(await localFile('envelope-file').text());
    key = await unwrapKey(envelope, privateKey, keyContext(candidate, session.account, p.portfolioHash));
  } else {
    key = (await localFile('recruiter-key-file').text()).trim();
  }
  const zip = await decryptArchive(bytes, key);
  requireCurrent(session);
  await session.contract.getPortfolio(candidate);
  requireCurrent(session);
  download(zip, 'candidate-dossier-decrypted.zip', 'application/zip');
  report('Intégrité confirmée · archive ZIP déchiffrée et authentifiée.');
});

async function verify(report) {
  clearVerification();
  const session = connected();
  const candidate = address('verify-address');
  report('Calcul de l’empreinte Keccak-256…');
  const encrypted = $('verify-file').files.length ? await encryptedFile('verify-file') : null;
  const result = await checkFile(session, candidate, encrypted);
  const history = await session.contract.getPortfolioHistory(candidate);
  requireCurrent(session);
  $('verify-empty').hidden = true;
  details('verify-details', [
    ...referenceDetails(result.p),
    ['Hash calculé', result.hash],
    ['Historique', history.map(p => `v${p.version} · ${p.ipfsCID}`).join(' ; ')],
  ]);
  report(result.valid ? 'Intégrité confirmée · les empreintes correspondent.' : 'Intégrité rejetée · les empreintes diffèrent.',
    result.valid ? '' : 'error');
  return { session, candidate, ...result };
}

act('verify', 'verify-status', verify);
act('record', 'verify-status', async report => {
  const { session, candidate, hash } = await verify(report);
  await send(session, 'verifyPortfolio', [candidate, hash], report);
});

for (const link of document.querySelectorAll('nav button[data-view]')) {
  link.addEventListener('click', () => {
    for (const view of document.querySelectorAll('.view')) view.hidden = view.id !== link.dataset.view;
    for (const button of document.querySelectorAll('nav button')) button.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'page');
  });
}
