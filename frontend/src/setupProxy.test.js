const http = require('http');
const express = require('express');
const setupProxy = require('./setupProxy');

const start = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
const stop = server => new Promise(resolve => server.close(resolve));
const address = server => 'http://127.0.0.1:' + server.address().port;

test('the NOOP proxy scopes sessions, preserves versions and never forwards Plēnum credentials', async () => {
  const previous = process.env.TRAINHUB_NOOP_WEB_URL;
  const requests = [];
  const noop = await start(http.createServer((req, res) => {
    requests.push({ url: req.url, headers: req.headers });
    res.setHeader('X-Noop-Version', 'new-ui');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Set-Cookie', 'noop_session=test; Path=/; HttpOnly; SameSite=Strict');
    res.end('OK');
  }));
  const app = express();
  process.env.TRAINHUB_NOOP_WEB_URL = address(noop);
  setupProxy(app);
  const frontend = await start(http.createServer(app));
  const get = (path, headers = {}) => new Promise((resolve, reject) => {
    http.get(address(frontend) + path, { headers }, response => {
      response.resume();
      response.on('end', () => resolve(response));
    }).on('error', reject);
  });
  try {
    const page = await get('/noop/embed', {
      Cookie: 'private=plenum; plenum_noop=example', Authorization: 'Bearer private', 'X-Forwarded-Proto': 'https',
    });
    expect(page.statusCode).toBe(200);
    expect(page.headers['x-noop-version']).toBe('new-ui');
    expect(page.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(page.headers['set-cookie']).toEqual(['plenum_noop=test; HttpOnly; SameSite=Strict; Path=/noop/; Secure']);
    expect(requests[0].headers.cookie).toBe('noop_session=example');
    expect(requests[0].headers.authorization).toBeUndefined();
    expect((await get('/noop/app.js?v=new-ui')).statusCode).toBe(200);
    expect((await get('/noop/embed', { Origin: 'https://other.invalid' })).statusCode).toBe(403);
    expect((await get('/noop/api/session', { 'Sec-Fetch-Site': 'cross-site' })).statusCode).toBe(403);
    expect((await get('/noop//other.invalid/app.js')).statusCode).toBe(404);
    expect(requests.map(r => r.url)).toEqual(['/embed', '/app.js?v=new-ui']);
  } finally {
    if (previous === undefined) delete process.env.TRAINHUB_NOOP_WEB_URL;
    else process.env.TRAINHUB_NOOP_WEB_URL = previous;
    await Promise.all([stop(frontend), stop(noop)]);
  }
});
