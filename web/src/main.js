import { DEFAULT_CENTER, defaultMapZoom, groupColors, hash, hsl } from './map-data.js'
import { renderTable } from './table.js'

// 数据目录带构建号（由 Worker 写在 <html data-data>），文件可长期缓存
const DATA = document.documentElement.dataset.data || '/data'
const SHARDS = 64

const I18N = {
  zh: {
    title: 'H2O 的 EU5 mod 工坊', search: '搜索条目', other: 'English', loading: '正在载入',
    map_loading: '正在载入地图', tiles_loading: '正在载入可点选的地块', map_error: '地图数据加载失败，请刷新重试',
    nav_map: '地图', nav_list: '条目索引', nav_random: '随机条目', nav_changelog: '更新日志',
    noresult: '没有找到这个条目', sources: '参考资料', official: '游戏内原文', more: '显示全部',
    born_here: '出生于此的人物', capital_of: '以此为首都的国家', holy_here: '这里的圣地', characters: '人物',
    members: '成员', read_more: '阅读全文', on_map: '在地图上查看', from_mod: '出自模组', workshop: '创意工坊页面',
    lead: (n) => `这里收录 H2O 为《欧陆风云5》制作的三个描述模组的全部 ${n.toLocaleString()} 篇条目。地图上点选任意地块，可以看到模组里与它相关的地块、国家、文化和宗教介绍。`,
    pick_hint: '点击地图上的任意地块，这里会列出模组里与它相关的全部条目。',
    layer: { political: '国家', culture: '文化', religion: '宗教', character: '人物出生地' },
    people_n: '位人物', and_more: (n) => `等 ${n} 个`, locs_n: '个地块', entries_n: '篇',
    rel: { location: '地块', country: '1337 年所属国家', culture: '文化', religion: '宗教' },
    f: {
      owner: '1337 年归属', culture: '文化', religion: '宗教', category: '类型', life: '生卒',
      country: '国家', birth: '出生地', dynasty: '王朝', capital: '首都', overlord: '宗主', group: '所属',
      language: '语言', location: '位置', type: '类型', home: '发源地', wikidata: 'Wikidata', count: '1337 年地块数',
      region: '地区', english: '英文名', chinese: '中文名',
    },
  },
  en: {
    title: "H2O's EU5 Mod Workshop", search: 'Search entries', other: '中文', loading: 'Loading',
    map_loading: 'Loading map', tiles_loading: 'Loading selectable locations', map_error: 'Could not load map data. Reload to retry.',
    nav_map: 'Map', nav_list: 'Index', nav_random: 'Random entry', nav_changelog: 'Changelog',
    noresult: 'No such entry', sources: 'References', official: 'In-game text', more: 'Show all',
    born_here: 'Born here', capital_of: 'Capital of', holy_here: 'Holy sites here', characters: 'Characters',
    members: 'Members', read_more: 'Read the full entry', on_map: 'View on map', from_mod: 'From the mod', workshop: 'Workshop page',
    lead: (n) => `All ${n.toLocaleString()} entries from H2O's three description mods for Europa Universalis V. Pick any location on the map to see every entry the mods have about it: the location, its country, culture and religion.`,
    pick_hint: 'Click any location on the map to list every mod entry related to it.',
    layer: { political: 'Countries', culture: 'Cultures', religion: 'Religions', character: 'Birthplaces' },
    people_n: 'characters', and_more: (n) => `and ${n - 3} more`, locs_n: 'locations', entries_n: 'entries',
    rel: { location: 'Location', country: 'Country in 1337', culture: 'Culture', religion: 'Religion' },
    f: {
      owner: 'Owner in 1337', culture: 'Culture', religion: 'Religion', category: 'Type', life: 'Life',
      country: 'Country', birth: 'Birthplace', dynasty: 'Dynasty', capital: 'Capital', overlord: 'Overlord', group: 'Group',
      language: 'Language', location: 'Location', type: 'Type', home: 'Home', wikidata: 'Wikidata', count: 'Locations in 1337',
      region: 'Region', english: 'English name', chinese: 'Chinese name',
    },
  },
}

const KINDS = {
  location: ['地块', 'Locations'], character: ['人物', 'Characters'], country: ['国家', 'Countries'],
  dynasty: ['王朝', 'Dynasties'], culture: ['文化', 'Cultures'], culture_group: ['文化组', 'Culture groups'],
  language: ['语言', 'Languages'], language_family: ['语族', 'Language families'], religion: ['宗教', 'Religions'],
  religion_group: ['宗教组', 'Religion groups'], religious_school: ['教派学派', 'Religious schools'],
  religious_aspect: ['宗教教义', 'Religious aspects'], god: ['神祇', 'Gods'], holy_site: ['圣地', 'Holy sites'],
  chivalric_order: ['骑士团', 'Chivalric orders'], community: ['社区贡献', 'Community'],
}

// 三个模组和它们各自新增的条目类目
const MODS = [
  { zh: '所有地块的描述', en: 'Descriptions for Every Tile', item: 3830305546, kinds: ['location'] },
  { zh: '所有历史人物的描述', en: 'Descriptions for Every Historical Character', item: 3833397845, kinds: ['character'] },
  { zh: '描述扩展：国家、文化、王朝及更多', en: 'Descriptions Expanded: Countries, Cultures, Dynasties & More', item: 3838927963,
    kinds: ['country', 'dynasty', 'culture', 'culture_group', 'language', 'language_family', 'religion', 'religion_group',
      'religious_school', 'religious_aspect', 'god', 'holy_site', 'chivalric_order'] },
]
const modOf = (kind) => MODS.find((m) => m.kinds.includes(kind))

const CATEGORY = {
  ownable_land: ['陆地', 'Land'], sea: ['海域', 'Sea'], lake: ['湖泊', 'Lake'],
  impassable_land: ['无法通行', 'Impassable'], non_ownable_land: ['荒地', 'Wasteland'],
}

