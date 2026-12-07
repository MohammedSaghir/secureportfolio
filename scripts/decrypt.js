import { readFile, writeFile } from 'node:fs/promises';
import { keccak256 } from 'ethers';
import { decryptArchive } from '../src/crypto.js';

const [input = 'demo/candidate-dossier.enc', keyPath = 'demo/candidate-key.hex',
  output = 'demo/candidate-dossier-decrypted.zip', expectedHash] = process.argv.slice(2);
const encrypted = await readFile(input);
if (expectedHash && keccak256(encrypted).toLowerCase() !== expectedHash.toLowerCase()) {
  throw new Error('Le hash diffère de l’empreinte de référence.');
}
const archive = await decryptArchive(encrypted, await readFile(keyPath, 'utf8'));
await writeFile(output, archive, { flag: 'wx', mode: 0o600 });
console.log(`Archive authentifiée : ${output}`);
