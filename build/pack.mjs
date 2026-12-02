// 把网页首屏要下载的数据压小，输出到 web/public/data/：
//   overview.webp、tiles/ 共享边界拓扑生成的世界概览和详细矢量瓦片。
//   idx.json index.json 的按列版本，去掉网页不用的列；index.json 原样保留给构建脚本和外部读取。
// 依赖 build_map.py 生成的 build/cache/cells-exact.geojson 和 build_data.py 生成的 index.json。
import fs from 'node:fs'
import zlib from 'node:zlib'
import geojsonvt from 'geojson-vt'
import sharp from 'sharp'
import vtpbf from 'vt-pbf'
import { topology } from 'topojson-server'
import { presimplify, simplify } from 'topojson-simplify'
import { feature, quantize, mergeArcs } from 'topojson-client'
import { MAX_TILE_ZOOM, PICK_SHARD_SIZE, OCEAN, WATER, WASTE, UNOWNED, countryColor } from '../web/src/map-data.js'

const ROOT = new URL('..', import.meta.url).pathname
const DATA = `${ROOT}web/public/data`
// 简化阈值：三角形面积（平方度），约等于赤道附近 3.7 平方千米；量化到 40 万格（经度约 100 米）
const MIN_WEIGHT = 3e-4
const Q = 4e5
const EXTENT = 8192

const idx = JSON.parse(fs.readFileSync(`${DATA}/index.json`, 'utf8'))
const countryColors = JSON.parse(fs.readFileSync(`${DATA}/colors.json`, 'utf8')).map(countryColor)

// 切瓦片的库会对每个地块各自简化，相邻地块的共同边界被简化成不同形状，中间露出碎缝。
// 所以每个缩放级别先在共享拓扑上统一简化，切片时不再简化（tolerance 0）。
// TOLERANCE 是瓦片坐标里的允许误差，换算成该级别的平方度作为拓扑简化阈值。
const TOLERANCE = 4.8
const weightAt = (z) => Math.max(MIN_WEIGHT, (360 / (2 ** z * EXTENT) * TOLERANCE) ** 2)

