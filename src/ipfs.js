import { CID } from 'multiformats/cid';

export function validCid(value) {
  try {
    return CID.parse(value.trim()).toString();
  } catch {
    throw new Error('CID IPFS invalide.');
  }
}

export async function uploadToPinata(encrypted, signedUrl) {
  const url = new URL(signedUrl);
  if (url.protocol !== 'https:' || url.hostname !== 'uploads.pinata.cloud') {
    throw new Error('Saisissez une URL d’envoi signée de uploads.pinata.cloud.');
  }
  const body = new FormData();
  body.append('network', 'public');
  body.append('file', new Blob([encrypted], { type: 'application/octet-stream' }), 'candidate-dossier.enc');
  const response = await fetch(url, { method: 'POST', body });
  if (!response.ok) throw new Error(`Envoi Pinata refusé (HTTP ${response.status}).`);
  return validCid((await response.json()).data.cid);
}

export async function downloadEncrypted(cid, gateway) {
  const url = new URL(`${gateway.replace(/\/+$/, '')}/${validCid(cid)}`);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new Error('La passerelle IPFS doit utiliser HTTPS.');
  }
  const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error(`Téléchargement IPFS refusé (HTTP ${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
}

export async function uploadToLocalIpfs(encrypted, gateway) {
  const response = await fetch(new URL('/add', gateway), {
    method: 'POST', body: encrypted, headers: { 'Content-Type': 'application/octet-stream' },
  });
  if (!response.ok) throw new Error(`Stockage IPFS local indisponible (HTTP ${response.status}).`);
  return validCid((await response.json()).cid);
}
