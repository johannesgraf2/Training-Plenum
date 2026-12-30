// Loaded by the Docker frontend's Node server. The browser only sees /noop/ on its own origin.
const http = require('node:http');
const https = require('node:https');

module.exports = function setupProxy(app) {
  const url = process.env.TRAINHUB_NOOP_WEB_URL;
  const target = url && new URL(url);
  if (target && (!['http:', 'https:'].includes(target.protocol) || target.username || target.password ||
    target.pathname !== '/' || target.search || target.hash)) {
    throw new Error('TRAINHUB_NOOP_WEB_URL must be an HTTP(S) origin without credentials or a path');
  }

  app.use('/noop', (req, res) => {
    res.removeHeader('Access-Control-Allow-Origin');
    res.setHeader('Cache-Control', 'no-store');
    if (!target) return res.sendStatus(404);
    // Keep requests on the configured server. Do not expose a caller-controlled proxy.
    const path = req.url.split('?')[0];
    if (!/^\/(?:embed|[\w.-]+\.(?:js|css|svg|png|woff2?)|api\/[\w/-]+)$/.test(path) ||
      path.includes('//') || path.includes('..')) return res.sendStatus(404);
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (!read && (!path.startsWith('/api/') || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method))) {
      return res.sendStatus(405);
    }
    const { origin, host } = req.headers;
    if ((origin && origin !== 'https://' + host && origin !== 'http://' + host) ||
      (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']))) {
      return res.sendStatus(403);
    }

    // Never pass Plēnum credentials to NOOP. Its session stays in the /noop/ directory.
    const headers = {};
    for (const name of ['accept', 'accept-encoding', 'content-type', 'content-length', 'if-none-match', 'if-modified-since']) {
      if (req.headers[name]) headers[name] = req.headers[name];
    }
    const session = req.headers.cookie?.match(/(?:^|;\s*)plenum_noop=([^;]+)/);
    if (session) headers.cookie = 'noop_session=' + session[1];
    const transport = target.protocol === 'https:' ? https : http;
    const upstream = transport.request(target, { path: req.url, method: req.method, headers }, reply => {
      for (const name of ['content-type', 'content-length', 'content-encoding', 'cache-control', 'etag', 'vary',
        'last-modified', 'retry-after', 'content-security-policy', 'referrer-policy', 'x-frame-options',
        'x-content-type-options', 'x-noop-version']) {
        if (reply.headers[name]) res.setHeader(name, reply.headers[name]);
      }
      const cookie = reply.headers['set-cookie']?.find(value => value.startsWith('noop_session='));
      if (cookie) {
        const scoped = cookie.replace(/^noop_session=/, 'plenum_noop=').replace(/;\s*(Path|Domain)=[^;]*/gi, '');
        const secure = req.headers['x-forwarded-proto'] === 'https' && !/;\s*Secure\b/i.test(scoped);
        res.setHeader('Set-Cookie', scoped + '; Path=/noop/' + (secure ? '; Secure' : ''));
      }
      res.statusCode = reply.statusCode;
      reply.on('error', () => res.destroy());
      reply.pipe(res);
    });
    upstream.setTimeout(path === '/embed' ? 10000 : 65000, () => upstream.destroy());
    upstream.on('error', () => {
      if (!res.headersSent) res.sendStatus(502);
      else res.destroy();
    });
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
  });
};