const pathLang = location.pathname.split('/')[1]
const S = { lang: pathLang === 'en' || pathLang === 'zh' ? pathLang : (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en', layer: lsGet('layer') || 'country', idx: null, map: null, mapBox: null, shards: {} }
const $ = (s) => document.querySelector(s)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const t = (k) => I18N[S.lang][k]
const tf = (k) => I18N[S.lang].f[k]
const zh = () => S.lang === 'zh'
const L = (n) => (n ? (zh() ? n.zh || n.en : n.en || n.zh) : '')
const A = (n) => (n ? (zh() ? n.en : n.zh) : '')
const kindName = (k) => KINDS[k][zh() ? 0 : 1]

function lsGet(k) { try { return localStorage.getItem(k) } catch { return null } }
function lsSet(k, v) { try { localStorage.setItem(k, v) } catch { /* 无痕模式 */ } }

function fnv(s) {
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(s)) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return h
}
async function body(kind, id) {
  const key = `${kind}/${String(fnv(id) % (S.idx.tshards?.[kind] || SHARDS)).padStart(2, '0')}`
  S.shards[key] ??= fetch(`${DATA}/t/${key}.json`).then((r) => r.json())
  return (await S.shards[key])[id]
}
const textOf = (b) => (b ? (zh() ? b.texts.zh || b.texts.en : b.texts.en || b.texts.zh) || '' : '')
const paras = (txt) => (txt || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)

// ---------- 索引 ----------
// 索引拆成 idx-map.json（地图与地块表）和 idx-rest.json（人物与其余词条），按页面需求延迟加载
const keyName = (k) => k.replace(/_/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase())
function unpackMapIndex(raw) {
  const L = raw.locs
  const ids = L.id, ens = L.en, zhs = L.zh
  const lonD = L.lon10 || L.lon, latD = L.lat10 || L.lat
  const scale = L.lon10 ? 10 : 1000
  const nMap = {}
  for (const [k, col] of L.n) nMap[k] = col
  const c3 = nMap[3], c6 = nMap[6], c7 = nMap[7], c8 = nMap[8], c13 = nMap[13]
  const len = ids.length
  const locs = new Array(len)
  const locById = Object.create(null)
  const locNames = Object.create(null)
  let pLon = 0, pLat = 0
  for (let i = 0; i < len; i++) {
    pLon += lonD[i]
    pLat += latD[i]
    const id = ids[i]
    const en = ens[i] || keyName(id)
    const zhn = zhs[i]
    locs[i] = [id, en, zhn, c3[i], pLon / scale, pLat / scale, c6[i], c7[i], c8[i], -1, -1, -1, -1, c13[i], 0]
    locById[id] = i
    locNames[id] = { en, zh: zhn }
  }
  raw.locs = locs
  raw.locById = locById
  raw.name = { location: locNames, country: Object.create(null), culture: Object.create(null), religion: Object.create(null) }
  raw.facts = {}
  raw.entries = {}
  raw.chars = []
  raw.charsByTag = {}
  raw.charsByBirth = {}
  raw.tableIndex = {}
  for (const [tk, nk] of [['owner', 'country'], ['culture', 'culture'], ['religion', 'religion']]) {
    const tb = raw.tables[tk]
    const ti = Object.create(null)
    const nm = raw.name[nk]
    for (let i = 0; i < tb.length; i++) {
      const r = tb[i]
      ti[r[0]] = i
      nm[r[0]] = { en: r[1], zh: r[2] }
    }
    raw.tableIndex[tk] = ti
  }
  Object.defineProperty(raw, 'counts', {
    configurable: true,
    get() {
      const counts = { o: {}, c: {}, r: {} }
      for (let i = 0; i < locs.length; i++) {
        const l = locs[i]
        if (l[6] >= 0) counts.o[l[6]] = (counts.o[l[6]] || 0) + 1
        if (l[7] >= 0) counts.c[l[7]] = (counts.c[l[7]] || 0) + 1
        if (l[8] >= 0) counts.r[l[8]] = (counts.r[l[8]] || 0) + 1
      }
      Object.defineProperty(raw, 'counts', { value: counts })
      return counts
    },
  })
  return raw
}
function mergeRestIndex(idx, rest) {
  idx.entries = rest.entries
  for (const [kind, rows] of Object.entries(rest.entries)) {
    const nm = (idx.name[kind] = Object.create(null))
    const ft = (idx.facts[kind] = Object.create(null))
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      nm[r[0]] = { en: r[1], zh: r[2] }
      ft[r[0]] = r[3] || {}
    }
  }
  const C = rest.chars
  const pairs = C.pairs.map(([en, zhn]) => ({ en, zh: zhn }))
  const cLen = C.id.length
  const chars = new Array(cLen)
  const charName = (idx.name.character = Object.create(null))
  const byTag = (idx.charsByTag = Object.create(null))
  const byBirth = (idx.charsByBirth = Object.create(null))
  const p0 = C.p[0], p1 = C.p[1], p2 = C.p[2]
  for (let i = 0; i < cLen; i++) {
    const id = C.id[i], en = C.en[i], zhn = C.zh[i], tag = C.tag[i], life = C.life[i], birth = C.birth[i]
    const row = [id, en, zhn, tag, life, birth, p0[i] >= 0 ? pairs[p0[i]] : null, p1[i] >= 0 ? pairs[p1[i]] : null, p2[i] >= 0 ? pairs[p2[i]] : null]
    chars[i] = row
    charName[id] = { en, zh: zhn }
    if (tag) (byTag[tag] ??= []).push(row)
    if (birth) (byBirth[birth] ??= []).push(row)
  }
  idx.chars = chars
  idx._full = true
  return idx
}

let mapIndexReq, restIndexReq, commReq, fontsRequest
function loadFonts() {
  fontsRequest ??= (S.lang === 'zh' ? import('./fonts-zh.css') : import('./fonts-en.css')).catch(console.error)
}
const fetchJson = async (file, priority = 'auto') => {
  const response = await fetch(`${DATA}/${file}`, { priority })
  if (!response.ok) throw new Error(`Could not load ${file} (${response.status})`)
  return response.json()
}
function loadMapIndex(priority = 'auto') {
  mapIndexReq ??= fetchJson('idx-map.json', priority).then((raw) => {
    S.idx = unpackMapIndex(raw)
    return S.idx
  }).catch((error) => { mapIndexReq = null; throw error })
  return mapIndexReq
}
function loadFullIndex(priority = 'auto') {
  if (S.idx?._full) return Promise.resolve(S.idx)
  restIndexReq ??= Promise.all([loadMapIndex(priority), fetchJson('idx-rest.json', priority)]).then(([idx, rest]) => {
    return mergeRestIndex(idx, rest)
  }).catch((error) => { restIndexReq = null; throw error })
  return restIndexReq
}
function loadCommunity(priority = 'auto') {
  if (S.comm) return Promise.resolve(S.comm)
  commReq ??= fetchJson('community.json', priority).then((comm) => {
    S.comm = buildCommunity(comm)
    return S.comm
  }).catch((error) => { commReq = null; throw error })
  return commReq
}
function loadIndex(priority = 'auto') {
  return Promise.all([loadFullIndex(priority), loadCommunity(priority)])
}
const MAP_ONLY_LAYERS = new Set(['country', 'culture', 'religion', 'location'])

const attrName = (key) => {
  if (CATEGORY[key]) return CATEGORY[key][zh() ? 0 : 1]
  const n = S.idx.attr_names[key]
  return n && (n.en || n.zh) ? L(n) : key.replace(/_/g, ' ')
}
const href = (kind, id) => `/${S.lang}/${kind}/${encodeURIComponent(id)}`
const pathOf = (...xs) => `/${S.lang}/${xs.map(encodeURIComponent).join('/')}`
// 站内跳转不刷新页面；换语言是另一套 URL，整页跳转并记住选择
function navigate(path, replace = false) {
  if (path === location.pathname) return
  history[replace ? 'replaceState' : 'pushState'](null, '', path)
  route()
}
function link(kind, id, fallback) {
  const n = S.idx.name[kind]?.[id]
  if (!n) return esc(fallback ? L(fallback) : id)
  return `<a href="${href(kind, id)}">${esc(L(n))}</a>`
}
const swatch = (c) => (c ? `<span class="swatch" style="background:${c}"></span>` : '')
const ownerTag = (l) => (l[6] >= 0 ? S.idx.tables.owner[l[6]][0] : null)
const cultureId = (l) => (l[7] >= 0 ? S.idx.tables.culture[l[7]][0] : null)
const religionId = (l) => (l[8] >= 0 ? S.idx.tables.religion[l[8]][0] : null)
function whereParts(l) {
  const w = S.idx.tables.where[l[13]]
  return w ? (zh() ? w[1] : w[0]).split(' / ') : []
}

