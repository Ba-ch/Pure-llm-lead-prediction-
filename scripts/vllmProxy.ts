import { createServer, request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

const chatPath = '/v1/chat/completions';
const pagesOrigin = 'https://ba-ch.github.io';

/** Only the project page's origin can submit chat requests to the destination chosen at startup. */
export function createVllmProxy(target: string) {
  const url = new URL(target);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
      !['', '/v1', chatPath].includes(url.pathname.replace(/\/+$/, ''))) {
    throw new Error('Indiquez l’adresse du serveur vLLM sans identifiants, paramètres ni fragment.');
  }
  url.pathname = chatPath;
  const request = url.protocol === 'https:' ? httpsRequest : httpRequest;

  return createServer((req, res) => {
    if (req.headers.host !== `127.0.0.1:${req.socket.localPort}` || req.headers.origin !== pagesOrigin) {
      res.writeHead(403).end();
      return;
    }
    if (req.url !== chatPath) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', pagesOrigin);
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type'
      }).end();
      return;
    }
    if (req.method !== 'POST' || req.headers.authorization ||
        req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      res.writeHead(400).end('Send a JSON POST and leave the API key empty.');
      return;
    }

    // Send only the body. Never forward cookies, credentials or the browser's Origin.
    const upstream = request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' } }, reply => {
      res.writeHead(reply.statusCode ?? 502, { 'Content-Type': 'application/json' });
      reply.on('error', () => res.destroy());
      reply.pipe(res);
    });
    upstream.setTimeout(300_000, () => upstream.destroy(new Error('Timeout')));
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502).end('Cannot reach vLLM. Check the server or SSH tunnel.');
      else res.destroy();
    });
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
  });
}
