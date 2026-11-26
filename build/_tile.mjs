import fs from 'node:fs'
import Pbf from 'pbf'
import { VectorTile } from '@mapbox/vector-tile'
const z = +process.argv[2], lon = 116.3, lat = 35.4
const n = 2 ** z, x = Math.floor((lon + 180) / 360 * n)
const r = lat * Math.PI / 180, y = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)
const t = new VectorTile(new Pbf(fs.readFileSync(`web/public/data/tiles/${z}/${x}/${y}.pbf`)))
const L = t.layers.cells
const edges = new Map()
for (let k = 0; k < L.length; k++) for (const ring of L.feature(k).loadGeometry()) for (let j = 1; j < ring.length; j++) {
  const a = `${ring[j-1].x},${ring[j-1].y}`, b = `${ring[j].x},${ring[j].y}`
  const key = a < b ? a + '|' + b : b + '|' + a
  if (!edges.has(key)) edges.set(key, [])
  edges.get(key).push(L.feature(k).properties.i)
}
const bad = [...edges].filter(([k, v]) => v.length === 1 && k.split(/[|,]/).map(Number).every((c) => c > -64 && c < 8256))
console.log(`z${z}`, 'interior once', bad.length); console.log(bad.slice(0, 12))
const near = (px, py) => { const out = []; for (let k = 0; k < L.length; k++) { const f = L.feature(k); for (const ring of f.loadGeometry()) ring.forEach((p, j) => { if (Math.abs(p.x - px) + Math.abs(p.y - py) <= 40) out.push([f.properties.i, j, p.x, p.y]) }) } return out }
console.log('around 5093,5841..5120,5871', near(5106, 5856))
const idx = JSON.parse(fs.readFileSync('web/public/data/index.json','utf8'))
for (const i of [1025, 2550]) console.log(i, idx.locs[i].slice(0,4), idx.tables.category[idx.locs[i][3]])
for (let k = 0; k < L.length; k++) { const f = L.feature(k); if (![2550, 1025, 10646].includes(f.properties.i)) continue; f.loadGeometry().forEach((ring, ri) => console.log(f.properties.i, 'ring', ri, ring.map(p => p.x + ',' + p.y).join(' '))) }