async function encodeTiles() {
  const cells = JSON.parse(fs.readFileSync(`${ROOT}build/cache/cells-exact.geojson`, 'utf8'))
  const raw = presimplify(topology({ cells }))
  const category = (i) => idx.tables.category[idx.locs[i][3]]

  const build = (weight) => {
    const simple = simplify(raw, weight)
    // 小岛整块只由一条闭合弧组成，简化后会退化成线；这类弧按权重保留最重要的几个点
    let kept = 0
    simple.arcs.forEach((a, k) => {
      const o = raw.arcs[k]
      const closed = o[0][0] === o[o.length - 1][0] && o[0][1] === o[o.length - 1][1]
      if (!closed || a.length >= 4 || o.length < 4) return
      const n = Math.min(o.length - 1, 6)
      const top = new Set(o.slice(1, -1).map((p, j) => [p[2], j + 1]).sort((x, y) => y[0] - x[0]).slice(0, n - 1).map((x) => x[1]))
      simple.arcs[k] = o.filter((p, j) => j === 0 || j === o.length - 1 || top.has(j)).map((p) => [p[0], p[1]])
      kept++
    })
    const t = quantize(simple, Q)
    const geoms = t.objects.cells.geometries
    const collection = (geometries) => feature(t, { type: 'GeometryCollection', geometries })
    const merge = (keyOf, propsOf) => {
      const groups = new Map()
      for (const geom of geoms) {
        const key = keyOf(geom.properties)
        if (key == null) continue
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push(geom)
      }
      return collection([...groups].map(([key, shapes]) => ({ ...mergeArcs(t, shapes), properties: propsOf(key) })))
    }
    const mergedBy = (col, prop) => merge(({ i }) => {
      const k = idx.locs[i][col]
      return k >= 0 && category(i) !== 'sea' ? k : null
    }, (k) => ({ [prop]: k }))
    const cellsWithColors = geoms.map((g) => {
      const { i } = g.properties
      const l = idx.locs[i]
      const cat = category(i)
      const w = cat === 'sea' || cat === 'lake'
      const x = cat === 'impassable_land' || cat === 'non_ownable_land'
      const p = w ? (WATER[idx.tables.topography[l[9]]] || WATER.ocean) : countryColors[l[6]] || (x ? WASTE : UNOWNED)
      return { ...g, properties: { i, o: l[6], c: l[7], r: l[8], w, x, p } }
    })
    return { geoms, merge, kept, cells: collection(cellsWithColors), cellsWithColors, countries: mergedBy(6, 'o'), provinces: mergedBy(13, 'w') }
  }

  const levels = Array.from({ length: MAX_TILE_ZOOM + 1 }, (_, z) => build(weightAt(z)))
  const { geoms, kept, cellsWithColors, countries } = levels[MAX_TILE_ZOOM]
  const paintByLocation = new Map(cellsWithColors.map(({ properties }) => [properties.i, properties]))
  const overview = levels[0].merge(({ i }) => {
    const { o, w, p } = paintByLocation.get(i)
    return !w && o >= 0 ? o : p
  }, (k) => typeof k === 'number' ? { p: countryColors[k], owned: true } : { p: k, owned: false })
  const preview = geojsonvt(overview, { extent: EXTENT, maxZoom: 0, tolerance: 0, buffer: 64 }).getTile(0, 0, 0)
  // 与可拖动的概览使用相同的墨卡托投影和配色，供首页在脚本到齐前直接显示。
  const paths = preview.features.map(({ geometry, tags }) => {
    const d = geometry.filter((ring) => ring.length >= 4).map((ring) => `M${ring.map(([x, y]) => `${x},${y}`).join(' ')}Z`).join('')
    const border = tags.owned ? ' stroke="#5b5f66" stroke-opacity="0.7" stroke-width="2"' : ''
    return `<path d="${d}" fill="${tags.p}" fill-rule="evenodd"${border}/>`
  }).join('')
  const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 ${EXTENT} ${EXTENT}"><rect width="100%" height="100%" fill="${OCEAN}"/>${paths}</svg>`
  await sharp(Buffer.from(previewSvg)).webp({ quality: 68, effort: 6 }).toFile(`${DATA}/overview.webp`)
  // 每级只从本级简化结果切片
  const indexes = levels.map((level, z) => ['cells', 'countries', 'provinces'].map((name) =>
    [name, geojsonvt(level[name], { extent: EXTENT, maxZoom: z, indexMaxZoom: z, indexMaxPoints: 0, tolerance: 0, buffer: 64 })]))
  const pack = (layers) => vtpbf.fromGeojsonVt(layers, { version: 2, extent: EXTENT })
  fs.rmSync(`${DATA}/overview.pbf`, { force: true })
  fs.rmSync(`${DATA}/map.bin`, { force: true })
  fs.rmSync(`${DATA}/tiles`, { force: true, recursive: true })
  let count = 0, size = 0
  for (let z = 0; z <= MAX_TILE_ZOOM; z++) {
    const span = 2 ** z
    for (let x = 0; x < span; x++) {
      const dir = `${DATA}/tiles/${z}/${x}`
      for (let y = 0; y < span; y++) {
        const layers = {}
        for (const [name, index] of indexes[z]) {
          if (z < 3 && name === 'provinces') continue
          const tile = index.getTile(z, x, y)
          if (tile?.features.length) layers[name] = tile
        }
        if (!Object.keys(layers).length) continue
        const bin = pack(layers)
        if (!bin.byteLength) continue
        fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(`${dir}/${y}.pbf`, bin)
        size += bin.byteLength
        count++
      }
    }
  }
  // 瓦片只含稳定编号。点选接口从小分片取编号对应的词条 ID。
  const pickDir = `${DATA}/pick`
  fs.rmSync(pickDir, { recursive: true, force: true })
  fs.mkdirSync(pickDir)
  for (let i = 0; i < idx.locs.length; i += PICK_SHARD_SIZE) {
    fs.writeFileSync(`${pickDir}/${i / PICK_SHARD_SIZE}.json`, JSON.stringify(idx.locs.slice(i, i + PICK_SHARD_SIZE).map((l) => l[0])))
  }
  console.log(`map: ${geoms.length} cells, ${countries.features.length} countries, ${count} tiles (${(size / 1e6).toFixed(2)} MB raw), kept islands ${kept}`)
}

