export const MAX_TILE_ZOOM = 6
export const PICK_SHARD_SIZE = 256
export const LOC_POS_SHARDS = 64
export const PICK_COORD_SCALE = 2 ** 24
export const DEFAULT_CENTER = [25, 35]
export const defaultMapZoom = () => matchMedia('(max-width: 900px)').matches ? 1.2 : 1.7
export const OCEAN = '#c9dce8'
export const WATER = {
  deep_ocean: '#bfd4e3', ocean: '#c6d9e6', ocean_wasteland: '#c2d6e4', coastal_ocean: '#d3e3ed',
  inland_sea: '#cfe0eb', narrows: '#d3e3ed', lakes: '#bcd6e7', high_lakes: '#bcd6e7',
}
export const WASTE = '#c4c0b8'
export const UNOWNED = '#e2e2dc'

export function hash(s) {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0
  return h
}

export function hsl(h, s, l) {
  s /= 100; l /= 100
  const k = (n) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))))
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

export function countryColor(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return `#${c.map((v) => Math.round(v + (255 - v) * 0.22).toString(16).padStart(2, '0')).join('')}`
}

// 文化组和宗教组共用色相，组内微调明暗和饱和度。
export function groupColors(ids, groupOf) {
  return ids.map((id) => {
    const hue = hash(groupOf[id] || id) % 360
    const v = hash(id)
    return hsl((hue + (v % 24) - 12 + 360) % 360, 34 + (v >> 5) % 20, 62 + ((v >> 9) % 14))
  })
}
