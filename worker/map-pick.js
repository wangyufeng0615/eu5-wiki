import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'
import { MAX_TILE_ZOOM, PICK_COORD_SCALE, PICK_SHARD_SIZE } from '../web/src/map-data.js'

function contains(rings, x, y) {
  let inside = false
  for (const ring of rings) {
    for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
      const a = ring[k], b = ring[j]
      if ((a.y > y) !== (b.y > y) && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) inside = !inside
    }
  }
  return inside
}

export function pickCoordinates(params) {
  const values = ['x', 'y'].map((k) => params.get(k))
  if (!values.every((v) => /^\d{1,8}$/.test(v ?? '') && Number(v) < PICK_COORD_SCALE)) return null
  return values.map(Number)
}

export async function pickLocation(assets, base, [x, y]) {
  const factor = (2 ** MAX_TILE_ZOOM) / PICK_COORD_SCALE
  const tx = x * factor, ty = y * factor
  const col = Math.floor(tx), row = Math.floor(ty)
  const compressed = await assets.fetch(`${base}/tiles/${MAX_TILE_ZOOM}/${col}/${row}.pbf.gz`)
  // Empty tiles are stored as zero-byte .pbf files.
  if (compressed.status === 404) return null
  if (!compressed.ok) throw new Error(`Map tile returned ${compressed.status}`)
  const decoded = new Response(compressed.body.pipeThrough(new DecompressionStream('gzip')))
  const cells = new VectorTile(new Pbf(await decoded.arrayBuffer())).layers.cells
  if (!cells) return null
  const px = (tx - col) * cells.extent, py = (ty - row) * cells.extent
  let index
  // Match the map's drawing order, with land above water.
  for (let k = cells.length - 1; k >= 0; k--) {
    const cell = cells.feature(k)
    if (!contains(cell.loadGeometry(), px, py)) continue
    index ??= cell.properties.i
    if (!cell.properties.w) { index = cell.properties.i; break }
  }
  if (!Number.isInteger(index)) return null
  const shard = await assets.fetch(`${base}/pick/${Math.floor(index / PICK_SHARD_SIZE)}.json`)
  if (!shard.ok) throw new Error(`Location index returned ${shard.status}`)
  return (await shard.json())[index % PICK_SHARD_SIZE] ?? null
}