// ---------- 地图（全站共用一个实例，按页面挂到不同位置） ----------
async function mountMap(slot) {
  if (!S.map) {
    const { createMap } = await import('./map.js')
    if (!slot.isConnected) return null
    if (!S.map) {
      S.mapBox = document.createElement('div')
      S.mapBox.id = 'mapbox'
      slot.appendChild(S.mapBox)
      S.map = createMap({ el: S.mapBox, lang: S.lang, data: DATA, view: slot.previewMap?.view() })
      S.map.onHover = (i, x, y) => { if (S.idx) showTip(i, x, y) }
      S.map.onLeave = hideTip
    }
  }
  S.map.mount(slot)
  return S.map
}
function parkMap() {
  $('#slot-map')?.previewMap?.dispose()
  if (S.mapBox) $('#parking').appendChild(S.mapBox)
  hideTip()
}

// ---------- 图层：每个类目一层，规则是“这块地对应哪些条目” ----------
const pastel = (key, hueKey) => {
  const v = hash(String(key))
  const h = hash(String(hueKey ?? key)) % 360
  return hsl((h + (v % 24) - 12 + 360) % 360, 36 + (v >> 5) % 20, 64 + ((v >> 9) % 12))
}
const CHAR_STEPS = [[1, '#f4d58d'], [5, '#f2a65a'], [20, '#e5734f'], [60, '#c4455a'], [150, '#8c2d66']]
const charStep = (n) => { let c = ''; for (const [a, col] of CHAR_STEPS) if (n >= a) c = col; return c }
const layerCache = {}
function layerData(kind) {
  if (layerCache[kind]) return layerCache[kind]
  const idx = S.idx
  const F = idx.facts
  const inv = (k, field) => {
    const m = {}
    for (const [id, f] of Object.entries(F[k] || {})) for (const x of f[field] || []) if (x) (m[x] ??= []).push(id)
    return m
  }
  const byEn = (k) => Object.fromEntries((idx.entries[k] || []).map((r) => [r[1], r[0]]))
  const has = (k, id) => (id && idx.name[k]?.[id] ? [id] : [])
  const cf = (l) => F.culture[cultureId(l)] || {}
  let of, color
  switch (kind) {
    case 'location': of = (l) => [l[0]]; color = (ids, l) => pastel(l[13], whereParts(l)[2]); break
    case 'character': of = (l) => (idx.charsByTag[ownerTag(l)] || []).map((c) => c[0]); color = (ids) => charStep(ids.length); break
    case 'country': of = (l) => has('country', ownerTag(l)); color = (ids, l) => idx.countryColors[l[6]]; break
    case 'dynasty': { const m = inv('dynasty', 'countries'); of = (l) => m[ownerTag(l)] || []; color = (ids) => pastel(ids[0]); break }
    case 'chivalric_order': { const m = inv('chivalric_order', 'countries'); of = (l) => m[ownerTag(l)] || []; color = (ids) => pastel(ids[0]); break }
    case 'culture': {
      const colors = groupColors(idx.tables.culture.map((r) => r[0]), idx.culture_group)
      of = (l) => has('culture', cultureId(l)); color = (ids, l) => colors[l[7]]; break
    }
    case 'culture_group': { const g = byEn('culture_group'); of = (l) => has('culture_group', g[cf(l).group]); color = (ids) => pastel(ids[0]); break }
    case 'language': {
      const g = byEn('language')
      const fam = {}
      for (const [fid, f] of Object.entries(F.language_family || {})) for (const n of f.languages || []) fam[n] = fid
      of = (l) => has('language', g[cf(l).language]); color = (ids, l) => pastel(ids[0], fam[cf(l).language]); break
    }
    case 'language_family': {
      const fam = {}
      for (const [fid, f] of Object.entries(F.language_family || {})) for (const n of f.languages || []) fam[n] = fid
      of = (l) => has('language_family', fam[cf(l).language]); color = (ids) => pastel(ids[0]); break
    }
    case 'religion': {
      const colors = groupColors(idx.tables.religion.map((r) => r[0]), idx.religion_group)
      of = (l) => has('religion', religionId(l)); color = (ids, l) => colors[l[8]]; break
    }
    case 'religion_group': of = (l) => has('religion_group', idx.religion_group[religionId(l)]); color = (ids) => pastel(ids[0]); break
    case 'religious_school': case 'religious_aspect': case 'god': {
      const m = inv(kind, 'religions'); of = (l) => m[religionId(l)] || []; color = (ids, l) => pastel(religionId(l)); break
    }
    case 'holy_site': of = (l) => idx.holyAt[l[0]] || []; color = (ids) => pastel(ids[0], F.holy_site[ids[0]]?.religion); break
    case 'community': of = (l) => [...new Set((S.comm.byEntry[`location:${l[0]}`] || []).map((c) => c.who.name))]; color = (ids) => S.comm.color[ids[0]]; break
    default: of = () => []; color = () => ''
  }
  const ids = [], byEntry = {}
  idx.locs.forEach((l, i) => {
    const xs = of(l)
    ids.push(xs)
    for (const x of xs) (byEntry[x] ??= []).push(i)
  })
  // 只有首次使用这个图层时才算它的配色。
  const d = { ids, byEntry }
  Object.defineProperty(d, 'colors', { get() { return (this._c ??= idx.locs.map((l, i) => (ids[i].length ? color(ids[i], l) || '' : ''))) } })
  return (layerCache[kind] = d)
}
if (import.meta.env.DEV) window.__layerData = (k) => layerData(k)
const colorSpecCache = {}
function layerColorSpec(kind) {
  if (kind === 'country') return null
  if (colorSpecCache[kind]) return colorSpecCache[kind]
  const idx = S.idx
  const F = idx.facts
  const Tb = idx.tables
  const inv = (k, field) => {
    const m = {}
    for (const [id, f] of Object.entries(F[k] || {})) for (const x of f[field] || []) if (x) (m[x] ??= []).push(id)
    return m
  }
  const byEn = (k) => Object.fromEntries((idx.entries[k] || []).map((r) => [r[1], r[0]]))
  const has = (k, id) => (id && idx.name[k]?.[id] ? id : '')
  let spec
  if (kind === 'culture') {
    const cols = groupColors(Tb.culture.map((r) => r[0]), idx.culture_group)
    spec = { prop: 'c', colors: Tb.culture.map((r, j) => (has('culture', r[0]) ? cols[j] : '')) }
  } else if (kind === 'religion') {
    const cols = groupColors(Tb.religion.map((r) => r[0]), idx.religion_group)
    spec = { prop: 'r', colors: Tb.religion.map((r, j) => (has('religion', r[0]) ? cols[j] : '')) }
  } else if (kind === 'character') {
    spec = { prop: 'o', colors: Tb.owner.map((r) => { const n = (idx.charsByTag[r[0]] || []).length; return n ? charStep(n) : '' }) }
  } else if (kind === 'dynasty' || kind === 'chivalric_order') {
    const m = inv(kind, 'countries')
    spec = { prop: 'o', colors: Tb.owner.map((r) => { const xs = m[r[0]]; return xs?.length ? pastel(xs[0]) : '' }) }
  } else if (kind === 'culture_group') {
    const g = byEn('culture_group')
    spec = { prop: 'c', colors: Tb.culture.map((r) => { const id = has('culture_group', g[F.culture?.[r[0]]?.group]); return id ? pastel(id) : '' }) }
  } else if (kind === 'language') {
    const g = byEn('language'), fam = {}
    for (const [fid, f] of Object.entries(F.language_family || {})) for (const n of f.languages || []) fam[n] = fid
    spec = { prop: 'c', colors: Tb.culture.map((r) => { const lg = F.culture?.[r[0]]?.language; const id = has('language', g[lg]); return id ? pastel(id, fam[lg]) : '' }) }
  } else if (kind === 'language_family') {
    const fam = {}
    for (const [fid, f] of Object.entries(F.language_family || {})) for (const n of f.languages || []) fam[n] = fid
    spec = { prop: 'c', colors: Tb.culture.map((r) => { const id = has('language_family', fam[F.culture?.[r[0]]?.language]); return id ? pastel(id) : '' }) }
  } else if (kind === 'religion_group') {
    spec = { prop: 'r', colors: Tb.religion.map((r) => { const id = has('religion_group', idx.religion_group[r[0]]); return id ? pastel(id) : '' }) }
  } else if (kind === 'religious_school' || kind === 'religious_aspect' || kind === 'god') {
    const m = inv(kind, 'religions')
    spec = { prop: 'r', colors: Tb.religion.map((r) => (m[r[0]]?.length ? pastel(r[0]) : '')) }
  } else {
    spec = { prop: 'i', colors: layerData(kind).colors }
  }
  return (colorSpecCache[kind] = spec)
}
function applyLayer(m, kind) {
  if (m.layer !== kind) m.setColors(kind, layerColorSpec(kind), { countryLabels: ['country', 'character', 'dynasty', 'chivalric_order'].includes(kind) })
}
const LAYER_GROUPS = [['location'], ['character'], ['country', 'dynasty', 'chivalric_order', 'culture', 'culture_group', 'language', 'language_family',
  'religion', 'religion_group', 'religious_school', 'religious_aspect', 'god', 'holy_site'], ['community']]
