// H2O 的 P 社 Mod 百科前端（极致低延迟版）：
//  1. 顶部实时进度条 (#nprog) + 骨架屏 + 内联微调器，任何点击/加载 0ms 即时反馈
//  2. 客户端软导航 (?frag=1) + 64 页内存 LRU 缓存 + 65ms 悬停预取（站内点击近 0ms 秒开）
//  3. 去中文字体 514 KB 税（CJK 用原生高清宋体/黑体；拉丁语空闲后再异步加载轻量衬线）
//  4. 单类目轻量表分片（tbl/<game>/<kind>.json）替代 966 KB 全量索引
//  5. 预编译小写检索数组（66,907 条跨四作检索 < 3ms/键，零卡顿）
//  6. EU5 交互地图实例停靠复用（切去 EU4/CK3/V3 再切回 EU5 0ms 还原、零重下）
import { groupColors, hash, hsl } from './map-data.js'
import { mountTable } from './table.js'
import {
  GAME_LIST, GAMES, ui, kindLabel, fieldLabel, gameShort,
  esc, fnv, bucketOf, entryKey, entryPath, listPath, effectiveLang, renderRichText, paras,
} from './shared.js'

const DATA = document.documentElement.dataset.data || '/data'
const LANG = document.documentElement.dataset.lang || 'zh'
const T = ui(LANG)
const $ = (s, r = document) => r.querySelector(s)

