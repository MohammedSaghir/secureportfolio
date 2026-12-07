import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContractFactory, BrowserProvider, Wallet, keccak256 } from 'ethers';
import ganache from 'ganache';
import JSZip from 'jszip';
import { unixfs } from '@helia/unixfs';
import { MemoryBlockstore } from 'blockstore-core';
import { compile } from './compile.js';
import { makeArchive } from '../src/dossier.js';
import { decryptArchive, encryptArchive, generateRecruiterIdentity, unwrapKey, wrapKey } from '../src/crypto.js';

test('Archive, UnixFS, création, demande, autorisation, intégrité, rotation et révocation', async () => {
  const rpc = ganache.provider({ logging: { quiet: true }, wallet: { deterministic: true } });
  const provider = new BrowserProvider(rpc, undefined, { cacheTimeout: -1, pollingInterval: 50 });
  try {
    const [candidate, recruiter, outsider] = await Promise.all([0, 1, 2].map(i => provider.getSigner(i)));
    const { abi, bytecode } = await compile();
    const contract = await new ContractFactory(abi, bytecode, candidate).deploy();
    await contract.waitForDeployment();
    const recruiterContract = contract.connect(recruiter);
    const pdf = new TextEncoder().encode('%PDF-1.4\nfixture locale');
    const zip = await makeArchive({ candidate: { name: 'Nour', email: 'nour@example.com' } },
      [{ category: '01_Personal_Documents', name: 'CV.pdf', data: pdf }]);
    const { encrypted, key, hash } = await encryptArchive(zip);
    const fs = unixfs({ blockstore: new MemoryBlockstore() });
    const cid = await fs.addBytes(encrypted);
    const receipt = await (await contract.createPortfolio(cid.toString(), hash)).wait();
    assert.equal(contract.interface.parseLog(receipt.logs[0]).name, 'PortfolioCreated');
    await assert.rejects(recruiterContract.getPortfolio(candidate.address), /Recruiter not authorized/);
    await (await recruiterContract.requestAccess(candidate.address)).wait();
    assert.equal(await contract.accessRequested(candidate.address, recruiter.address), true);
    await (await contract.authorizeRecruiter(recruiter.address)).wait();
    assert.equal(await contract.accessRequested(candidate.address, recruiter.address), false);
    assert.equal(await contract.isRecruiterAuthorized(candidate.address, recruiter.address), true);
    await assert.rejects(contract.connect(outsider).getPortfolio(candidate.address), /Recruiter not authorized/);
    const reference = await recruiterContract.getPortfolio(candidate.address);
    assert.equal(reference.ipfsCID, cid.toString());
    assert.equal(reference.version, 1n);

    const chunks = [];
    for await (const chunk of fs.cat(cid)) chunks.push(chunk);
    const downloaded = new Uint8Array(Buffer.concat(chunks));
    assert.equal(keccak256(downloaded), reference.portfolioHash);
    assert.equal(await recruiterContract.isPortfolioHashValid(candidate.address, keccak256(downloaded)), true);
    const eoa = new Wallet(rpc.getInitialAccounts()[recruiter.address.toLowerCase()].secretKey);
    const identity = await generateRecruiterIdentity(eoa);
    const context = {
      chainId: 1337, contract: await contract.getAddress(), candidate: candidate.address,
      recruiter: recruiter.address, hash,
    };
    const envelope = await wrapKey(key, identity.request, context);
    const buyerKey = await unwrapKey(envelope, identity.privateKey, context);
    assert.equal(buyerKey, key);
    await assert.rejects(unwrapKey(envelope, identity.privateKey, { ...context, chainId: 300 }), /Enveloppe invalide/);
    const decrypted = await JSZip.loadAsync(await decryptArchive(downloaded, buyerKey));
    assert.deepEqual(await decrypted.file('01_Personal_Documents/CV.pdf').async('uint8array'), pdf);
    assert.equal(JSON.parse(await decrypted.file('candidate-portfolio.json').async('string')).candidate.name, 'Nour');
    downloaded[downloaded.length - 1] ^= 1;
    assert.equal(await recruiterContract.isPortfolioHashValid(candidate.address, keccak256(downloaded)), false);
    await assert.rejects(decryptArchive(downloaded, buyerKey), /Authentification AES-GCM/);

    const proof = await (await recruiterContract.verifyPortfolio(candidate.address, hash)).wait();
    assert.equal(contract.interface.parseLog(proof.logs[0]).args.valid, true);
    await (await contract.revokeRecruiter(recruiter.address)).wait();
    assert.equal(await contract.isRecruiterAuthorized(candidate.address, recruiter.address), false);
    await assert.rejects(recruiterContract.getPortfolio(candidate.address), /Recruiter not authorized/);
    await assert.rejects(recruiterContract.getPortfolioHistory(candidate.address), /Recruiter not authorized/);

    const second = await encryptArchive(zip);
    const secondCid = await fs.addBytes(second.encrypted);
    await (await contract.updatePortfolio(secondCid.toString(), second.hash)).wait();
    const history = await contract.getPortfolioHistory(candidate.address);
    assert.deepEqual(history.map(portfolio => portfolio.version), [1n, 2n]);
    assert.notEqual(second.key, key);
  } finally {
    provider.destroy();
    await rpc.disconnect();
  }
});