// 英文名能由键推出时省略（和 web/src/main.js 的 keyName 一致）
export const keyName = (k) => k.replace(/_/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase())

function encodeIndex() {
  const { locs, chars, entries, tables, ...rest } = idx
  const col = (rows, k) => rows.map((r) => r[k])
  // 经纬度精度为 0.1 度，乘 10 做差分可省去无意义的尾部零
  const delta10 = (xs) => { let p = 0; return xs.map((x) => { const n = Math.round(x * 10); const d = n - p; p = n; return d }) }
  // 人物的王朝、文化、宗教是 {en, zh} 对，去重成表
  const pairs = [], pairAt = new Map()
  const pairId = (o) => {
    if (!o) return -1
    const key = `${o.en}\u0000${o.zh}`
    if (!pairAt.has(key)) { pairAt.set(key, pairs.length); pairs.push([o.en, o.zh]) }
    return pairAt.get(key)
  }
  // 仅保留前端用到的列和词表（去掉 topography/vegetation/climate/raw_material 与未使用的 9、14 列）
  const slimTables = {
    category: tables.category,
    owner: tables.owner,
    culture: tables.culture,
    religion: tables.religion,
    where: tables.where,
  }
  const mapOut = {
    ...rest,
    tables: slimTables,
    countryColors,
    locs: {
      id: col(locs, 0),
      en: locs.map((l) => (l[1] === keyName(l[0]) ? 0 : l[1])),
      zh: col(locs, 2),
      lon10: delta10(col(locs, 4)),
      lat10: delta10(col(locs, 5)),
      n: [3, 6, 7, 8, 13].map((k) => [k, col(locs, k)]),
    },
  }
  const restOut = {
    entries,
    chars: {
      id: col(chars, 0), en: col(chars, 1), zh: col(chars, 2), tag: col(chars, 3), life: col(chars, 4), birth: col(chars, 5),
      p: [6, 7, 8].map((k) => chars.map((c) => pairId(c[k]))),
      pairs,
    },
  }
  const sMap = JSON.stringify(mapOut)
  const sRest = JSON.stringify(restOut)
  fs.writeFileSync(`${DATA}/idx-map.json`, sMap)
  fs.writeFileSync(`${DATA}/idx-rest.json`, sRest)
  fs.rmSync(`${DATA}/idx.json`, { force: true })

  // 给 labels.json 补上国家中英文名，使国名标注无需等待 idx-map.json 即可渲染
  const labelsPath = `${DATA}/labels.json`
  if (fs.existsSync(labelsPath)) {
    const labels = JSON.parse(fs.readFileSync(labelsPath, 'utf8'))
    const countryName = Object.fromEntries((entries.country || []).map(([id, en, zh]) => [id, { en, zh }]))
    const normLabel = (s) => (s || '').replace(/\u2011/g, '-')
    const names = tables.owner.map((r) => {
      const n = countryName[r[0]]
      return [normLabel(n?.en || r[1]), normLabel(n?.zh || r[2] || r[1])]
    })
    for (const f of labels.features || []) {
      const pair = names[f.properties?.o]
      if (pair) { f.properties.en = pair[0]; f.properties.zh = pair[1] }
    }
    fs.writeFileSync(labelsPath, JSON.stringify(labels))
  }

  console.log('idx-map.json', (sMap.length / 1e6).toFixed(2), 'MB raw, br', (zlib.brotliCompressSync(sMap).length / 1e6).toFixed(2), 'MB',
    '| idx-rest.json', (sRest.length / 1e6).toFixed(2), 'MB raw, br', (zlib.brotliCompressSync(sRest).length / 1e6).toFixed(2), 'MB')
}

if (!process.env.SKIP_TILES) await encodeTiles()
encodeIndex()
