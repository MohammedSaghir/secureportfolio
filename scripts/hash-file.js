import { readFile } from 'node:fs/promises';
import { keccak256 } from 'ethers';

const file = process.argv[2] ?? 'demo/candidate-dossier.enc';
const hash = keccak256(await readFile(file));
const expected = process.argv[3];
console.log(`Keccak-256 : ${hash}`);
if (expected) {
  const valid = hash.toLowerCase() === expected.toLowerCase();
  console.log(valid ? 'Intégrité confirmée.' : 'Empreinte différente.');
  process.exitCode = valid ? 0 : 1;
}