function layerBar() {
  return `<div class="layerbar">${LAYER_GROUPS.map((g) => `<div class="lg">${g.map((k) =>
    `<button data-layer="${k}" class="${k === S.layer ? 'on' : ''}" disabled>${kindName(k)}</button>`).join('')}</div>`).join('')}</div>`
}

// ---------- 悬停提示：地名 + 当前图层里这块地对应的条目 ----------
let tipEl = null, tipIdx = -1, tipLayer = '', tipW = 0
function showTip(i, x, y) {
  tipEl ??= $('#tip')
  if (i !== tipIdx || S.layer !== tipLayer) {
    tipIdx = i
    tipLayer = S.layer
    const l = S.idx.locs[i]
    let sub = ''
    if (S.layer === 'country') {
      const id = ownerTag(l)
      if (id && S.idx.name.country[id]) sub = L(S.idx.name.country[id])
    } else if (S.layer === 'culture') {
      const id = cultureId(l)
      if (id && S.idx.name.culture[id]) sub = L(S.idx.name.culture[id])
    } else if (S.layer === 'religion') {
      const id = religionId(l)
      if (id && S.idx.name.religion[id]) sub = L(S.idx.name.religion[id])
    } else if (S.layer === 'character') {
      const n = (S.idx.charsByTag[ownerTag(l)] || []).length
      if (n) sub = `${L(S.idx.name.country[ownerTag(l)])} · ${n} ${t('people_n')}`
    } else if (S.layer === 'community') {
      sub = (S.comm?.byEntry[`location:${l[0]}`] || []).map((c) => `${c.who.name} · ${c.item.version}`).join('、')
    } else if (S.layer !== 'location') {
      const ids = layerData(S.layer).ids[i]
      sub = ids.slice(0, 3).map((id) => L(S.idx.name[S.layer][id])).join('、') + (ids.length > 3 ? ` ${t('and_more')(ids.length)}` : '')
    }
    tipEl.innerHTML = `<b>${esc(L({ en: l[1], zh: l[2] }))}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`
    tipEl.hidden = false
    tipW = tipEl.offsetWidth
  } else if (tipEl.hidden) {
    tipEl.hidden = false
  }
  const px = x + 14 + tipW > innerWidth ? x - tipW - 10 : x + 14
  tipEl.style.transform = `translate3d(${px}px, ${y + 16}px, 0)`
}
function hideTip() { if (tipEl) tipEl.hidden = true; tipIdx = -1 }

// ---------- 页面：地图（首页就是它） ----------
function homePanel() {
  const k = S.idx.kinds
  const total = Object.values(k).reduce((a, b) => a + b, 0)
  return `<h1 class="home-title">${esc(t('title'))}</h1><p class="lead">${esc(t('lead')(total))}</p>${MODS.map((m) => `
    <section class="portal">
      <h2>${esc(zh() ? m.zh : m.en)}</h2>
      <ul>${m.kinds.filter((x) => k[x]).map((x) => `<li><a href="${pathOf('list', x)}">${kindName(x)}</a><span>${k[x].toLocaleString()}</span></li>`).join('')}</ul>
      <a class="ext" href="https://steamcommunity.com/sharedfiles/filedetails/?id=${m.item}" target="_blank" rel="noopener">${t('workshop')} ↗</a>
    </section>`).join('')}${communityPanel()}`
}