const fetchJson = async (rel, priority = 'auto') => {
  const res = await fetch(`${DATA}/${rel}`, { priority })
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${rel}`)
  return res.json()
}

// ---------- 1. 仅拉丁/西里尔语种在页面完全空闲后懒加载轻量衬线字体，CJK 0 字节字体税 ----------
if (!['zh', 'ja', 'ko'].includes(LANG)) {
  const loadLatinFonts = () => { void import('./fonts-en.css').catch(() => {}) }
  if ('requestIdleCallback' in window) requestIdleCallback(loadLatinFonts, { timeout: 2500 })
  else setTimeout(loadLatinFonts, 1200)
}

// ---------- 2. 顶部加载进度条 (#nprog) ----------
const nprog = document.createElement('div')
nprog.id = 'nprog'
document.body.appendChild(nprog)
let progTimer = null
let progActive = 0

function progStart() {
  progActive++
  clearTimeout(progTimer)
  nprog.classList.remove('done')
  nprog.style.opacity = '1'
  nprog.style.transform = 'scaleX(0.18)'
  requestAnimationFrame(() => {
    if (progActive > 0) nprog.style.transform = 'scaleX(0.76)'
  })
}

function progDone() {
  progActive = Math.max(0, progActive - 1)
  if (progActive > 0) return
  nprog.style.transform = 'scaleX(1)'
  nprog.classList.add('done')
  clearTimeout(progTimer)
  progTimer = setTimeout(() => {
    if (progActive === 0) {
      nprog.style.opacity = '0'
      nprog.style.transform = 'scaleX(0)'
    }
  }, 240)
}

// ---------- 3. 11 语切换器（带顶部进度条反馈） ----------
const langSel = $('#lang-sel')
if (langSel) {
  langSel.addEventListener('change', () => {
    progStart()
    const next = langSel.value
    document.cookie = `lang=${next}; path=/; max-age=31536000; SameSite=Lax`
    const rest = location.pathname.replace(/^\/[a-z]{2}/, '') || '/'
    location.href = `/${next}${rest}${location.search}${location.hash}`
  })
}

// ---------- 4. 预索引跨四作全站搜索（0 卡顿） ----------
const qInput = $('#q')
const qBox = $('#results')
let searchReq = null
let searchIdx = null
let searchGameFilter = 'all'

function loadSearch() {
  searchReq ??= fetchJson(`search/${LANG}.json`, 'high').then((d) => {
    const n = d.rows.length
    const lcPri = new Array(n)
    const lcAlt = new Array(n)
    const lcId = new Array(n)
    for (let i = 0; i < n; i++) {
      const r = d.rows[i]
      lcPri[i] = (r[3] || '').toLowerCase()
      lcAlt[i] = (r[4] || '').toLowerCase()
      lcId[i] = (r[2] || '').toLowerCase()
    }
    searchIdx = { ...d, lcPri, lcAlt, lcId }
    return searchIdx
  }).catch((e) => { searchReq = null; throw e })
  return searchReq
}

function renderSearch() {
  if (!qInput || !qBox) return
  const q = qInput.value.trim().toLowerCase()
  if (!q) { qBox.hidden = true; return }
  qBox.hidden = false
  if (!searchIdx) {
    qBox.innerHTML = `<div class="empty"><span class="spin-inline"></span>${esc(T.loading)}…</div>`
    loadSearch().then(renderSearch).catch(() => { qBox.innerHTML = `<div class="empty">Error</div>` })
    return
  }
  const { games, kinds, rows, lcPri, lcAlt, lcId } = searchIdx
  const filterIdx = searchGameFilter === 'all' ? -1 : games.indexOf(searchGameFilter)
  const exact = [], prefix = [], sub = []
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    if (filterIdx >= 0 && r[0] !== filterIdx) continue
    const pri = lcPri[i], alt = lcAlt[i], idl = lcId[i]
    if (pri === q || alt === q || idl === q) exact.push(r)
    else if (pri.startsWith(q) || alt.startsWith(q)) { if (prefix.length < 50) prefix.push(r) }
    else if (pri.includes(q) || alt.includes(q) || idl.includes(q)) { if (sub.length < 50) sub.push(r) }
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
  qInput.addEventListener('input', () => { clearTimeout(st); st = setTimeout(renderSearch, 50) })
  qBox.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-sg]')
    if (b) { e.preventDefault(); searchGameFilter = b.dataset.sg; renderSearch(); qInput.focus(); return }
    const a = e.target.closest('a[href]')
    if (a) qBox.hidden = true
  })
  document.addEventListener('click', (e) => { if (!e.target.closest('.search')) qBox.hidden = true })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') qBox.hidden = true })
}

// ---------- 5. 随机条目（支持四作，软导航秒开） ----------
document.addEventListener('click', async (e) => {
  const randBtn = e.target.closest('[data-random]')
  if (!randBtn) return
  e.preventDefault()
  progStart()
  const g = randBtn.dataset.random || document.documentElement.dataset.game || 'eu5'
  try {
    const d = await loadSearch()
    const gi = d.games.indexOf(g)
    const pool = d.rows.filter((r) => r[0] === gi)
    if (!pool.length) return
    const r = pool[Math.floor(Math.random() * pool.length)]
    await softNav(entryPath(LANG, d.games[r[0]], d.kinds[r[1]], r[2]))
  } finally { progDone() }
})

// ---------- 6. 多语种译名缓存 + 单类目轻量表加载 ----------
const nameCache = new Map()
async function loadLangNames(game) {
  const eff = effectiveLang(game, LANG)
  if (eff === 'en' || eff === 'zh' || game === 'eu4') return null
  const key = `${game}:${eff}`
  if (!nameCache.has(key)) nameCache.set(key, fetchJson(`names/${game}/${eff}.json`).catch(() => ({})))
  return nameCache.get(key)
}

const tblCache = new Map()
const loadTableShard = (game, kind) => {
  const k = `${game}:${kind}`
  if (!tblCache.has(k)) tblCache.set(k, fetchJson(`tbl/${game}/${kind}.json`, 'high'))
  return tblCache.get(k)
}

function skeletonHtml() {
  return `<div class="skel-wrap" aria-busy="true"><div class="skel-bar"></div>${'<div class="skel-row"></div>'.repeat(8)}</div>`
}

async function initTable(root = document) {
  const hubEl = $('article.hub[data-list-game]', root)
  if (!hubEl) return
  const g = hubEl.dataset.listGame
  const k = hubEl.dataset.listKind
  const slot = $('#table-slot', hubEl)
  if (!slot) return
  // 若仍是原始静态列表或空，先显示骨架屏提供清晰加载反馈
  if (!slot.querySelector('.twrap') && !slot.querySelector('.skel-wrap')) {
    slot.innerHTML = skeletonHtml()
  }
  const isZh = LANG === 'zh'
  const pick2 = (en, zh) => (isZh ? (zh || en) : (en || zh))
  const pickLocal = (nmMap, kind, id, en, zh) => {
    const loc = nmMap?.[kind]?.[id]
    if (loc) return [loc, en !== loc ? en : '']
    return isZh ? [zh || en, en !== zh ? en : ''] : [en || zh, zh !== en ? zh : '']
  }

  progStart()
  try {
    const [raw, nmMap] = await Promise.all([loadTableShard(g, k), loadLangNames(g)])
    if (!slot.isConnected) return
    let cols, rows
    if (g === 'eu5' && k === 'location') {
      cols = [
        { label: kindLabel('location', LANG) }, { label: isZh ? 'English' : 'Alt' },
        { label: fieldLabel('owner', LANG) }, { label: fieldLabel('culture', LANG) },
        { label: fieldLabel('religion', LANG) }, { label: fieldLabel('region', LANG) },
      ]
      rows = raw.rows.map((l) => {
        const [pri, alt] = pickLocal(nmMap, 'location', l[0], l[1], l[2])
        const ow = l[3] >= 0 ? pick2(raw.owner[l[3]][0], raw.owner[l[3]][1]) : ''
        const cu = l[4] >= 0 ? pick2(raw.culture[l[4]][0], raw.culture[l[4]][1]) : ''
        const re = l[5] >= 0 ? pick2(raw.religion[l[5]][0], raw.religion[l[5]][1]) : ''
        const wh = raw.where[l[6]] ? (isZh ? raw.where[l[6]][1] : raw.where[l[6]][0]) : ''
        const v = [pri, alt, ow, cu, re, wh]
        return { href: entryPath(LANG, 'eu5', 'location', l[0]), v, hay: v.join(' ').toLowerCase() + ' ' + l[0] }
      })
    } else if (g === 'eu5' && k === 'character') {
      cols = [
        { label: kindLabel('character', LANG) }, { label: isZh ? 'English' : 'Alt' },
        { label: fieldLabel('life', LANG) }, { label: fieldLabel('country', LANG) },
        { label: fieldLabel('dynasty', LANG) }, { label: fieldLabel('culture', LANG) },
      ]
      rows = raw.rows.map((c) => {
        const [pri, alt] = pickLocal(nmMap, 'character', c[0], c[1], c[2])
        const cn = c[3] >= 0 ? pick2(raw.tags[c[3]][0], raw.tags[c[3]][1]) : ''
        const dy = c[5] >= 0 ? pick2(raw.pairs[c[5]][0], raw.pairs[c[5]][1]) : ''
        const cu = c[6] >= 0 ? pick2(raw.pairs[c[6]][0], raw.pairs[c[6]][1]) : ''
        const v = [pri, alt, c[4] || '', cn, dy, cu]
        return { href: entryPath(LANG, 'eu5', 'character', c[0]), v, hay: v.join(' ').toLowerCase() + ' ' + c[0] }
      })
    } else if (g === 'eu5') {
      cols = [{ label: kindLabel(k, LANG) }, { label: isZh ? 'English' : 'Alt' }, { label: fieldLabel('id', LANG) }]
      rows = raw.map((r) => {
        const [pri, alt] = pickLocal(nmMap, k, r[0], r[1], r[2])
        const v = [pri, alt, r[0]]
        return { href: entryPath(LANG, 'eu5', k, r[0]), v, hay: v.join(' ').toLowerCase() }
      })
    } else if (g === 'eu4' && k === 'province') {
      cols = [
        { label: kindLabel('province', LANG) }, { label: isZh ? 'English' : '中文' },
        { label: 'ID', num: true }, { label: fieldLabel('region', LANG) },
        { label: fieldLabel('owner_1444', LANG) }, { label: fieldLabel('culture', LANG) },
        { label: fieldLabel('religion', LANG) }, { label: fieldLabel('development', LANG), num: true },
      ]
      rows = raw.map((r) => {
        const [pri, alt] = isZh ? [r[2], r[1]] : [r[1], r[2]]
        const reg = isZh ? `${r[4]} / ${r[6]}` : `${r[3]} / ${r[5]}`
        const v = [pri, alt, Number(r[0]), reg, isZh ? r[8] : r[7], isZh ? r[10] : r[9], isZh ? r[12] : r[11], r[13]]
        return { href: entryPath(LANG, 'eu4', 'province', r[0]), v, hay: v.join(' ').toLowerCase() }
      })
    } else if (g === 'eu4' && k === 'wonder') {
      cols = [
        { label: kindLabel('wonder', LANG) }, { label: isZh ? 'English' : '中文' },
        { label: fieldLabel('province', LANG), link: true }, { label: fieldLabel('region', LANG) },
      ]
      rows = raw.map((r) => {
        const [pri, alt] = isZh ? [r[2], r[1]] : [r[1], r[2]]
        const v = [pri, alt, isZh ? r[5] : r[4], isZh ? r[7] : r[6]]
        const links = { 2: r[3] ? entryPath(LANG, 'eu4', 'province', r[3]) : null }
        return { href: entryPath(LANG, 'eu4', 'wonder', r[0]), v, links, hay: v.join(' ').toLowerCase() }
      })
    } else {
      cols = [
        { label: kindLabel(k, LANG) }, { label: isZh ? 'English' : 'Alt' },
        { label: fieldLabel('group', LANG) }, { label: fieldLabel('id', LANG) },
      ]
      rows = raw.map((r) => {
        const [pri, alt] = pickLocal(nmMap, k, r[0], r[1], r[2])
        const v = [pri, alt, pick2(r[3], r[4]), r[0]]
        return { href: entryPath(LANG, g, k, r[0]), v, hay: v.join(' ').toLowerCase() }
      })
    }
    mountTable(slot, { cols, rows, lang: LANG, onNavigate: softNav })
  } catch (err) {
    console.error('table hydrate failed', err)
  } finally { progDone() }
}

// ---------- 7. EU5 交互地图（单例停靠复用，切游戏再切回 0ms 还原） ----------
const keyName = (k) => k.replace(/_/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase())
function unpackMapIndex(raw) {
  const L = raw.locs, n = L.id.length
  const locs = new Array(n), locById = Object.create(null)
  const ids = L.id, ens = L.en, zhs = L.zh, lon10 = L.lon10, lat10 = L.lat10
  const nCols = Object.fromEntries(L.n)
  let lon = 0, lat = 0
  for (let i = 0; i < n; i++) {
    lon += lon10[i]; lat += lat10[i]
    const id = ids[i], en = ens[i] === 0 ? keyName(id) : ens[i], zh = zhs[i]
    const row = new Array(15)
    row[0] = id; row[1] = en; row[2] = zh; row[3] = nCols[3][i]; row[4] = lon / 10; row[5] = lat / 10
    row[6] = nCols[6][i]; row[7] = nCols[7][i]; row[8] = nCols[8][i]; row[13] = nCols[13][i]
    locs[i] = row; locById[id] = i
  }
  raw.locs = locs; raw.locById = locById
  return raw
}

let eu5MapIdxReq = null
const getEu5MapIndex = () => (eu5MapIdxReq ??= fetchJson('idx-map.json').then(unpackMapIndex))

const shardCache = new Map()
async function fetchEntry(game, kind, id) {
  const bucket = bucketOf(game, kind)
  const key = entryKey(game, kind, id)
  const h = fnv(key)
  const eff = effectiveLang(game, LANG)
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

let sharedMap = null
let sharedMapBox = null
let mapInitPromise = null
let pickSeq = 0

function parkMap() {
  const curSlot = $('#slot-map')
  curSlot?.previewMap?.dispose()
  if (sharedMapBox && $('#parking')) $('#parking').appendChild(sharedMapBox)
  const tip = $('#tip')
  if (tip) tip.hidden = true
}

async function initEu5Map() {
  const mapSlot = $('#slot-map')
  if (!mapSlot) return
  const preview = mapSlot.previewMap

  const [idx, nmMap] = await Promise.all([getEu5MapIndex(), loadLangNames('eu5')])
  if (!mapSlot.isConnected) return

  if (!sharedMap) {
    mapInitPromise ??= import('./map.js').then(({ createMap }) => {
      sharedMapBox = document.createElement('div')
      sharedMapBox.id = 'mapbox'
      mapSlot.appendChild(sharedMapBox)
      sharedMap = createMap({ el: sharedMapBox, lang: LANG, data: DATA, view: preview?.view() })
      sharedMap.setIndex(idx)
      return sharedMap
    })
    await mapInitPromise
  } else {
    // 软导航切回 EU5：秒速挂回已停靠的 MapLibre 实例，零重新下载！
    mapSlot.querySelector('.map-preview')?.remove()
    sharedMap.mount(mapSlot)
  }
  if (!mapSlot.isConnected) return
  if (preview) await preview.handoff((v) => sharedMap.showView(v))

  const isZh = LANG === 'zh'
  const locLabel = (l) => nmMap?.location?.[l[0]] || (isZh ? l[2] : l[1])
  const tbl = idx.tables
  const tip = $('#tip')

  sharedMap.onHover = (i, x, y) => {
    const l = idx.locs[i]
    if (!l || !tip) return
    const ow = l[6] >= 0 ? (isZh ? tbl.owner[l[6]][2] : tbl.owner[l[6]][1]) : ''
    tip.innerHTML = `<b>${esc(locLabel(l))}</b>${ow ? ` <span>${esc(ow)}</span>` : ''}`
    tip.hidden = false
    tip.style.left = `${Math.min(x + 14, innerWidth - 220)}px`
    tip.style.top = `${Math.min(y + 14, innerHeight - 60)}px`
  }
  sharedMap.onLeave = () => { if (tip) tip.hidden = true }

  async function selectLoc(i) {
    const l = idx.locs[i]
    const insp = $('#insp')
    if (!l || !insp) return
    const seq = ++pickSeq
    sharedMap.select(i)
    const id = l[0]
    insp.innerHTML = `<div class="rel"><div class="rk">${esc(kindLabel('location', LANG))}</div>`
      + `<h2><a href="${entryPath(LANG, 'eu5', 'location', id)}">${esc(locLabel(l))}</a></h2>`
      + `<div class="skel-card"><div class="skel-row"></div><div class="skel-row"></div><div class="skel-row short"></div></div></div>`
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
    if (seq !== pickSeq || !insp.isConnected) return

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
  sharedMap.onPick = (i) => { void selectLoc(i) }

  const layerbar = $('#layerbar')
  if (layerbar) {
    const LAYERS = ['country', 'location', 'culture', 'religion']
    let activeLayer = sharedMap.layer || 'country'
    const setLayer = (name) => {
      activeLayer = name
      layerbar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.layer === name))
      if (name === 'country') sharedMap.setColors('country', null, { countryLabels: true })
      else if (name === 'location') sharedMap.setColors('location', idx.locs.map((l) => (l[3] === 0 ? hsl(hash(l[0]) % 360, 42, 74) : '')), { countryLabels: false })
      else if (name === 'culture') sharedMap.setColors('culture', { prop: 'c', colors: groupColors(tbl.culture.map((x) => x[0]), (c) => idx.culture_group?.[c]) }, { countryLabels: false })
      else if (name === 'religion') sharedMap.setColors('religion', { prop: 'r', colors: groupColors(tbl.religion.map((x) => x[0]), (r) => idx.religion_group?.[r]) }, { countryLabels: false })
    }
    layerbar.innerHTML = `<div class="lg">${LAYERS.map((k) => `<button type="button" data-layer="${k}" class="${k === activeLayer ? 'on' : ''}">${esc(kindLabel(k, LANG))}</button>`).join('')}</div>`
    layerbar.onclick = (e) => {
      const b = e.target.closest('button[data-layer]')
      if (b) setLayer(b.dataset.layer)
    }
  }

  // 若 URL 带 /map/{kind}/{id} 或 /map/{id}，自动聚焦
  const mMatch = location.pathname.match(/^\/[a-z]{2}\/map\/([^/]+)(?:\/([^/]+))?$/)
  if (mMatch) {
    const a = decodeURIComponent(mMatch[1]), b = mMatch[2] ? decodeURIComponent(mMatch[2]) : null
    if (!b && idx.locById[a] != null) { sharedMap.focusLoc(idx.locById[a], 5); void selectLoc(idx.locById[a]) }
    else if (b) {
      if (a === 'location' && idx.locById[b] != null) { sharedMap.focusLoc(idx.locById[b], 5); void selectLoc(idx.locById[b]) }
      else if (a === 'country') { const oi = tbl.owner.findIndex((x) => x[0] === b); if (oi >= 0) sharedMap.highlight('o', [oi]) }
      else if (a === 'culture') { const ci = tbl.culture.findIndex((x) => x[0] === b); if (ci >= 0) sharedMap.highlight('c', [ci]) }
      else if (a === 'religion') { const ri = tbl.religion.findIndex((x) => x[0] === b); if (ri >= 0) sharedMap.highlight('r', [ri]) }
    }
  }
}

// ---------- 8. 客户端软导航 (?frag=1) + 64 页 LRU 缓存 + 65ms 悬停预取 ----------
const pageCache = new Map()
const inflightFrag = new Map()
const MAX_CACHE = 64

function cachePut(path, data) {
  if (pageCache.has(path)) pageCache.delete(path)
  pageCache.set(path, data)
  if (pageCache.size > MAX_CACHE) pageCache.delete(pageCache.keys().next().value)
}

function isSoftLink(a) {
  if (!a || a.target || a.hasAttribute('download')) return false
  const href = a.getAttribute('href')
  if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('http')) return false
  if (href.endsWith('.md')) return false
  // 仅同语种走软导航；跨语种走整页切换以更新 html[lang] 与字体
  return href.startsWith(`/${LANG}/`)
}

function fetchFrag(path, priority = 'auto') {
  if (pageCache.has(path)) return Promise.resolve(pageCache.get(path))
  if (inflightFrag.has(path)) return inflightFrag.get(path)
  const sep = path.includes('?') ? '&' : '?'
  const req = fetch(`${path}${sep}frag=1`, { priority })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => { if (d) cachePut(path, d); return d })
    .catch(() => null)
    .finally(() => inflightFrag.delete(path))
  inflightFrag.set(path, req)
  return req
}

function updateHeader(game, activeSection) {
  document.documentElement.dataset.game = game || 'eu5'
  document.querySelectorAll('#games a[data-game-tab]').forEach((a) => {
    a.classList.toggle('on', a.dataset.gameTab === game)
  })
  const curGame = game || 'eu5'
  const navList = $('#nav-list')
  if (navList) {
    navList.href = listPath(LANG, curGame, GAMES[curGame].defaultKind)
    navList.classList.toggle('on', activeSection === 'list')
  }
  const navRand = $('#nav-rand')
  if (navRand) navRand.dataset.random = curGame
  const navCl = $('#nav-cl')
  if (navCl) navCl.classList.toggle('on', activeSection === 'changelog')
}

let navSeq = 0
async function softNav(url, { push = true } = {}) {
  const parsed = new URL(url, location.origin)
  const path = parsed.pathname
  const hashStr = parsed.hash
  if (path === location.pathname && hashStr) {
    const el = document.getElementById(hashStr.slice(1))
    if (el) el.scrollIntoView()
    return
  }
  const seq = ++navSeq
  const mainEl = $('#page')
  if (!mainEl) { location.href = url; return }

  const cached = pageCache.has(path)
  if (!cached) {
    progStart()
    mainEl.classList.add('loading-fade')
  }
  const data = await fetchFrag(path, 'high')
  if (!cached) progDone()
  if (seq !== navSeq) return
  if (!data) { location.href = url; return }

  parkMap()
  mainEl.innerHTML = data.html
  mainEl.classList.remove('loading-fade')
  document.title = data.title
  updateHeader(data.game, data.activeSection)
  if (push) history.pushState(null, '', path + hashStr)
  if (hashStr) {
    const target = document.getElementById(hashStr.slice(1))
    if (target) target.scrollIntoView()
    else scrollTo(0, 0)
  } else {
    scrollTo(0, 0)
  }
  void initCurrentPage()
}

// 拦截站内链接点击
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  const a = e.target.closest('a[href]')
  if (!isSoftLink(a)) return
  e.preventDefault()
  void softNav(a.getAttribute('href'))
})

// 悬停 / 触摸预取（65ms 防抖，80%+ 点击实现 0ms 秒开）
let hoverTimer = null
function schedulePrefetch(e) {
  const a = e.target.closest?.('a[href]')
  if (!isSoftLink(a)) return
  const path = new URL(a.getAttribute('href'), location.origin).pathname
  if (path === location.pathname || pageCache.has(path)) return
  clearTimeout(hoverTimer)
  hoverTimer = setTimeout(() => {
    void fetchFrag(path, 'low')
    // 若悬停的是列表页链接，顺手预取对应的单类目轻量表分片！
    const m = path.match(/^\/[a-z]{2}\/(?:(eu4|ck3|v3)\/)?list\/([a-z_]+)$/)
    if (m) void loadTableShard(m[1] || 'eu5', m[2])
  }, 65)
}
document.addEventListener('pointerover', schedulePrefetch, { passive: true })
document.addEventListener('touchstart', schedulePrefetch, { passive: true })

window.addEventListener('popstate', () => {
  if (location.pathname.startsWith(`/${LANG}/`)) void softNav(location.pathname + location.hash, { push: false })
  else location.reload()
})

// 将当前首屏也存入缓存，方便后退秒开
const initPageEl = $('#page')
if (initPageEl && location.pathname.startsWith(`/${LANG}/`)) {
  cachePut(location.pathname, {
    title: document.title,
    game: document.documentElement.dataset.game || 'eu5',
    activeSection: $('#nav-list')?.classList.contains('on') ? 'list' : $('#nav-cl')?.classList.contains('on') ? 'changelog' : '',
    html: initPageEl.innerHTML,
  })
}

function initCurrentPage() {
  if ($('#slot-map')) void initEu5Map()
  if ($('article.hub[data-list-game]')) void initTable()
}

initCurrentPage()
