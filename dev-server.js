// Local development server. On Vercel this file is not used: /api/*.js become serverless functions
// and /public is served statically.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// minimal .env loader
try {
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*(#.*)?$/);
    if (m && m[2] && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
} catch { /* no .env */ }

const PORT = Number(process.env.PORT || 3000);
const PUB = path.resolve('public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json' };

const cache = new Map();
async function handlerFor(name) {
  if (!cache.has(name)) cache.set(name, (await import(pathToFileURL(path.resolve('api', `${name}.js`)).href)).default);
  return cache.get(name);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5).replace(/[^a-z0-9_-]/gi, '');
      if (!fs.existsSync(path.resolve('api', `${name}.js`))) { res.statusCode = 404; return res.end('{"error":"Not found"}'); }
      const h = await handlerFor(name);
      req.query = Object.fromEntries(url.searchParams.entries());
      return h(req, res);
    }
    let p = url.pathname === '/' ? '/index.html' : url.pathname === '/i' ? '/i.html' : url.pathname;
    const file = path.resolve(PUB, '.' + p);
    if (!file.startsWith(PUB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.setHeader('cache-control', 'no-store');
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    console.error(e);
    res.statusCode = 500;
    res.end(JSON.stringify({ error: e.message }));
  }
}).listen(PORT, () => console.log(`GWI Listen dev server on http://localhost:${PORT}${process.env.MOCK_LLM === '1' ? ' (mock model)' : ''}`));