// ---------- 社区贡献：各模组工坊页致谢里的玩家反馈 ----------
function buildCommunity(list) {
  const byEntry = {}, color = {}
  const palette = ['#c0504d', '#4f81bd', '#9b6a2f', '#2f8f6b', '#8064a2', '#c77c1e']
  list.forEach((who, j) => {
    color[who.name] = palette[j % palette.length]
    for (const item of who.items) for (const [k, id] of item.entries) (byEntry[`${k}:${id}`] ??= []).push({ who, item })
  })
  return { list, byEntry, color }
}
function entryLinks(item) {
  const xs = item.entries
  if (xs.length > 6) return `<span class="dim">${xs.length.toLocaleString()} ${t('locs_n')}</span>`
  return xs.map(([k, id]) => link(k, id)).join('、')
}
function communityPanel() {
  const modName = (k) => { const m = modOf(k); return zh() ? m.zh : m.en }
  return `<section class="portal community"><h2>${kindName('community')}</h2>${S.comm.list.map((who) => `
    <div class="who"><div class="wn">${swatch(S.comm.color[who.name])}<a href="${esc(who.url)}" target="_blank" rel="noopener">${esc(who.name)}</a><span class="plat">${esc(L(who.platform))}</span></div>
    <ul>${who.items.map((it) => `<li><span class="ver" title="${esc(modName(it.mod))}">${esc(it.version)}</span><span>${esc(zh() ? it.zh : it.en)}<br>${entryLinks(it)}</span></li>`).join('')}</ul></div>`).join('')}
  </section>`
}
let curLoc = null
async function pageMap(locId, my) {
  const page = $('#page')
  if (!$('#slot-map')) {
    page.className = 'page mappage'
    page.innerHTML = '<aside class="inspector"><div id="insp"></div></aside><div class="mapcol"><div class="slot" id="slot-map"></div></div>'
  }
  const slot = $('#slot-map')
  if (!slot.querySelector('.map-status')) slot.insertAdjacentHTML('beforeend', `<div class="map-status" role="status">${t('map_loading')}</div>`)
  const status = slot.querySelector('.map-status')
  const preview = slot.previewMap
  const reusingMap = S.map && !slot.contains(S.mapBox)
  let layers = page.querySelector('.layerbar')
  if (!layers) {
    slot.insertAdjacentHTML('afterend', layerBar())
    layers = page.querySelector('.layerbar')
    layers.addEventListener('click', async (e) => {
      const btn = e.target.closest('button')
      if (!btn || btn.disabled) return
      const next = btn.dataset.layer
      S.layer = next
      lsSet('layer', S.layer)
      for (const b of layers.querySelectorAll('button')) b.classList.toggle('on', b === btn)
      if (next === 'community') await Promise.all([loadMapIndex(), loadCommunity()])
      else if (MAP_ONLY_LAYERS.has(next)) await loadMapIndex()
      else await loadFullIndex()
      if (S.layer !== next || !S.map) return
      S.map.setIndex(S.idx)
      applyLayer(S.map, S.layer)
      if (curLoc != null) renderInspector(curLoc)
    })
  }
  try {
    const fastHome = locId == null && S.layer === 'country' && !!preview
    if (fastHome) {
      // 首屏默认国家图层完全由矢量瓦片与 labels.json 渲染；idx-map.json 延后到首次交互（悬停/缩放/切层/点击）时再拉取
      const m = await mountMap(slot)
      if (!m || my !== seq) return
      const warmMapIndex = () => { loadMapIndex('high').then((idx) => m.setIndex(idx)).catch(console.error) }
      m.onNeedIndex = warmMapIndex
      m.onPick = async (k) => { const idx = await loadMapIndex(); m.setIndex(idx); if (my === seq) navigate(pathOf('map', idx.locs[k][0])) }
      curLoc = null
      await m.styleReady
      if (my !== seq) return
      m.highlight(null)
      m.select(null)
      const tilesReady = await m.ready
      if (my !== seq) return
      const ready = tilesReady && await preview.handoff(m.showView)
      if (my !== seq) return
      status.hidden = ready
      if (ready) {
        for (const button of layers.querySelectorAll('button')) button.disabled = false
        if (!performance.getEntriesByName('eu5-map-ready').length) performance.mark('eu5-map-ready')
        loadFonts()
        for (const el of [slot, layers]) {
          el.addEventListener('pointerenter', warmMapIndex, { once: true, passive: true })
          el.addEventListener('pointerdown', warmMapIndex, { once: true, passive: true })
        }
      } else {
        status.textContent = slot.querySelector('.map-preview')?.dataset.detailError || t('map_error')
      }
      return
    }

    // 选中某地块、切换回首页或使用非默认图层时，按需加载所需索引分片
    const needFull = locId != null || (!MAP_ONLY_LAYERS.has(S.layer) && S.layer !== 'community')
    const needComm = locId != null || S.layer === 'community' || !preview
    const idxPromise = Promise.all([
      needFull ? loadFullIndex(preview ? 'low' : 'auto') : loadMapIndex(preview ? 'low' : 'auto'),
      needComm ? loadCommunity(preview ? 'low' : 'auto') : Promise.resolve(),
    ])
    const [m] = await Promise.all([mountMap(slot), idxPromise])
    if (!m || my !== seq) return
    if (reusingMap && !preview && locId == null) m.view(DEFAULT_CENTER, defaultMapZoom())
    if (!preview && !status.hidden) status.textContent = t('tiles_loading')
    m.onPick = (k) => { if (my === seq) navigate(pathOf('map', S.idx.locs[k][0])) }
    const i = locId != null ? S.idx.locById[locId] ?? null : null
    curLoc = i
    const panel = $('#insp')
    const hasPreviewText = i != null && preview && panel.dataset.location === locId
    if (!hasPreviewText) {
      panel.innerHTML = i == null ? homePanel() : inspHead(i)
      panel.dataset.location = i == null ? '' : locId
      panel.parentElement.scrollTop = 0
      if (i != null) renderInspector(i)
    }
    await m.styleReady
    if (my !== seq) return
    m.setIndex(S.idx)
    applyLayer(m, S.layer)
    m.highlight(null)
    m.select(i)
    if (i != null && !preview) m.focusLoc(i, 5, true)
    const tilesReady = await m.ready
    if (my !== seq) return
    const ready = tilesReady && (!preview || await preview.handoff(m.showView))
    if (my !== seq) return
    status.hidden = ready
    if (ready) {
      for (const button of layers.querySelectorAll('button')) button.disabled = false
      if (hasPreviewText) renderInspector(i)
      if (!performance.getEntriesByName('eu5-map-ready').length) performance.mark('eu5-map-ready')
      loadFonts()
    } else {
      status.textContent = preview ? slot.querySelector('.map-preview')?.dataset.detailError || t('map_error') : t('map_error')
    }
  } catch (error) {
    if (my === seq) status.textContent = slot.querySelector('.map-preview')?.dataset.detailError || t('map_error')
    console.error(error)
  }
}
let inspectorRequest = 0
async function renderInspector(i) {
  const request = ++inspectorRequest
  const html = await inspector(i, S.layer).catch((error) => { console.error(error); return null })
  const el = $('#insp')
  if (request !== inspectorRequest || curLoc !== i || !el || html == null) return
  const top = el.parentElement.scrollTop
  el.innerHTML = html
  el.parentElement.scrollTop = top
}

