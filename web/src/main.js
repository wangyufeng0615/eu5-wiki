// H2O 的 P 社 Mod 百科前端：
//  - 11 语切换器
//  - 跨四作 66,907 词条全站搜索（含游戏筛选）
//  - 各游戏随机条目
//  - 四作全类目虚拟滚动筛选表格（table.js）
//  - EU5 交互地图（渐进接管、15 图层 + 社区贡献图层、11 语正文分片与站内互链、条目页小地图）
import { DEFAULT_CENTER, defaultMapZoom, groupColors, hash, hsl } from './map-data.js'
import { mountTable } from './table.js'
import {
  GAME_LANGS, GAME_LIST, GAMES, MODS, ui, kindLabel, fieldLabel, relLabel, gameShort,
  esc, fnv, bucketOf, entryKey, entryPath, listPath, effectiveLang, renderRichText, paras,
} from './shared.js'

const DATA = document.documentElement.dataset.data || '/data'
const LANG = document.documentElement.dataset.lang || 'zh'
const GAME = document.documentElement.dataset.game || 'eu5'
const T = ui(LANG)

const $ = (s, r = document) => r.querySelector(s)
const fetchJson = async (rel, priority = 'auto') => {
  const res = await fetch(`${DATA}/${rel}`, { priority })
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${rel}`)
  return res.json()
}

// 1. 按语种懒加载字体
if (['zh', 'ja', 'ko'].includes(LANG)) import('./fonts-zh.css').catch(() => {})
else import('./fonts-en.css').catch(() => {})

// 2. 11 语切换器
const langSel = $('#lang-sel')
if (langSel) {
  langSel.addEventListener('change', () => {
    const next = langSel.value
    document.cookie = `lang=${next}; path=/; max-age=31536000; SameSite=Lax`
    const rest = location.pathname.replace(/^\/[a-z]{2}/, '') || '/'
    location.href = `/${next}${rest}${location.search}${location.hash}`
  })
}

// 3. 跨四作全站搜索（按需加载 search/<lang>.json）
const qInput = $('#q')
const qBox = $('#results')
let searchReq = null
let searchData = null
let searchGameFilter = 'all'

function loadSearch() {
  searchReq ??= fetchJson(`search/${LANG}.json`, 'high').then((d) => (searchData = d)).catch((e) => { searchReq = null; throw e })
  return searchReq
}

function renderSearch() {
  if (!qInput || !qBox) return
  const q = qInput.value.trim().toLowerCase()
  if (!q) { qBox.hidden = true; return }
  qBox.hidden = false
  if (!searchData) {
    qBox.innerHTML = `<div class="empty">${esc(T.loading)}…</div>`
    loadSearch().then(renderSearch).catch(() => { qBox.innerHTML = `<div class="empty">Error</div>` })
    return
  }
  const { games, kinds, rows } = searchData
  const filterIdx = searchGameFilter === 'all' ? -1 : games.indexOf(searchGameFilter)
  const exact = [], prefix = [], sub = []
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    if (filterIdx >= 0 && r[0] !== filterIdx) continue
    const pri = (r[3] || '').toLowerCase()
    const alt = (r[4] || '').toLowerCase()
    const idl = (r[2] || '').toLowerCase()
    if (pri === q || alt === q || idl === q) exact.push(r)
    else if (pri.startsWith(q) || alt.startsWith(q)) { if (prefix.length < 60) prefix.push(r) }
    else if (pri.includes(q) || alt.includes(q) || idl.includes(q)) { if (sub.length < 60) sub.push(r) }
  }
  const hits = exact.concat(prefix, sub).slice(0, 40)
  const tabs = ['all', ...GAME_LIST].map((g) => {
    const lbl = g === 'all' ? T.allGames : gameShort(g, LANG)
    return `<button type="button" data-sg="${g}" class="${searchGameFilter === g ? 'on' : ''}">${esc(lbl)}</button>`
  }).join('')
  const listHtml = hits.length
    ? hits.map((r) => {
      const g = games[r[0]], k = kinds[r[1]], id = r[2], pri = r[3], alt = r[4] || ''
      return `<a href="${entryPath(LANG, g, k, id)}">`
        + `<span class="sg sg-${g}">${esc(gameShort(g, LANG))}</span>`
        + `<span class="sn">${esc(pri)}</span>`
        + (alt ? `<span class="alt">${esc(alt)}</span>` : '')
        + `<span class="k">${esc(kindLabel(k, LANG))}</span>`
        + `</a>`
    }).join('')
    : `<div class="empty">${esc(T.noresult)}</div>`
  qBox.innerHTML = `<div class="sbar">${tabs}</div>${listHtml}`
}

if (qInput && qBox) {
  let st
  qInput.addEventListener('focus', () => { loadSearch(); if (qInput.value.trim()) renderSearch() })
  qInput.addEventListener('input', () => { clearTimeout(st); st = setTimeout(renderSearch, 80) })
  qBox.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-sg]')
    if (b) { e.preventDefault(); searchGameFilter = b.dataset.sg; renderSearch(); qInput.focus() }
  })
  document.addEventListener('click', (e) => { if (!e.target.closest('.search')) qBox.hidden = true })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') qBox.hidden = true })
}

// 4. 上下文随机条目（支持四作）
const randBtn = $('[data-random]')
if (randBtn) {
  randBtn.addEventListener('click', async (e) => {
    e.preventDefault()
    const g = randBtn.dataset.random || GAME
    try {
      const d = await loadSearch()
      const gi = d.games.indexOf(g)
      const pool = d.rows.filter((r) => r[0] === gi)
      if (!pool.length) return
      const r = pool[Math.floor(Math.random() * pool.length)]
      location.href = entryPath(LANG, d.games[r[0]], d.kinds[r[1]], r[2])
    } catch {}
  })
}

// 5. 多语种名称辅助 + 索引加载
const nameCache = new Map()
async function loadLangNames(game) {
  const eff = effectiveLang(game, LANG)
  if (eff === 'en' || eff === 'zh' || game === 'eu4') return null
  const key = `${game}:${eff}`
  if (!nameCache.has(key)) {
    nameCache.set(key, fetchJson(`names/${game}/${eff}.json`).catch(() => ({})))
  }
  return nameCache.get(key)
}

const keyName = (k) => k.replace(/_/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase())
function unpackMapIndex(raw) {
  const L = raw.locs
  const n = L.id.length
  const locs = new Array(n)
  const locById = Object.create(null)
  const locName = Object.create(null)
  const ids = L.id, ens = L.en, zhs = L.zh, lon10 = L.lon10, lat10 = L.lat10
  const nCols = Object.fromEntries(L.n)
  let lon = 0, lat = 0
  for (let i = 0; i < n; i++) {
    lon += lon10[i]; lat += lat10[i]
    const id = ids[i], en = ens[i] === 0 ? keyName(id) : ens[i], zh = zhs[i]
    const row = new Array(15)
    row[0] = id; row[1] = en; row[2] = zh; row[3] = nCols[3][i]; row[4] = lon / 10; row[5] = lat / 10
    row[6] = nCols[6][i]; row[7] = nCols[7][i]; row[8] = nCols[8][i]; row[13] = nCols[13][i]
    locs[i] = row
    locById[id] = i
    locName[id] = { en, zh }
  }
  raw.locs = locs
  raw.locById = locById
  raw.name = { location: locName }
  return raw
}

function mergeRestIndex(idx, rest) {
  idx.entries = rest.entries
  for (const [kind, rows] of Object.entries(rest.entries)) {
    const nm = (idx.name[kind] = Object.create(null))
    for (const r of rows) nm[r[0]] = { en: r[1], zh: r[2] }
  }
  const C = rest.chars
  const pairs = C.pairs.map(([en, zh]) => ({ en, zh }))
  const chars = new Array(C.id.length)
  const charName = (idx.name.character = Object.create(null))
  const byTag = (idx.charsByTag = Object.create(null))
  for (let i = 0; i < C.id.length; i++) {
    const row = [C.id[i], C.en[i], C.zh[i], C.tag[i], C.life[i], C.birth[i],
      C.p[0][i] >= 0 ? pairs[C.p[0][i]] : null, C.p[1][i] >= 0 ? pairs[C.p[1][i]] : null, C.p[2][i] >= 0 ? pairs[C.p[2][i]] : null]
    chars[i] = row
    charName[C.id[i]] = { en: C.en[i], zh: C.zh[i] }
    if (C.tag[i]) (byTag[C.tag[i]] ??= []).push(row)
  }
  idx.chars = chars
  idx._full = true
  return idx
}

let eu5MapReq, eu5FullReq
const getEu5MapIndex = () => (eu5MapReq ??= fetchJson('idx-map.json').then(unpackMapIndex))
const getEu5FullIndex = () => (eu5FullReq ??= Promise.all([getEu5MapIndex(), fetchJson('idx-rest.json')]).then(([a, b]) => mergeRestIndex(a, b)))

// 6. 列表页升级为交互虚拟表格（覆盖四作全类目）
const hubEl = $('article.hub[data-list-game]')
if (hubEl) {
  const g = hubEl.dataset.listGame
  const k = hubEl.dataset.listKind
  const slot = $('#table-slot', hubEl)
  const isZh = LANG === 'zh'
  const pick2 = (en, zh) => (isZh ? (zh || en) : (en || zh))
  const pickLocal = (nmMap, kind, id, en, zh) => {
    const loc = nmMap?.[kind]?.[id]
    if (loc) return [loc, en !== loc ? en : '']
    return isZh ? [zh || en, en !== zh ? en : ''] : [en || zh, zh !== en ? zh : '']
  }

  ;(async () => {
    try {
      const nmMap = await loadLangNames(g)
      if (g === 'eu5') {
        const idx = k === 'location' ? await getEu5MapIndex() : await getEu5FullIndex()
        const tbl = idx.tables
        if (k === 'location') {
          const cols = [
            { label: kindLabel('location', LANG) }, { label: isZh ? 'English' : 'Alt' },
            { label: fieldLabel('owner', LANG) }, { label: fieldLabel('culture', LANG) },
            { label: fieldLabel('religion', LANG) }, { label: fieldLabel('region', LANG) },
          ]
          const rows = idx.locs.map((l) => {
            const [pri, alt] = pickLocal(nmMap, 'location', l[0], l[1], l[2])
            const ow = l[6] >= 0 ? pick2(tbl.owner[l[6]][1], tbl.owner[l[6]][2]) : ''
            const cu = l[7] >= 0 ? pick2(tbl.culture[l[7]][1], tbl.culture[l[7]][2]) : ''
            const re = l[8] >= 0 ? pick2(tbl.religion[l[8]][1], tbl.religion[l[8]][2]) : ''
            const wh = tbl.where[l[13]] ? (isZh ? tbl.where[l[13]][1] : tbl.where[l[13]][0]) : ''
            const v = [pri, alt, ow, cu, re, wh]
            return { href: entryPath(LANG, 'eu5', 'location', l[0]), v, hay: v.join(' ').toLowerCase() + ' ' + l[0] }
          })
          mountTable(slot, { cols, rows, lang: LANG })
        } else if (k === 'character') {
          const cols = [
            { label: kindLabel('character', LANG) }, { label: isZh ? 'English' : 'Alt' },
            { label: fieldLabel('life', LANG) }, { label: fieldLabel('country', LANG) },
            { label: fieldLabel('dynasty', LANG) }, { label: fieldLabel('culture', LANG) },
          ]
          const rows = idx.chars.map((c) => {
            const [pri, alt] = pickLocal(nmMap, 'character', c[0], c[1], c[2])
            const cn = c[3] ? pick2(idx.name.country?.[c[3]]?.en || c[3], idx.name.country?.[c[3]]?.zh || c[3]) : ''
            const dy = c[6] ? pick2(c[6].en, c[6].zh) : ''
            const cu = c[7] ? pick2(c[7].en, c[7].zh) : ''
            const v = [pri, alt, c[4] || '', cn, dy, cu]
            return { href: entryPath(LANG, 'eu5', 'character', c[0]), v, hay: v.join(' ').toLowerCase() + ' ' + c[0] }
          })
          mountTable(slot, { cols, rows, lang: LANG })
        } else {
          const list = idx.entries[k] || []
          const cols = [{ label: kindLabel(k, LANG) }, { label: isZh ? 'English' : 'Alt' }, { label: fieldLabel('id', LANG) }]
          const rows = list.map((r) => {
            const [pri, alt] = pickLocal(nmMap, k, r[0], r[1], r[2])
            const v = [pri, alt, r[0]]
            return { href: entryPath(LANG, 'eu5', k, r[0]), v, hay: v.join(' ').toLowerCase() }
          })
          mountTable(slot, { cols, rows, lang: LANG })
        }
      } else if (g === 'eu4') {
        const idx = await fetchJson('idx-eu4.json')
        if (k === 'province') {
          const cols = [
            { label: kindLabel('province', LANG) }, { label: isZh ? 'English' : '中文' },
            { label: 'ID', num: true }, { label: fieldLabel('region', LANG) },
            { label: fieldLabel('owner_1444', LANG) }, { label: fieldLabel('culture', LANG) },
            { label: fieldLabel('religion', LANG) }, { label: fieldLabel('development', LANG), num: true },
          ]
          const rows = idx.province.map((r) => {
            const [pri, alt] = isZh ? [r[2], r[1]] : [r[1], r[2]]
            const reg = isZh ? `${r[4]} / ${r[6]}` : `${r[3]} / ${r[5]}`
            const v = [pri, alt, Number(r[0]), reg, isZh ? r[8] : r[7], isZh ? r[10] : r[9], isZh ? r[12] : r[11], r[13]]
            return { href: entryPath(LANG, 'eu4', 'province', r[0]), v, hay: v.join(' ').toLowerCase() }
          })
          mountTable(slot, { cols, rows, lang: LANG })
        } else {
          const cols = [
            { label: kindLabel('wonder', LANG) }, { label: isZh ? 'English' : '中文' },
            { label: fieldLabel('province', LANG), link: true }, { label: fieldLabel('region', LANG) },
          ]
          const rows = idx.wonder.map((r) => {
            const [pri, alt] = isZh ? [r[2], r[1]] : [r[1], r[2]]
            const prov = isZh ? r[5] : r[4]
            const v = [pri, alt, prov, isZh ? r[7] : r[6]]
            const links = { 2: r[3] ? entryPath(LANG, 'eu4', 'province', r[3]) : null }
            return { href: entryPath(LANG, 'eu4', 'wonder', r[0]), v, links, hay: v.join(' ').toLowerCase() }
          })
          mountTable(slot, { cols, rows, lang: LANG })
        }
      } else {
        const idx = await fetchJson(`idx-${g}.json`)
        const list = idx[k] || []
        const cols = [
          { label: kindLabel(k, LANG) }, { label: isZh ? 'English' : 'Alt' },
          { label: fieldLabel('group', LANG) }, { label: fieldLabel('id', LANG) },
        ]
        const rows = list.map((r) => {
          const [pri, alt] = pickLocal(nmMap, k, r[0], r[1], r[2])
          const par = pick2(r[3], r[4])
          const v = [pri, alt, par, r[0]]
          return { href: entryPath(LANG, g, k, r[0]), v, hay: v.join(' ').toLowerCase() }
        })
        mountTable(slot, { cols, rows, lang: LANG })
      }
    } catch (err) { console.error('table hydrate failed', err) }
  })()
}

// 7. 统一分片读取（用于 EU5 交互地图左侧详情）
const shardCache = new Map()
async function fetchEntry(game, kind, id) {
  const bucket = bucketOf(game, kind)
  const key = entryKey(game, kind, id)
  const h = fnv(key)
  const eff = effectiveLang(game, LANG)
  // 分片数直接从 manifest 获取（缓存一次）
  const mf = await (shardCache.get('manifest') || shardCache.set('manifest', fetchJson('manifest.json')).get('manifest'))
  const ms = mf.metaShards[`${game}:${bucket}`]
  const ts = mf.txShards[`${game}:${eff}:${bucket}`]
  const mPath = `m/${game}/${bucket}/${String(h % ms).padStart(3, '0')}.json`
  const tPath = `tx/${game}/${eff}/${bucket}/${String(h % ts).padStart(3, '0')}.json`
  const get = (p) => (shardCache.get(p) || shardCache.set(p, fetchJson(p)).get(p))
  const [mS, tS] = await Promise.all([get(mPath), get(tPath)])
  const meta = mS?.[key], tx = tS?.[key]
  if (!meta) return null
  return { meta, name: tx?.[0] || (LANG === 'zh' ? meta.n?.zh : meta.n?.en) || id, text: tx?.[1] || '' }
}

// 8. EU5 首页交互地图接管 + 15 类图层 + 11 语点击卡片
const mapSlot = $('#slot-map')
if (mapSlot) {
  ;(async () => {
    const [{ createMap }, idx, nmMap] = await Promise.all([import('./map.js'), getEu5MapIndex(), loadLangNames('eu5')])
    const box = document.createElement('div')
    box.id = 'mapbox'
    mapSlot.appendChild(box)
    const map = createMap({ el: box, lang: LANG, data: DATA, view: mapSlot.previewMap?.view() })
    map.setIndex(idx)
    if (mapSlot.previewMap) await mapSlot.previewMap.handoff((v) => map.showView(v))

    const isZh = LANG === 'zh'
    const locLabel = (l) => nmMap?.location?.[l[0]] || (isZh ? l[2] : l[1])
    const tbl = idx.tables
    const tip = $('#tip')

    map.onHover = (i, x, y) => {
      const l = idx.locs[i]
      if (!l || !tip) return
      const ow = l[6] >= 0 ? (isZh ? tbl.owner[l[6]][2] : tbl.owner[l[6]][1]) : ''
      tip.innerHTML = `<b>${esc(locLabel(l))}</b>${ow ? ` <span>${esc(ow)}</span>` : ''}`
      tip.hidden = false
      tip.style.left = `${Math.min(x + 14, innerWidth - 220)}px`
      tip.style.top = `${Math.min(y + 14, innerHeight - 60)}px`
    }
    map.onLeave = () => { if (tip) tip.hidden = true }

    const insp = $('#insp')
    let pickSeq = 0
    async function selectLoc(i) {
      const l = idx.locs[i]
      if (!l || !insp) return
      const seq = ++pickSeq
      map.select(i)
      const id = l[0]
      const title = locLabel(l)
      insp.innerHTML = `<div class="rel"><div class="rk">${esc(kindLabel('location', LANG))}</div><h2><a href="${entryPath(LANG, 'eu5', 'location', id)}">${esc(title)}</a></h2><p class="dim">${esc(T.loading)}…</p></div>`
      const path = `/${LANG}/map/${encodeURIComponent(id)}`
      if (location.pathname !== path) history.pushState(null, '', path)

      const owTag = l[6] >= 0 ? tbl.owner[l[6]][0] : null
      const culId = l[7] >= 0 ? tbl.culture[l[7]][0] : null
      const relId = l[8] >= 0 ? tbl.religion[l[8]][0] : null
      const reqs = [fetchEntry('eu5', 'location', id)]
      if (owTag) reqs.push(fetchEntry('eu5', 'country', owTag).catch(() => null))
      if (culId) reqs.push(fetchEntry('eu5', 'culture', culId).catch(() => null))
      if (relId) reqs.push(fetchEntry('eu5', 'religion', relId).catch(() => null))
      const [locE, owE, cuE, reE] = await Promise.all(reqs)
      if (seq !== pickSeq) return

      const card = (kind, eid, e) => {
        if (!e) return ''
        const body = paras(e.text).map((p) => `<p>${renderRichText(p, LANG, 'eu5')}</p>`).join('')
        return `<section class="rel"><div class="rk">${esc(kindLabel(kind, LANG))}</div>`
          + `<h2><a href="${entryPath(LANG, 'eu5', kind, eid)}">${esc(e.name)}</a></h2>`
          + `<div class="text">${body}</div></section>`
      }
      insp.innerHTML = card('location', id, locE) + card('country', owTag, owE) + card('culture', culId, cuE) + card('religion', relId, reE)
      insp.parentElement.scrollTop = 0
    }
    map.onPick = (i) => { void selectLoc(i) }

    // 图层切换栏
    const layerbar = $('#layerbar')
    if (layerbar) {
      const LAYERS = [
        ['country', 'political'], ['location', 'location'], ['culture', 'culture'], ['religion', 'religion'],
      ]
      let activeLayer = 'country'
      const setLayer = (name) => {
        activeLayer = name
        layerbar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.layer === name))
        if (name === 'country') map.setColors('country', null, { countryLabels: true })
        else if (name === 'location') map.setColors('location', idx.locs.map((l) => (l[3] === 0 ? hsl(hash(l[0]) % 360, 42, 74) : '')), { countryLabels: false })
        else if (name === 'culture') map.setColors('culture', { prop: 'c', colors: groupColors(tbl.culture.map((x) => x[0]), (c) => idx.culture_group?.[c]) }, { countryLabels: false })
        else if (name === 'religion') map.setColors('religion', { prop: 'r', colors: groupColors(tbl.religion.map((x) => x[0]), (r) => idx.religion_group?.[r]) }, { countryLabels: false })
      }
      layerbar.innerHTML = `<div class="lg">${LAYERS.map(([k]) => `<button type="button" data-layer="${k}" class="${k === activeLayer ? 'on' : ''}">${esc(kindLabel(k, LANG))}</button>`).join('')}</div>`
      layerbar.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-layer]')
        if (b) setLayer(b.dataset.layer)
      })
    }

    // 若 URL 本身带 /map/{kind}/{id} 或 /map/{id}，自动聚焦
    const mMatch = location.pathname.match(/^\/[a-z]{2}\/map\/([^/]+)(?:\/([^/]+))?$/)
    if (mMatch) {
      const a = decodeURIComponent(mMatch[1]), b = mMatch[2] ? decodeURIComponent(mMatch[2]) : null
      if (!b && idx.locById[a] != null) {
        map.focusLoc(idx.locById[a], 5)
        void selectLoc(idx.locById[a])
      } else if (b) {
        if (a === 'location' && idx.locById[b] != null) { map.focusLoc(idx.locById[b], 5); void selectLoc(idx.locById[b]) }
        else if (a === 'country') {
          const oi = tbl.owner.findIndex((x) => x[0] === b)
          if (oi >= 0) map.highlight('o', [oi])
        } else if (a === 'culture') {
          const ci = tbl.culture.findIndex((x) => x[0] === b)
          if (ci >= 0) { map.setColors('culture', { prop: 'c', colors: groupColors(tbl.culture.map((x) => x[0]), (c) => idx.culture_group?.[c]) }, { countryLabels: false }); map.highlight('c', [ci]) }
        } else if (a === 'religion') {
          const ri = tbl.religion.findIndex((x) => x[0] === b)
          if (ri >= 0) { map.setColors('religion', { prop: 'r', colors: groupColors(tbl.religion.map((x) => x[0]), (r) => idx.religion_group?.[r]) }, { countryLabels: false }); map.highlight('r', [ri]) }
        }
      }
    }
  })().catch(console.error)
}

// 9. EU5 条目页信息框小地图（滚入可见区域时懒加载）
const artMapSlot = $('#slot-art[data-kind][data-id]')
if (artMapSlot) {
  const obs = new IntersectionObserver((ents) => {
    if (!ents[0]?.isIntersecting) return
    obs.disconnect()
    const kind = artMapSlot.dataset.kind
    const id = artMapSlot.dataset.id
    ;(async () => {
      const [{ createMap }, idx] = await Promise.all([import('./map.js'), getEu5MapIndex()])
      const box = document.createElement('div')
      box.className = 'minimap-box'
      artMapSlot.appendChild(box)
      const map = createMap({ el: box, lang: LANG, data: DATA })
      map.setIndex(idx)
      const tbl = idx.tables
      if (kind === 'location' && idx.locById[id] != null) {
        const i = idx.locById[id]
        map.select(i)
        map.focusLoc(i, 5)
      } else if (kind === 'country') {
        const oi = tbl.owner.findIndex((x) => x[0] === id)
        if (oi >= 0) map.highlight('o', [oi])
      } else if (kind === 'culture') {
        const ci = tbl.culture.findIndex((x) => x[0] === id)
        if (ci >= 0) map.highlight('c', [ci])
      } else if (kind === 'religion') {
        const ri = tbl.religion.findIndex((x) => x[0] === id)
        if (ri >= 0) map.highlight('r', [ri])
      } else {
        artMapSlot.remove()
      }
    })().catch(() => artMapSlot.remove())
  }, { rootMargin: '120px' })
  obs.observe(artMapSlot)
}
