import { createServer } from 'node:http';
import { unixfs } from '@helia/unixfs';
import { MemoryBlockstore } from 'blockstore-core';
import { CID } from 'multiformats/cid';
import { maxDossierBytes } from '../src/dossier.js';

const fs = unixfs({ blockstore: new MemoryBlockstore() });
const allowedOrigin = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && !allowedOrigin.test(origin)) {
    res.writeHead(403).end();
    return;
  }
  if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
    } else if (req.method === 'POST' && req.url === '/add') {
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxDossierBytes + 1024 * 1024) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      if (bytes.length < 32 || bytes.subarray(0, 4).toString() !== 'SPG1') {
        res.writeHead(400).end();
        return;
      }
      const cid = await fs.addBytes(bytes);
      res.writeHead(201, { 'Content-Type': 'application/json' }).end(JSON.stringify({ cid: cid.toString() }));
    } else if (req.method === 'GET' && req.url.startsWith('/ipfs/')) {
      const cid = CID.parse(req.url.slice('/ipfs/'.length));
      const chunks = [];
      for await (const chunk of fs.cat(cid)) chunks.push(chunk);
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(Buffer.concat(chunks));
    } else {
      res.writeHead(404).end();
    }
  } catch {
    res.writeHead(404).end();
  }
}).listen(8787, '127.0.0.1', () => console.log('UnixFS local en mémoire · http://127.0.0.1:8787/ipfs'));