// 选中一个地块：先列地块正文，再列当前图层对应的条目，最后补上国家、文化、宗教等其余关联，全部完整正文
async function inspector(i, layer) {
  const l = S.idx.locs[i]
  const full = (b) => paras(textOf(b)).map((p) => `<p>${esc(p)}</p>`).join('')
  const shown = new Set()
  const cardOf = (kind, id, b, label, extra = '') => {
    const name = S.idx.name[kind]?.[id] || b?.name
    if (!b || !name) return ''
    shown.add(`${kind}:${id}`)
    return `<section class="rel"><div class="rk">${esc(label)}</div>
      <h3><a href="${href(kind, id)}">${esc(L(name))}</a>${extra ? ` <span class="dim">${esc(extra)}</span>` : ''}</h3>
      <div class="rt">${full(b)}</div></section>`
  }
  const card = async (kind, id, label) => (id && !shown.has(`${kind}:${id}`) ? cardOf(kind, id, await body(kind, id), label) : '')
  const relList = [
    ['country', ownerTag(l), t('rel').country], ['culture', cultureId(l), t('rel').culture], ['religion', religionId(l), t('rel').religion],
    ...(S.idx.capitals[l[0]] || []).filter((c) => c !== ownerTag(l)).map((c) => ['country', c, t('capital_of')]),
    ...(S.idx.holyAt[l[0]] || []).map((h) => ['holy_site', h, t('holy_here')]),
  ]
  // 要用到的正文分片同时开始下载（body 会缓存请求），下面按顺序拼装时不再逐个等网络
  const layerIds = !['character', 'community', 'location'].includes(layer) ? layerData(layer).ids[i] : []
  for (const [kind, id] of [...relList, ...layerIds.map((id) => [layer, id])]) if (id) body(kind, id).catch(() => {})
  const tag = ownerTag(l)
  const charsReq = layer === 'character' && (S.idx.charsByTag[tag] || []).length
    ? fetch(`${DATA}/t/chars_by_country/${tag}.json`).then((r) => r.json()) : null
  const b = await body('location', l[0])
  let layerHtml = ''
  if (layer === 'character') {
    const list = S.idx.charsByTag[tag] || []
    if (list.length) {
      const bs = await charsReq
      layerHtml = `<h3 class="sect">${esc(L(S.idx.name.country[tag]))} · ${list.length} ${t('people_n')}</h3>` +
        list.map((c) => cardOf('character', c[0], bs[c[0]], kindName('character'), c[4])).join('')
    }
  } else if (layer === 'community') {
    layerHtml = (S.comm.byEntry[`location:${l[0]}`] || []).map(({ who, item }) => `<section class="rel credit">
      <div class="rk">${swatch(S.comm.color[who.name])}${esc(kindName('community'))} · ${esc(L(who.platform))} · ${esc(item.version)}</div>
      <h3><a href="${esc(who.url)}" target="_blank" rel="noopener">${esc(who.name)}</a></h3>
      <div class="rt"><p>${esc(zh() ? item.zh : item.en)}</p></div></section>`).join('')
  } else if (layer !== 'location') {
    layerHtml = (await Promise.all(layerIds.map((id) => card(layer, id, kindName(layer))))).join('')
  }
  const rest = []
  for (const [kind, id, label] of relList) rest.push(await card(kind, id, label))
  return `${inspHead(i)}
    <div class="ix">${full(b)}</div>
    <div class="rels">${layerHtml}${rest.join('')}</div>`
}
// 面板标题部分不需要下载正文，点击后先显示，正文到了再补全
function inspHead(i) {
  const l = S.idx.locs[i]
  return `
    <div class="crumbs">${whereParts(l).map((p) => `<span>${esc(p)}</span>`).join('')}</div>
    <h2 class="it"><a href="${href('location', l[0])}">${esc(L({ en: l[1], zh: l[2] }))}</a></h2>
    <div class="ia">${esc(A({ en: l[1], zh: l[2] }))} · ${esc(attrName(S.idx.tables.category[l[3]]))}</div>`
}

// ---------- 页面：条目文章 ----------
const pairText = (s) => { if (!s) return ''; const [en, z] = s.split(' / '); return esc(L({ en, zh: z || en })) }
function sectionList(title, items, cols = true) {
  if (!items.length) return ''
  const id = 'l' + Math.random().toString(36).slice(2, 8)
  const cap = 60
  return `<h2>${esc(title)}</h2><ul class="${cols ? 'cols' : 'plain'}" id="${id}">${items.slice(0, cap).map((x) => `<li>${x}</li>`).join('')}</ul>${items.length > cap
    ? `<button class="linkbtn" data-expand="${id}">${t('more')}（${items.length}）</button>` : ''}`
}
const charItem = (c) => `<a href="${href('character', c[0])}">${esc(L({ en: c[1], zh: c[2] }))}</a> <span class="dim">${esc(c[4])}</span>`

