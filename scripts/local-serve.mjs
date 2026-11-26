// 用法：node scripts/local-serve.mjs "$PWD" 8791（先 npm run build）
// 本地验收：直接加载 worker/index.js，静态文件从 dist/ 读（wrangler dev 在本机起不来）
import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join, extname } from 'node:path'
const ROOT = process.argv[2], PORT = Number(process.argv[3] || 8787)
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } }
const worker = (await import(join(ROOT, 'worker/index.js'))).default
const TYPES = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.br': 'application/octet-stream', '.gz': 'application/octet-stream', '.pbf': 'application/x-protobuf' }
async function file(p) {
  let f = join(ROOT, 'dist', decodeURIComponent(p))
  try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html'); return new Response(await readFile(f), { headers: { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream' } }) } catch { return null }
}
const env = { ASSETS: { fetch: async (req) => (await file(new URL(req.url).pathname)) || new Response('Not Found', { status: 404 }) } }
http.createServer(async (req, res) => {
  const url = `http://localhost:${PORT}${req.url}`
  const p = new URL(url).pathname
  let r = (!/^\/(zh|en)(\/|$)/.test(p) && p !== '/' && !p.endsWith('.br') && !p.endsWith('.gz')) ? await file(p) : null
  if (!r) r = await worker.fetch(new Request(url, { headers: req.headers }), env, { waitUntil() {} })
  const h = Object.fromEntries(r.headers); delete h['content-security-policy']; delete h['strict-transport-security']
  res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()))
}).listen(PORT, () => console.log('listening', PORT))
