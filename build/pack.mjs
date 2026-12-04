// 构建 EU5 双层矢量瓦片与极简地图数据，输出到 web/public/data/：
//   - overview.webp：768×768 清晰世界预览图（供首屏秒开与词条定位小图）
//   - tiles-ov/{0..2}：低缩放融合政治瓦片（仅 ~1,600 融合多边形，替代 28,573 地块，体积降 ~87%）
//   - tiles-cul/{0..2}：低缩放融合文化瓦片（仅在切文化图层时按需加载）
//   - tiles-rel/{0..2}：低缩放融合宗教瓦片（仅在切宗教图层时按需加载）
//   - tiles/{3..6}：高缩放精细地块瓦片（EXTENT=4096 + mesh 省界单线，去重省界顶点）
//   - labels.en.json / labels.zh.json：按语言拆分、2 位小数精简国名标注（-64%）
//   - map-meta.json：仅 30 KB 级国家/文化/宗教词表与分组（切图层与悬停无需 483 KB 索引）
//   - idx-loc-en.json / idx-loc-zh.json：按语言拆分地块索引（仅放大至 z>=3 时按需懒加载）
import fs from 'node:fs'
import zlib from 'node:zlib'
import geojsonvt from 'geojson-vt'
import sharp from 'sharp'
import vtpbf from 'vt-pbf'
import { topology } from 'topojson-server'
import { presimplify, simplify } from 'topojson-simplify'
import { feature, quantize, mergeArcs, mesh } from 'topojson-client'
import { fnv } from '../web/src/shared.js'
import { MAX_TILE_ZOOM, PICK_SHARD_SIZE, LOC_POS_SHARDS, OCEAN, WATER, WASTE, UNOWNED, countryColor, groupColors } from '../web/src/map-data.js'

const ROOT = new URL('..', import.meta.url).pathname
const DATA = `${ROOT}web/public/data`
const MIN_WEIGHT = 3e-4
const Q = 4e5
const EXT_OV = 2048
const EXT_DETAIL = 4096

const idx = JSON.parse(fs.readFileSync(`${DATA}/index.json`, 'utf8'))
const countryColors = JSON.parse(fs.readFileSync(`${DATA}/colors.json`, 'utf8')).map(countryColor)
const cultureColors = groupColors(idx.tables.culture.map((x) => x[0]), idx.culture_group || {})
const religionColors = groupColors(idx.tables.religion.map((x) => x[0]), idx.religion_group || {})

const weightOv = (z) => Math.max(MIN_WEIGHT, (360 / (2 ** z * EXT_OV) * 3.0) ** 2)
const weightDetail = (z) => Math.max(MIN_WEIGHT, (360 / (2 ** z * EXT_DETAIL) * 3.0) ** 2)

function keepIslands(raw, simple) {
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
  return kept
}

