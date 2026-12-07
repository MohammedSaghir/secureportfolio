import { getAddress, getBytes, hexlify, keccak256, verifyMessage } from 'ethers';

const encoder = new TextEncoder();
const header = encoder.encode('SPG1');
const ivLength = 12;
const tagLength = 16;
const rsa = { name: 'RSA-OAEP', hash: 'SHA-256' };

export async function encryptArchive(zip) {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(ivLength));
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: header, tagLength: tagLength * 8,
  }, aes, zip));
  const encrypted = new Uint8Array(header.length + iv.length + ciphertext.length);
  encrypted.set(header);
  encrypted.set(iv, header.length);
  encrypted.set(ciphertext, header.length + iv.length);
  return { encrypted, key: hexlify(key), hash: keccak256(encrypted) };
}

export async function decryptArchive(encrypted, key) {
  if (encrypted.length < header.length + ivLength + tagLength
      || !header.every((value, i) => encrypted[i] === value)) {
    throw new Error('Format SPG1 invalide.');
  }

  const raw = getBytes(key.trim());
  if (raw.length !== 32) throw new Error('La clé AES doit contenir 32 octets.');
  const ivEnd = header.length + ivLength;
  const aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({
      name: 'AES-GCM',
      iv: encrypted.subarray(header.length, ivEnd),
      additionalData: header,
      tagLength: tagLength * 8,
    }, aes, encrypted.subarray(ivEnd)));
  } catch {
    throw new Error('Authentification AES-GCM échouée.');
  }
}

function keyMessage(recruiter, publicKey) {
  return `SecurePortfolio — clé publique de recrutement\nAdresse : ${getAddress(recruiter)}\nEmpreinte : ${keccak256(getBytes(publicKey))}`;
}

export async function generateRecruiterIdentity(signer) {
  const recruiter = getAddress(await signer.getAddress());
  const pair = await crypto.subtle.generateKey({
    ...rsa, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]),
  }, true, ['encrypt', 'decrypt']);
  const publicKey = hexlify(new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey)));
  const request = { recruiter, publicKey, signature: await signer.signMessage(keyMessage(recruiter, publicKey)) };
  const privateKey = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const sessionKey = await crypto.subtle.importKey('pkcs8', privateKey, rsa, false, ['decrypt']);
  return { request, privateKey: sessionKey };
}

function envelopeLabel(context) {
  return encoder.encode(JSON.stringify([
    'SecurePortfolio/v1', String(context.chainId), getAddress(context.contract),
    getAddress(context.candidate), getAddress(context.recruiter), context.hash.toLowerCase(),
  ]));
}

export async function wrapKey(key, request, context) {
  const recruiter = getAddress(request.recruiter);
  if (recruiter !== getAddress(context.recruiter)
      || verifyMessage(keyMessage(recruiter, request.publicKey), request.signature) !== recruiter) {
    throw new Error('La signature ne correspond pas au portefeuille du recruteur.');
  }
  const raw = getBytes(key);
  if (raw.length !== 32) throw new Error('La clé AES doit contenir 32 octets.');
  const publicKey = await crypto.subtle.importKey('spki', getBytes(request.publicKey), rsa, false, ['encrypt']);
  const wrapped = await crypto.subtle.encrypt({ name: rsa.name, label: envelopeLabel(context) }, publicKey, raw);
  return { format: 'SecurePortfolio/v1', wrapped: hexlify(new Uint8Array(wrapped)) };
}

export async function unwrapKey(envelope, privateKey, context) {
  if (envelope.format !== 'SecurePortfolio/v1') throw new Error('Enveloppe de clé inconnue.');
  try {
    const raw = await crypto.subtle.decrypt({
      name: rsa.name, label: envelopeLabel(context),
    }, privateKey, getBytes(envelope.wrapped));
    if (raw.byteLength !== 32) throw new Error();
    return hexlify(new Uint8Array(raw));
  } catch {
    throw new Error('Enveloppe invalide pour ce recruteur, ce contrat ou cette version.');
  }
}