async function article(kind, id) {
  const idx = S.idx
  const g0 = idx.facts[kind]?.[id]
  let b, name, rows = [], sections = '', focus = null, crumbs = [kindName(kind)], expand = {}, sel = null, extraLocs = []
  if (kind === 'location') {
    const i = idx.locById[id]
    if (i == null) return null
    const l = idx.locs[i]
    b = await body('location', id)
    name = { en: l[1], zh: l[2] }
    crumbs = whereParts(l)
    rows = [
      [tf('category'), esc(attrName(idx.tables.category[l[3]]))],
      [tf('owner'), l[6] >= 0 ? swatch(null) + link('country', ownerTag(l)) : ''],
      [tf('culture'), l[7] >= 0 ? link('culture', cultureId(l)) : ''],
      [tf('religion'), l[8] >= 0 ? link('religion', religionId(l)) : ''],
    ]
    sections = sectionList(t('capital_of'), (idx.capitals[id] || []).map((c) => link('country', c)), false) +
      sectionList(t('holy_here'), (idx.holyAt[id] || []).map((h) => link('holy_site', h)), false)
    focus = (m) => { applyLayer(m, 'country'); m.highlight(null); m.select(i); m.focusLoc(i, 5) }
  } else if (kind === 'character') {
    b = await body('character', id)
    if (!b) return null
    name = b.name
    const g = b.game || {}
    const tag = (g.country || '').split(' ')[0]
    rows = [
      [tf('life'), esc(b.life || '')],
      [tf('country'), tag ? link('country', tag) : ''],
      [tf('birth'), b.birth ? link('location', b.birth) : pairText(g.birth_place)],
      [tf('dynasty'), pairText(g.dynasty)],
      [tf('culture'), pairText(g.culture)],
      [tf('religion'), pairText(g.religion)],
      [tf('wikidata'), b.wikidata ? `<a href="https://www.wikidata.org/wiki/${esc(b.wikidata)}" target="_blank" rel="noopener">${esc(b.wikidata)}</a>` : ''],
    ]
  } else {
    b = await body(kind, id)
    if (!b) return null
    name = b.name
    const g = b.game || {}
    const ref = (o, k) => (o?.id ? link(k, o.id, o) : '')
    const locOf = (o) => (o?.id != null ? idx.locById[o.id] : null)
    if (kind === 'country') {
      const oi = idx.tableIndex.owner[id]
      const overlord = (g.overlord || '').split(' ')[0]
      rows = [
        [tf('count'), oi != null ? swatch(null) + (idx.counts.o[oi] || 0).toLocaleString() : ''],
        [tf('capital'), ref(g.capital, 'location')], [tf('culture'), ref(g.culture, 'culture')],
        [tf('religion'), ref(g.religion, 'religion')], [tf('overlord'), overlord ? link('country', overlord) : ''],
      ]
      expand.chars = (idx.charsByTag[id] || []).map(charItem)
      sections = sectionList(t('characters'), expand.chars)
      const ci = locOf(g.capital)
      if (ci != null) sel = ci
    } else if (kind === 'culture' || kind === 'religion') {
      const ti = idx.tableIndex[kind][id]
      if (kind === 'culture') rows = [[tf('language'), g.language ? esc(L(g.language)) : ''], [tf('group'), (g.culture_groups || []).map(esc).join(', ')]]
      else rows = [[tf('group'), ref(g.group, 'religion_group')]]
      const key = kind === 'culture' ? 'c' : 'r'
      if (ti != null) {
        rows.unshift([tf('count'), (idx.counts[key][ti] || 0).toLocaleString()])
      } else {
        const byName = (idx.locIndexByName ??= Object.fromEntries(idx.locs.map((l, i) => [l[1], i])))
        extraLocs = (g.main_locations || []).map((s) => byName[s.split(' (')[0]]).filter((i) => i != null)
      }
    } else if (kind === 'religion_group' || kind === 'culture_group') {
      const members = kind === 'religion_group'
        ? Object.entries(idx.religion_group).filter(([, gid]) => gid === id).map(([r]) => r)
        : Object.entries(idx.culture_group).filter(([, gn]) => gn === b.name.en).map(([c]) => c)
      const k = kind === 'religion_group' ? 'religion' : 'culture'
      sections = sectionList(t('members'), members.map((x) => link(k, x)))
    } else {
      const loc = g.location || g.home
      rows = [
        [kind === 'dynasty' ? tf('home') : tf('location'), ref(loc, 'location')],
        [tf('type'), g.type ? esc(g.type) : ''],
        [tf('religion'), g.religion ? ref(g.religion, 'religion') : (g.religions || []).map((r) => ref(r, 'religion')).join('、')],
        [tf('language'), (g.languages || []).map(esc).join('、')],
      ]
      if (kind === 'dynasty') sections = sectionList(tf('country'), (g.countries || []).map((c) => link('country', c.split(' ')[0])), false)
      if (locOf(loc) != null) sel = locOf(loc)
    }
  }
  void g0
  if (kind !== 'location') {
    // 信息框小地图：用本类目的图层，高亮这个条目对应的地块
    const locs = layerData(kind).byEntry[id] || extraLocs
    if (locs.length || sel != null) {
      focus = (m) => {
        applyLayer(m, kind)
        m.select(sel)
        if (locs.length) m.highlight('i', locs)
        else { m.highlight(null); m.focusLoc(sel, 4.5) }
      }
    }
  }
  const mod = modOf(kind)
  const alt = A(name)
  rows.unshift([zh() ? tf('english') : tf('chinese'), alt && alt !== L(name) ? esc(alt) : ''])
  const refs = b?.sources?.length ? `<h2>${t('sources')}</h2><ol class="refs">${b.sources.map((u) =>
    `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(decodeURI(u).replace(/^https?:\/\//, ''))}</a></li>`).join('')}</ol>` : ''
  const html = `
    <article class="article">
      <div class="crumbs">${crumbs.map((p) => `<span>${esc(p)}</span>`).join('')}</div>
      <h1>${esc(L(name))}</h1>
      <div class="art">
        <aside class="infobox">
          <div class="ib-title">${esc(L(name))}</div>
          ${focus ? '<div class="slot" id="slot-ib"></div>' : ''}
          <table>${rows.filter(([, v]) => v).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join('')}</table>
          ${focus && kind === 'location' ? `<a class="ib-link" href="${pathOf('map', id)}">${t('on_map')} →</a>` : ''}
          <div class="ib-mod">${t('from_mod')}<br><a href="https://steamcommunity.com/sharedfiles/filedetails/?id=${mod.item}" target="_blank" rel="noopener">${esc(zh() ? mod.zh : mod.en)}</a></div>
        </aside>
        <div class="text">${paras(textOf(b)).map((p) => `<p>${esc(p)}</p>`).join('')}</div>
      </div>
      ${sections}
      ${refs}
    </article>`
  return { html, focus, name, expand }
}

async function pageArticle(kind, id, my) {
  const page = $('#page')
  const a = await article(kind, id)
  if (my !== seq) return
  page.className = 'page'
  if (!a) { page.innerHTML = `<article class="article"><h1>${t('noresult')}</h1></article>`; return }
  page.innerHTML = a.html
  document.title = `${L(a.name)} - ${kindName(kind)} - ${t("title")}`
  page.querySelectorAll('[data-expand]').forEach((btn) => btn.addEventListener('click', () => {
    const ul = document.getElementById(btn.dataset.expand)
    const all = a.expand.chars || []
    ul.innerHTML = all.map((x) => `<li>${x}</li>`).join('')
    btn.remove()
  }))
  if (a.focus) {
    // 信息框地图滚到可见时才加载地图数据
    const slot = $('#slot-ib')
    await whenVisible(slot)
    if (my !== seq) return
    const m = await mountMap(slot)
    if (!m || my !== seq) return
    await m.styleReady
    if (my !== seq) return
    m.setIndex(S.idx)
    a.focus(m)
    m.onPick = (i) => navigate(href('location', S.idx.locs[i][0]))
  }
}

function whenVisible(el) {
  return new Promise((resolve) => {
    if (!el || !('IntersectionObserver' in window)) return resolve()
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); resolve() } }, { rootMargin: '200px' })
    io.observe(el)
  })
}

async function hydrateSsrArticle(kind, id, my) {
  const slot = $('#slot-ib')
  if (!slot) return
  await whenVisible(slot)
  if (my !== seq) return
  if (slot.dataset.geo) {
    const [lon, lat] = slot.dataset.geo.split(',').map(Number)
    const m = await mountMap(slot)
    if (!m || my !== seq) return
    await m.styleReady
    if (my !== seq) return
    m.setColors('country', null, { countryLabels: true })
    m.highlight(null)
    await m.focusGeo(lon, lat, 5)
    if (my !== seq) return
    m.onPick = async (k) => { await loadMapIndex(); navigate(href('location', S.idx.locs[k][0])) }
    return
  }
  await loadFullIndex()
  if (my !== seq) return
  const idx = S.idx
  let sel = null
  const locs = layerData(kind).byEntry[id] || []
  if (kind === 'country') {
    const cap = idx.facts.country?.[id]?.capital
    if (cap != null && idx.locById[cap] != null) sel = idx.locById[cap]
  } else if (kind === 'holy_site' || kind === 'dynasty') {
    const locId = idx.facts[kind]?.[id]?.location || idx.facts[kind]?.[id]?.home
    if (locId != null && idx.locById[locId] != null) sel = idx.locById[locId]
  }
  if (!locs.length && sel == null) { slot.remove(); return }
  const m = await mountMap(slot)
  if (!m || my !== seq) return
  await m.styleReady
  if (my !== seq) return
  m.setIndex(idx)
  applyLayer(m, kind)
  m.select(sel)
  if (locs.length) m.highlight('i', locs)
  else { m.highlight(null); m.focusLoc(sel, 4.5) }
  m.onPick = (k) => navigate(href('location', S.idx.locs[k][0]))
}

// ---------- 页面：条目索引 ----------
function pageList(kind) {
  const page = $('#page')
  page.className = 'page listpage'
  renderTable(page, { idx: S.idx, lang: S.lang, esc, href, kinds: KINDS, attrName, title: t('nav_list'), navigate, listPath: (k) => pathOf('list', k) }, kind || 'location')
  document.title = `${kindName(kind || 'location')} - ${t('nav_list')} - ${t('title')}`
}

