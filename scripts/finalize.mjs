// vite build 之后的收尾：
//  1. 数据目录按内容哈希放进 /data/<id>/，文件可永久缓存，换数据自动换地址
//  2. index.html 改名 shell.html（根路径交给 Worker 做语言协商）
//  3. 写 _headers（静态文件的缓存与安全响应头）
//  4. 写 worker/build-info.js（数据路径、分片数、各类条目数）
//  5. 首屏的大数据文件预压成 brotli（最高档）和 gzip，删掉原文件，由 Worker 带 Content-Encoding 返回。
//     Cloudflare 自动压缩只用低档 brotli，且不压缩二进制文件；预压能再省约三成
//  6. 检查 Workers 静态资源限制：文件数 ≤ 20000，单文件 ≤ 25 MiB
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, renameSync, mkdirSync, writeFileSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, gzipSync, constants } from 'node:zlib'
import { buildSync } from 'esbuild'

const DIST = new URL('../dist/', import.meta.url).pathname
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))

const dataDir = join(DIST, 'data')
const files = walk(dataDir).sort()
const h = createHash('sha1')
for (const f of files) { h.update(f.slice(dataDir.length)); h.update(readFileSync(f)) }
const dataId = h.copy().digest('hex').slice(0, 10)
const template = readFileSync(join(DIST, 'index.html'), 'utf8')
const app = template.match(/<script type="module"[^>]* src="(\/assets\/[^"<>]+)"[^>]*><\/script>/)
const sheet = template.match(/<link rel="stylesheet"[^>]* href="(\/assets\/[^"<>]+)"[^>]*>/)
if (!app || !sheet) throw new Error('Missing Vite entry script or stylesheet')
const css = readFileSync(join(DIST, sheet[1]), 'utf8').trim()
const startup = buildSync({
  entryPoints: [new URL('../web/src/map-start.js', import.meta.url).pathname],
  bundle: true, write: false, minify: true, format: 'iife', target: 'es2020',
}).outputFiles[0].text.trim()
if (/<\/script/i.test(startup) || /<\/style/i.test(css)) throw new Error('Unsafe inline map asset')
const assetFiles = readdirSync(join(DIST, 'assets'))
const preloads = assetFiles.filter((f) => /^(map|maplibre)-.*\.js$/.test(f)).sort().map((f) => `/assets/${f}`)
const mapCss = assetFiles.find((f) => /^maplibre-.*\.css$/.test(f))
const map = {
  app: app[1], appTag: app[0], sheetTag: sheet[0], css, startup, preloads, mapCss: mapCss ? `/assets/${mapCss}` : '',
  integrity: createHash('sha256').update(startup).digest('base64'),
  image: readFileSync(join(dataDir, 'overview.webp')).toString('base64'),
}
// 外壳页面引用了带哈希的脚本和样式，一并算进构建号：前端改了也会让 Worker 缓存失效
h.update(template).update(startup).update(readFileSync(new URL('../worker/index.js', import.meta.url)))
const id = h.digest('hex').slice(0, 10)
const tmp = join(DIST, `data-${dataId}`)
renameSync(dataDir, tmp)
mkdirSync(dataDir)
const dataPath = join(dataDir, dataId)
renameSync(tmp, dataPath)
renameSync(join(DIST, 'index.html'), join(DIST, 'shell.html'))

const CSP = "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; worker-src 'self' blob:; child-src blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests"
writeFileSync(join(DIST, '_headers'), `/*
  Content-Security-Policy: ${CSP}
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()
  Cross-Origin-Opener-Policy: same-origin
  X-Frame-Options: DENY
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/fonts/*
  Cache-Control: public, max-age=31536000, immutable
/data/*
  Cache-Control: public, max-age=31536000, immutable
  Access-Control-Allow-Origin: *
/glyphs/*
  Cache-Control: public, max-age=2592000
/sitemaps/*
  Cache-Control: public, max-age=86400
/shell.html
  X-Robots-Tag: noindex
  Cache-Control: no-cache
`)

const shards = JSON.parse(readFileSync(join(dataPath, 'p', 'shards.json'), 'utf8'))
const kinds = JSON.parse(readFileSync(join(dataPath, 'index.json'), 'utf8')).kinds

const PACK = ['idx-map.json', 'idx-rest.json', 'index.json', 'search.json', 'labels.json']
function packAbsFile(f, quality) {
  const raw = readFileSync(f)
  if (!raw.length) return [0, 0]
  const br = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: quality, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
  writeFileSync(`${f}.br`, br)
  writeFileSync(`${f}.gz`, gzipSync(raw, { level: 9 }))
  unlinkSync(f)
  return [raw.length, br.length]
}
const packFile = (name, quality) => packAbsFile(join(dataPath, name), quality)
for (const name of PACK) {
  const [raw, br] = packFile(name, 11)
  console.log(`  ${name} ${(raw / 1e6).toFixed(2)} MB -> br ${(br / 1e6).toFixed(2)} MB`)
}
for (const f of files) {
  const name = f.slice(dataDir.length + 1)
  if (name.startsWith('tiles/') && name.endsWith('.pbf')) {
    const z = Number(name.split('/')[1])
    packFile(name, z <= 3 ? 11 : 7)
  }
}
const glyphFiles = walk(join(DIST, 'glyphs')).filter((f) => f.endsWith('.pbf'))
let gRaw = 0, gBr = 0
for (const f of glyphFiles) {
  const [r, b] = packAbsFile(f, 11)
  gRaw += r; gBr += b
}
console.log(`  glyphs (${glyphFiles.length} files) ${(gRaw / 1e6).toFixed(2)} MB -> br ${(gBr / 1e6).toFixed(2)} MB`)

writeFileSync(new URL('../worker/build-info.js', import.meta.url),
  `// 由 scripts/finalize.mjs 生成，勿手改\nexport const BUILD = ${JSON.stringify({ id, data: `/data/${dataId}`, shards, kinds, packed: PACK, map }, null, 2)}\n`)

const all = walk(DIST)
const big = all.map((f) => [f, statSync(f).size]).sort((a, b) => b[1] - a[1])
console.log(`build ${id}: ${all.length} files, largest ${big[0][0].slice(DIST.length)} ${(big[0][1] / 1048576).toFixed(1)} MiB`)
if (all.length > 20000) throw new Error('超过 Workers 静态资源 20000 个文件上限')
if (big[0][1] > 25 * 1048576) throw new Error('有文件超过 25 MiB')
