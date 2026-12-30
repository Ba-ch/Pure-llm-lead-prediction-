// @vitest-environment node
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { afterEach, expect, it } from 'vitest';
import { createVllmProxy } from '../scripts/vllmProxy';

const servers: Server[] = [];
const origin = 'https://ba-ch.github.io';
const path = '/v1/chat/completions';
const headers = { origin, 'content-type': 'application/json' };

async function listen(server: Server) {
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
  return `http://127.0.0.1:${address.port}`;
}

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.close();
    server.closeAllConnections();
  }
});

it('handles the GitHub Pages preflight locally and forwards only the JSON payload to vLLM', async () => {
  const upstream = createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8').on('data', chunk => { body += chunk; });
    req.on('end', () => {
      res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Set-Cookie': 'secret=1' });
      res.end(JSON.stringify({ method: req.method, url: req.url, body, origin: req.headers.origin, cookie: req.headers.cookie }));
    });
  });
  const proxy = await listen(createVllmProxy(await listen(upstream) + path));
  const preflight = await fetch(proxy + path, {
    method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' }
  });
  expect(preflight.status).toBe(204);
  expect(preflight.headers.get('access-control-allow-origin')).toBe(origin);
  expect(preflight.headers.get('access-control-allow-headers')).toBe('Content-Type');
  const body = JSON.stringify({ model: 'Qwen/test', messages: [], top_logprobs: 20 });
  const reply = await fetch(proxy + path, { method: 'POST', headers: { ...headers, cookie: 'secret=1' }, body });
  expect(reply.headers.get('access-control-allow-origin')).toBe(origin);
  expect(reply.headers.has('set-cookie')).toBe(false);
  expect(await reply.json()).toEqual({ method: 'POST', url: path, body });
});

it('rejects other origins, paths, methods and credentials without contacting the upstream', async () => {
  const proxy = await listen(createVllmProxy('http://127.0.0.1:18001/v1'));
  const post = { method: 'POST', headers, body: '{}' };
  const foreign = await fetch(proxy + path, { ...post, headers: { ...headers, origin: 'https://other.github.io' } });
  expect(foreign.status).toBe(403);
  expect(foreign.headers.has('access-control-allow-origin')).toBe(false);
  expect((await fetch(proxy + '/v1/models', post)).status).toBe(404);
  expect((await fetch(proxy + path, { headers })).status).toBe(400);
  expect((await fetch(proxy + path, { ...post, headers: { ...headers, authorization: 'Bearer secret' } })).status).toBe(400);
  expect(() => createVllmProxy('http://key@server.test/v1')).toThrow();
});