function writeTiles(dirName, extent, buffer, maxZ, minZ, buildLayers) {
  const rootDir = `${DATA}/${dirName}`
  fs.rmSync(rootDir, { force: true, recursive: true })
  const pack = (layers) => vtpbf.fromGeojsonVt(layers, { version: 2, extent })
  let count = 0, size = 0
  for (let z = minZ; z <= maxZ; z++) {
    const layerInputs = buildLayers(z)
    const indexes = layerInputs.map(([name, fc]) => [
      name,
      geojsonvt(fc, { extent, maxZoom: z, indexMaxZoom: z, indexMaxPoints: 0, tolerance: 0, buffer }),
    ])
    const span = 2 ** z
    for (let x = 0; x < span; x++) {
      const dir = `${rootDir}/${z}/${x}`
      for (let y = 0; y < span; y++) {
        const layers = {}
        for (const [name, index] of indexes) {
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
  return { count, size }
}

async function encodeTiles() {
  const cells = JSON.parse(fs.readFileSync(`${ROOT}build/cache/cells-exact.geojson`, 'utf8'))
  const raw = presimplify(topology({ cells }))
  const category = (i) => idx.tables.category[idx.locs[i][3]]
  const waterColor = (i) => WATER[idx.tables.topography[idx.locs[i][9]]] || WATER.ocean

  const quantAt = (w) => {
    const simple = simplify(raw, w)
    const kept = keepIslands(raw, simple)
    const t = quantize(simple, Q)
    const geoms = t.objects.cells.geometries
    const mergeBy = (keyOf, propsOf) => {
      const groups = new Map()
      for (const geom of geoms) {
        const key = keyOf(geom.properties.i)
        if (key == null) continue
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push(geom)
      }
      return feature(t, { type: 'GeometryCollection', geometries: [...groups].map(([k, shapes]) => ({ ...mergeArcs(t, shapes), properties: propsOf(k) })) })
    }
    return { t, geoms, kept, mergeBy }
  }

  // 1. 生成 768×768 清晰世界预览图（供首屏和词条小图复用）
  const q0 = quantAt(weightOv(0))
  const previewFc = q0.mergeBy((i) => {
    const l = idx.locs[i], cat = category(i)
    if (cat === 'sea') return null
    if (cat === 'lake') return WATER.lakes
    if (l[6] >= 0) return l[6]
    return (cat === 'impassable_land' || cat === 'non_ownable_land') ? WASTE : UNOWNED
  }, (k) => (typeof k === 'number' ? { p: countryColors[k], owned: true } : { p: k, owned: false }))
  const prevTile = geojsonvt(previewFc, { extent: 4096, maxZoom: 0, tolerance: 0, buffer: 32 }).getTile(0, 0, 0)
  const paths = prevTile.features.map(({ geometry, tags }) => {
    const d = geometry.filter((r) => r.length >= 4).map((r) => `M${r.map(([x, y]) => `${x},${y}`).join(' ')}Z`).join('')
    const border = tags.owned ? ' stroke="#5b5f66" stroke-opacity="0.65" stroke-width="1.6"' : ''
    return `<path d="${d}" fill="${tags.p}" fill-rule="evenodd"${border}/>`
  }).join('')
  const previewSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768" viewBox="0 0 4096 4096"><rect width="100%" height="100%" fill="${OCEAN}"/>${paths}</svg>`
  await sharp(Buffer.from(previewSvg)).webp({ quality: 65, effort: 6 }).toFile(`${DATA}/overview.webp`)
  console.log(`overview.webp: ${(fs.statSync(`${DATA}/overview.webp`).size / 1024).toFixed(1)} KB (768x768)`)

  // 2. 低缩放融合概览瓦片（z=0..2，各仅 17 个文件）：政治 / 文化 / 宗教
  const ovLevels = [0, 1, 2].map((z) => quantAt(weightOv(z)))
  const ovPol = writeTiles('tiles-ov', EXT_OV, 16, 2, 0, (z) => {
    const { mergeBy } = ovLevels[z]
    const regions = mergeBy((i) => {
      const l = idx.locs[i], cat = category(i)
      if (cat === 'sea') return null
      if (cat === 'lake') return `W:${WATER.lakes}`
      if (l[6] >= 0) return l[6]
      return (cat === 'impassable_land' || cat === 'non_ownable_land') ? 'X' : 'U'
    }, (k) => {
      if (typeof k === 'number') return { o: k, w: false, x: false, p: countryColors[k] }
      if (k.startsWith('W:')) return { o: -1, w: true, x: false, p: k.slice(2) }
      if (k === 'X') return { o: -1, w: false, x: true, p: WASTE }
      return { o: -1, w: false, x: false, p: UNOWNED }
    })
    return [['regions', regions]]
  })

  const ovCul = writeTiles('tiles-cul', EXT_OV, 16, 2, 0, (z) => {
    const { mergeBy } = ovLevels[z]
    const regions = mergeBy((i) => {
      const l = idx.locs[i], cat = category(i)
      if (cat === 'sea') return null
      if (cat === 'lake') return 'L'
      if (l[7] >= 0) return l[7]
      return (cat === 'impassable_land' || cat === 'non_ownable_land') ? 'X' : 'U'
    }, (k) => {
      if (typeof k === 'number') return { c: k, w: false, x: false, p: cultureColors[k] || UNOWNED }
      if (k === 'L') return { c: -1, w: true, x: false, p: WATER.lakes }
      if (k === 'X') return { c: -1, w: false, x: true, p: WASTE }
      return { c: -1, w: false, x: false, p: UNOWNED }
    })
    return [['regions', regions]]
  })

  const ovRel = writeTiles('tiles-rel', EXT_OV, 16, 2, 0, (z) => {
    const { mergeBy } = ovLevels[z]
    const regions = mergeBy((i) => {
      const l = idx.locs[i], cat = category(i)
      if (cat === 'sea') return null
      if (cat === 'lake') return 'L'
      if (l[8] >= 0) return l[8]
      return (cat === 'impassable_land' || cat === 'non_ownable_land') ? 'X' : 'U'
    }, (k) => {
      if (typeof k === 'number') return { r: k, w: false, x: false, p: religionColors[k] || UNOWNED }
      if (k === 'L') return { r: -1, w: true, x: false, p: WATER.lakes }
      if (k === 'X') return { r: -1, w: false, x: true, p: WASTE }
      return { r: -1, w: false, x: false, p: UNOWNED }
    })
    return [['regions', regions]]
  })
  console.log(`ov tiles: pol=${ovPol.count}(${(ovPol.size / 1024).toFixed(0)}K), cul=${ovCul.count}(${(ovCul.size / 1024).toFixed(0)}K), rel=${ovRel.count}(${(ovRel.size / 1024).toFixed(0)}K)`)

  // 3. 高缩放精细地块瓦片（z=3..6，EXTENT=4096，省界用 topojson.mesh 单线去重）
  fs.rmSync(`${DATA}/overview.pbf`, { force: true })
  fs.rmSync(`${DATA}/map.bin`, { force: true })
  let keptMax = 0
  const det = writeTiles('tiles', EXT_DETAIL, 32, MAX_TILE_ZOOM, 3, (z) => {
    const { t, geoms, kept, mergeBy } = quantAt(weightDetail(z))
    if (z === MAX_TILE_ZOOM) keptMax = kept
    const cellsFc = feature(t, {
      type: 'GeometryCollection',
      geometries: geoms.map((g) => {
        const { i } = g.properties
        const l = idx.locs[i]
        const cat = category(i)
        const w = cat === 'sea' || cat === 'lake'
        const x = cat === 'impassable_land' || cat === 'non_ownable_land'
        const p = w ? waterColor(i) : countryColors[l[6]] || (x ? WASTE : UNOWNED)
        return { ...g, properties: { i, o: l[6], c: l[7], r: l[8], w, x, p } }
      }),
    })
    const countriesFc = mergeBy((i) => {
      const k = idx.locs[i][6]
      return k >= 0 && category(i) !== 'sea' ? k : null
    }, (k) => ({ o: k }))
    // 省界仅存陆地内部公共边单线（去重相邻双边与海岸线，减少 ~65% 顶点）
    const provLines = mesh(t, t.objects.cells, (a, b) => {
      if (a === b) return false
      const ia = a.properties.i, ib = b.properties.i
      return category(ia) !== 'sea' && category(ib) !== 'sea' && idx.locs[ia][13] !== idx.locs[ib][13]
    })
    const provincesFc = { type: 'FeatureCollection', features: provLines.coordinates.length ? [{ type: 'Feature', properties: {}, geometry: provLines }] : [] }
    return [['cells', cellsFc], ['countries', countriesFc], ['provinces', provincesFc]]
  })

  // 4. 点选编号分片
  const pickDir = `${DATA}/pick`
  fs.rmSync(pickDir, { recursive: true, force: true })
  fs.mkdirSync(pickDir)
  for (let i = 0; i < idx.locs.length; i += PICK_SHARD_SIZE) {
    fs.writeFileSync(`${pickDir}/${i / PICK_SHARD_SIZE}.json`, JSON.stringify(idx.locs.slice(i, i + PICK_SHARD_SIZE).map((l) => l[0])))
  }
  console.log(`detail tiles (z3..6): ${det.count} tiles (${(det.size / 1e6).toFixed(2)} MB raw), kept islands ${keptMax}`)
}

export const keyName = (k) => k.replace(/_/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase())

function encodeIndex() {
  const { locs, entries, tables, ...rest } = idx
  const col = (rows, k) => rows.map((r) => r[k])
  const delta10 = (xs) => { let p = 0; return xs.map((x) => { const n = Math.round(x * 10); const d = n - p; p = n; return d }) }

  // 1. 按语言拆分轻量 map-meta（单语仅 ~28-35 KB br，供图层切换与悬停瞬时响应）
  const slimTbl = (rows, zh) => rows.map((r) => [r[0], zh ? (r[2] || r[1]) : (r[1] || r[2])])
  const sMetaEn = JSON.stringify({
    owner: slimTbl(tables.owner, false),
    culture: slimTbl(tables.culture, false),
    religion: slimTbl(tables.religion, false),
    culture_group: rest.culture_group,
    religion_group: rest.religion_group,
  })
  const sMetaZh = JSON.stringify({
    owner: slimTbl(tables.owner, true),
    culture: slimTbl(tables.culture, true),
    religion: slimTbl(tables.religion, true),
    culture_group: rest.culture_group,
    religion_group: rest.religion_group,
  })
  fs.writeFileSync(`${DATA}/map-meta-en.json`, sMetaEn)
  fs.writeFileSync(`${DATA}/map-meta-zh.json`, sMetaZh)
  fs.rmSync(`${DATA}/map-meta.json`, { force: true })

  // 2. 按语言拆分地块索引（仅放大至 z>=3 或选地块图层时懒加载，英文版直减 ~42%）
  const baseLocs = {
    id: col(locs, 0),
    lon10: delta10(col(locs, 4)),
    lat10: delta10(col(locs, 5)),
    n: [3, 6, 7, 8].map((k) => [k, col(locs, k)]),
  }
  const enLocs = {
    category: tables.category,
    locs: { ...baseLocs, nm: locs.map((l) => (l[1] === keyName(l[0]) ? 0 : l[1])) },
  }
  const zhLocs = {
    category: tables.category,
    locs: { ...baseLocs, nm: col(locs, 2) },
  }
  const sEn = JSON.stringify(enLocs)
  const sZh = JSON.stringify(zhLocs)
  fs.writeFileSync(`${DATA}/idx-loc-en.json`, sEn)
  fs.writeFileSync(`${DATA}/idx-loc-zh.json`, sZh)
  fs.rmSync(`${DATA}/idx.json`, { force: true })
  fs.rmSync(`${DATA}/idx-map.json`, { force: true })

  // 3. 地块编号 -> [序号, 经度, 纬度] 分片：/_map/pick?id= 据此返回坐标，直达链接不等大索引就能定位
  const posDir = `${DATA}/pos`
  fs.rmSync(posDir, { recursive: true, force: true })
  fs.mkdirSync(posDir)
  const pos = Array.from({ length: LOC_POS_SHARDS }, () => ({}))
  locs.forEach((l, i) => { pos[fnv(l[0]) % LOC_POS_SHARDS][l[0]] = [i, Math.round(l[4] * 1000) / 1000, Math.round(l[5] * 1000) / 1000] })
  pos.forEach((m, k) => fs.writeFileSync(`${posDir}/${k}.json`, JSON.stringify(m)))

  // 4. 按语言拆分并精简国名标注（坐标保留 2 位小数，单语仅 ~18-20 KB br）
  const srcLabels = fs.existsSync(`${ROOT}build/cache/labels.json`)
    ? `${ROOT}build/cache/labels.json`
    : `${DATA}/labels.json`
  if (fs.existsSync(srcLabels)) {
    const labels = JSON.parse(fs.readFileSync(srcLabels, 'utf8'))
    const countryName = Object.fromEntries((entries.country || []).map(([id, en, zh]) => [id, { en, zh }]))
    const normLabel = (s) => (s || '').replace(/\u2011/g, '-')
    const names = tables.owner.map((r) => {
      const n = countryName[r[0]]
      return [normLabel(n?.en || r[1]), normLabel(n?.zh || r[2] || r[1])]
    })
    for (const [langKey, idxName] of [['en', 0], ['zh', 1]]) {
      const fc = {
        type: 'FeatureCollection',
        features: (labels.features || []).map((f) => {
          const pair = names[f.properties?.o]
          const nm = pair ? pair[idxName] : (f.properties?.[langKey] || f.properties?.en || '')
          return {
            type: 'Feature',
            properties: { a: f.properties.a, n: nm },
            geometry: {
              type: 'Point',
              coordinates: f.geometry.coordinates.map((v) => Math.round(v * 100) / 100),
            },
          }
        }),
      }
      fs.writeFileSync(`${DATA}/labels.${langKey}.json`, JSON.stringify(fc))
    }
    fs.rmSync(`${DATA}/labels.json`, { force: true })
  }

  const brSize = (s) => (zlib.brotliCompressSync(s).length / 1024).toFixed(1)
  console.log(`map-meta-en br ${brSize(sMetaEn)}K | map-meta-zh br ${brSize(sMetaZh)}K | idx-loc-en br ${brSize(sEn)}K | idx-loc-zh br ${brSize(sZh)}K`)
}

if (!process.env.SKIP_TILES) await encodeTiles()
encodeIndex()
