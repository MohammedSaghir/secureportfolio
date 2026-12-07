import { readFile, writeFile } from 'node:fs/promises';
import { ContractFactory, JsonRpcProvider } from 'ethers';
import { compile } from './compile.js';

const provider = new JsonRpcProvider('http://127.0.0.1:8545');
try {
  if ((await provider.getNetwork()).chainId !== 1337n) throw new Error('Ganache local (1337) requis.');
  const { abi, bytecode } = await compile();
  const contract = await new ContractFactory(abi, bytecode, await provider.getSigner(0)).deploy();
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  const filename = '.env.local';
  const previous = await readFile(filename, 'utf8').catch(error => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const preserved = previous.split('\n').filter(line => line && !/^VITE_(CHAIN_ID|CONTRACT_ADDRESS)=/.test(line));
  await writeFile(filename, [...preserved, 'VITE_CHAIN_ID=1337', `VITE_CONTRACT_ADDRESS=${address}`, ''].join('\n'));
  console.log(`Contrat local : ${address}`);
} finally {
  provider.destroy();
}