// ---------- 搜索 ----------
let searchRows = null
function buildSearchFromIdx(idx) {
  const rows = []
  const locs = idx.locs
  for (let i = 0; i < locs.length; i++) {
    const l = locs[i], en = l[1] || '', zhn = l[2] || ''
    rows.push(['location', l[0], en, zhn, en.toLowerCase(), zhn.toLowerCase()])
  }
  const chars = idx.chars
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i], en = c[1] || '', zhn = c[2] || ''
    rows.push(['character', c[0], en, zhn, en.toLowerCase(), zhn.toLowerCase()])
  }
  for (const [kind, list] of Object.entries(idx.entries)) {
    for (let i = 0; i < list.length; i++) {
      const e = list[i], en = e[1] || '', zhn = e[2] || ''
      rows.push([kind, e[0], en, zhn, en.toLowerCase(), zhn.toLowerCase()])
    }
  }
  return rows
}
function loadSearch() {
  if (searchRows) return searchRows
  // 若已加载（或正在加载）idx-map，则补拉较小的 idx-rest 直接构建搜索表，避免重复下载 550KB 的 search.json
  if (S.idx || mapIndexReq) {
    searchRows = loadFullIndex().then(buildSearchFromIdx).catch((e) => { searchRows = null; throw e })
  } else {
    searchRows = fetch(`${DATA}/search.json`).then((r) => r.json()).then((rows) =>
      rows.map((r) => [r[0], r[1], r[2], r[3], (r[2] || '').toLowerCase(), (r[3] || '').toLowerCase()]),
    ).catch((e) => { searchRows = null; throw e })
  }
  return searchRows
}
const KIND_RANK = { country: 0, location: 1, character: 2, culture: 3, religion: 3 }
async function runSearch(q) {
  const box = $('#results')
  q = q.trim().toLowerCase()
  if (!q) { box.hidden = true; return }
  const rows = await loadSearch()
  // 维护前 30 条最优匹配，O(N) 扫描避免对 4000 条全量排序
  const top = []
  let worst = Infinity
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    const enL = r[4], zhL = r[5]
    if (!enL.includes(q) && !zhL.includes(q)) continue
    const exact = enL === q || zhL === q ? 0 : 1
    const prefix = enL.startsWith(q) || zhL.startsWith(q) ? 0 : 1
    const score = exact * 4 + prefix * 2 + (KIND_RANK[r[0]] ?? 4) / 10
    if (top.length < 30 || score < worst) {
      let pos = top.length
      while (pos > 0 && top[pos - 1][0] > score) pos--
      if (pos < 30) {
        top.splice(pos, 0, [score, r])
        if (top.length > 30) top.length = 30
        if (top.length === 30) worst = top[29][0]
      }
    }
  }
  box.innerHTML = top.length
    ? top.map(([, r]) => {
      const n = { en: r[2], zh: r[3] }
      return `<a href="${href(r[0], r[1])}"><span>${esc(L(n))}</span><span class="alt">${esc(A(n) !== L(n) ? A(n) : '')}</span><span class="k">${kindName(r[0])}</span></a>`
    }).join('')
    : `<div class="empty">${t('noresult')}</div>`
  box.hidden = false
}

function randomEntry() {
  const k = S.idx
  const pool = [['location', k.locs.length], ['character', k.chars.length], ...Object.entries(k.entries).map(([kk, v]) => [kk, v.length])]
  const total = pool.reduce((a, [, n]) => a + n, 0)
  let r = Math.floor(Math.random() * total)
  for (const [kind, n] of pool) {
    if (r < n) {
      const id = kind === 'location' ? k.locs[r][0] : kind === 'character' ? k.chars[r][0] : k.entries[kind][r][0]
      navigate(href(kind, id))
      return
    }
    r -= n
  }
}

// ---------- 路由 ----------
let seq = 0
async function route() {
  const my = ++seq
  const [, , kind, id] = location.pathname.split('/').map((x) => { try { return decodeURIComponent(x) } catch { return x } })
  $('#results').hidden = true
  syncLangLink()
  for (const a of document.querySelectorAll('#nav a[data-nav]')) a.classList.toggle('on', a.dataset.nav === (kind || 'home') || (a.dataset.nav === 'list' && kind === 'list'))
  if (kind !== 'map' && !$('#page article[data-ssr]')) document.title = t('title')
  try {
    if (!kind || kind === 'map') {
      await pageMap(id, my)
    } else {
      loadFonts()
      if (kind === 'random') {
        await loadFullIndex()
        if (my !== seq) return
        randomEntry()
        return
      }
      parkMap()
      // 更新日志只由服务器端渲染；从前端历史记录回到这里时整页重载
      if (kind === 'changelog') {
        if (!$('#page [data-changelog]')) location.reload()
        return
      }
      if (kind === 'list' || kind === 'browse' || kind === 'table') {
        if (!id || id === 'location') await loadMapIndex()
        else await loadFullIndex()
        if (my !== seq) return
        pageList(id)
      } else if (KINDS[kind]) {
        const ssr = $('#page article[data-ssr]')
        if (ssr && ssr.dataset.ssr === `${kind}:${id}`) {
          await hydrateSsrArticle(kind, id, my)
        } else {
          await loadIndex()
          if (my !== seq) return
          await pageArticle(kind, id, my)
        }
      } else {
        $('#page').innerHTML = `<article class="article"><h1>${t('noresult')}</h1></article>`
      }
    }
    if (my === seq && kind !== 'map') scrollTo(0, 0)
  } catch (error) {
    console.error(error)
  }
}

function chrome() {
  document.documentElement.lang = zh() ? 'zh-Hans' : 'en'
  $('#brand').textContent = t('title')
  $('#brand').href = `/${S.lang}/`
  $('#q').placeholder = t('search')
  $('#q').setAttribute('aria-label', t('search'))
  $('#lang').textContent = t('other')
  syncLangLink()
  $('#nav').innerHTML = `<a href="${pathOf('list', 'location')}" data-nav="list">${t('nav_list')}</a><a href="/${S.lang}/random" data-nav="random" id="rand">${t('nav_random')}</a><a href="/${S.lang}/changelog" data-nav="changelog">${t('nav_changelog')}</a>`
}
function syncLangLink() {
  const o = zh() ? 'en' : 'zh'
  $('#lang').href = location.pathname.replace(/^\/(zh|en)/, `/${o}`)
}

function main() {
  chrome()
  $('#lang').addEventListener('click', () => {
    // 记住手动选择；根地址的语言协商优先读这个 Cookie
    document.cookie = `lang=${zh() ? 'en' : 'zh'}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`
    syncLangLink()
  })
  // 站内链接交给前端路由
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const a = e.target.closest('a[href]')
    if (!a || a.target || a.id === 'lang') return
    const u = new URL(a.href, location.href)
    if (u.origin !== location.origin || !u.pathname.startsWith(`/${S.lang}/`)) return
    if (u.pathname.startsWith(`/${S.lang}/changelog`)) return
    if (!S.idx && $('#slot-map')?.previewMap && u.pathname !== `/${S.lang}/random`) return
    e.preventDefault()
    navigate(u.pathname)
  })
  window.addEventListener('popstate', route)
  window.addEventListener('map-preview-select', route)
  // 旧版 #/kind/id 链接转成新地址
  if (location.hash.startsWith('#/')) history.replaceState(null, '', `/${S.lang}${location.hash.slice(1)}`)
  let timer
  $('#q').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => runSearch(e.target.value), 60) })
  $('#q').addEventListener('focus', (e) => { loadSearch(); if (e.target.value) runSearch(e.target.value) })
  $('#q').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const a = $('#results a'); if (a) { navigate(a.getAttribute('href')); e.target.blur() } }
    if (e.key === 'Escape') { $('#results').hidden = true; e.target.blur() }
  })
  document.addEventListener('click', (e) => { if (!e.target.closest('.search')) $('#results').hidden = true })
  route()
}

main()
