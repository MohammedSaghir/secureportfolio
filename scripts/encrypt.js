import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { categories, makeArchive } from '../src/dossier.js';
import { encryptArchive } from '../src/crypto.js';

const source = process.argv[2] ?? 'Candidate_Dossier';
const output = process.argv[3] ?? 'demo';
const portfolio = JSON.parse(await readFile(join(source, 'candidate-portfolio.json'), 'utf8'));
const docs = [];

for (const category of Object.keys(categories)) {
  const path = join(source, category);
  const files = await readdir(path).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  for (const name of files.filter(file => file.toLowerCase().endsWith('.pdf')).sort()) {
    docs.push({ category, name, data: await readFile(join(path, name)) });
  }
}

const { encrypted, key, hash } = await encryptArchive(await makeArchive(portfolio, docs));
await mkdir(output, { recursive: true, mode: 0o700 });
const encryptedPath = join(output, 'candidate-dossier.enc');
const keyPath = join(output, 'candidate-key.hex');
await writeFile(keyPath, key + '\n', { flag: 'wx', mode: 0o600 });
await writeFile(encryptedPath, encrypted, { mode: 0o600 });
console.log(`AES-256-GCM : ${docs.length} PDF et 1 JSON chiffrés`);
console.log(`Conteneur SPG1 | IV 12 octets | tag 16 octets | ${encrypted.length} octets`);
console.log(`Dossier : ${encryptedPath}`);
console.log(`Clé locale : ${keyPath}`);
console.log(`Keccak-256 : ${hash}`);
