import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import solc from 'solc';

export async function compile() {
  const filename = 'SecurePortfolio.sol';
  const content = await readFile(new URL('../contracts/' + filename, import.meta.url), 'utf8');
  const result = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: { [filename]: { content } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'shanghai',
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
    },
  })));
  if (result.errors?.some(({ severity }) => severity === 'error')) {
    throw new Error(result.errors.map(({ formattedMessage }) => formattedMessage).join('\n'));
  }
  const { abi, evm } = result.contracts[filename].SecurePortfolio;
  return { abi, bytecode: '0x' + evm.bytecode.object };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const artifact = await compile();
  await mkdir(new URL('../src/', import.meta.url), { recursive: true });
  await writeFile(new URL('../src/secureportfolio-abi.json', import.meta.url), JSON.stringify(artifact.abi, null, 2) + '\n');
  console.log(`SecurePortfolio.sol compilé avec ${solc.version()} | ${(artifact.bytecode.length - 2) / 2} octets de bytecode`);
}
