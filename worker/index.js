// eu5.wangyufeng.org 边缘程序（H2O 的 P 社 Mod 百科：四作、6 款 Mod、11 种官方语言）
import { BUILD } from './build-info.js'
import { MAX_TILE_ZOOM } from '../web/src/map-data.js'
import { pickCoordinates, pickLocation } from './map-pick.js'
import {
  SITE, LANGS, LANG_CODES, LANG_SET, LANG_MAP, GAME_LANGS, GAME_LIST, GAMES, MODS,
  ui, kindLabel, fieldLabel, relLabel, gameName, gameShort, modName,
  esc, fnv, bucketOf, entryKey, entryPath, gameHomePath, listPath, effectiveLang,
  renderRichText, stripLinks, markdownLinks, paras,
} from '../web/src/shared.js'

const ID_RE = /^[A-Za-z0-9_.-]{1,120}$/
const CL_ID_RE = /^[a-z0-9.-]{1,80}$/
const TILE_RE = /^tiles\/(\d)\/(\d{1,2})\/(\d{1,2})\.pbf$/
const GLYPH_RE = /^\/glyphs\/[A-Za-z0-9% _-]+\/\d+-\d+\.pbf$/
const SEARCH_RE = /^search\/([a-z]{2})\.json$/
const NAMES_RE = /^names\/(eu5|ck3|v3)\/([a-z]{2})\.json$/

const AUTHOR = { '@type': 'Person', name: 'H2O (Wang Yufeng)', url: 'https://wangyufeng.org/' }
const GAME_SCHEMA = {
  eu5: { '@type': 'VideoGame', name: 'Europa Universalis V', alternateName: ['EU5', '欧陆风云5'], publisher: { '@type': 'Organization', name: 'Paradox Interactive' } },
  eu4: { '@type': 'VideoGame', name: 'Europa Universalis IV', alternateName: ['EU4', '欧陆风云4'], publisher: { '@type': 'Organization', name: 'Paradox Interactive' } },
  ck3: { '@type': 'VideoGame', name: 'Crusader Kings III', alternateName: ['CK3', '十字军之王3'], publisher: { '@type': 'Organization', name: 'Paradox Interactive' } },
  v3:  { '@type': 'VideoGame', name: 'Victoria 3', alternateName: ['V3', '维多利亚3'], publisher: { '@type': 'Organization', name: 'Paradox Interactive' } },
}

const csp = (nonce) => [
  "default-src 'self'",
  `script-src 'self' 'nonce-${nonce}' 'sha256-${BUILD.map.integrity}' https://static.cloudflareinsights.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://cloudflareinsights.com",
  "worker-src 'self' blob:",
  'child-src blob:',
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ')

const newNonce = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))

const SECURITY = {
  'Content-Security-Policy': csp('none'),
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
}

const headers = (extra = {}) => ({ ...SECURITY, ...extra })

function html(body, status = 200, { lang = 'zh', cache = true } = {}) {
  const info = LANG_MAP[lang] || LANG_MAP.en
  return new Response(body, {
    status,
    headers: headers({
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Language': info.bcp47,
      'Cache-Control': cache ? 'public, max-age=300' : 'no-store',
    }),
  })
}

function negotiateLang(req) {
  const cookie = (req.headers.get('Cookie') || '').match(/(?:^|;\s*)lang=([a-z]{2})\b/)?.[1]
  if (cookie && LANG_SET.has(cookie)) return cookie
  const accept = (req.headers.get('Accept-Language') || '').toLowerCase()
  for (const part of accept.split(',')) {
    const tag = part.trim().split(';')[0]
    if (!tag) continue
    if (tag.startsWith('zh')) return 'zh'
    const base = tag.split('-')[0]
    if (LANG_SET.has(base)) return base
  }
  return 'en'
}

const pickPair = (en, zh, lang) => (lang === 'zh' ? (zh || en || '') : (en || zh || ''))

function summary(text, max = 160) {
  const s = stripLinks(text || '').replace(/\s+/g, ' ').trim()
  if (s.length <= max) return s
  const cut = s.slice(0, max)
  const sent = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('. '))
  if (sent >= max * 0.55) return cut.slice(0, sent + 1).trim()
  const sp = cut.lastIndexOf(' ')
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).trim()}…`
}

// 静态缓存壳与数据读取
let shellCache
async function shell(env, origin) {
  if (!shellCache) {
    const r = await env.ASSETS.fetch(new Request(`${origin}/shell.html`))
    shellCache = await r.text()
  }
  return shellCache
}

async function fetchJson(env, origin, rel) {
  const r = await env.ASSETS.fetch(new Request(`${origin}${BUILD.data}/${rel}`))
  if (!r.ok) return null
  return r.json()
}

async function entryData(env, origin, game, kind, id, lang) {
  const bucket = bucketOf(game, kind)
  const key = entryKey(game, kind, id)
  const h = fnv(key)
  const msCount = BUILD.metaShards[`${game}:${bucket}`]
  if (!msCount) return null
  const eff = effectiveLang(game, lang)
  const tsCount = BUILD.txShards[`${game}:${eff}:${bucket}`]
  if (!tsCount) return null
  const mFile = `m/${game}/${bucket}/${String(h % msCount).padStart(3, '0')}.json`
  const tFile = `tx/${game}/${eff}/${bucket}/${String(h % tsCount).padStart(3, '0')}.json`
  const [mShard, tShard] = await Promise.all([fetchJson(env, origin, mFile), fetchJson(env, origin, tFile)])
  const meta = mShard?.[key]
  const tx = tShard?.[key]
  if (!meta) return null
  const name = tx?.[0] || pickPair(meta.n?.en, meta.n?.zh, lang) || id
  const text = tx?.[1] || ''
  return { meta, name, text, effLang: eff, isFallback: eff !== lang }
}

function langSwitcherHtml(lang, pathWithoutLang) {
  const opts = LANGS.map((l) => `<option value="${l.code}"${l.code === lang ? ' selected' : ''}>${esc(l.native)}</option>`).join('')
  return `<select id="lang-sel" aria-label="Language" data-rest="${esc(pathWithoutLang)}">${opts}</select>`
}

function headerHtml(lang, activeGame, activeSection, pathWithoutLang) {
  const t = ui(lang)
  const gameTabs = GAME_LIST.map((g) => {
    const cls = g === activeGame ? ' class="on"' : ''
    return `<a href="${gameHomePath(lang, g)}"${cls}>${esc(gameShort(g, lang))}</a>`
  }).join('')
  const curGame = activeGame || 'eu5'
  const idxUrl = listPath(lang, curGame, GAMES[curGame].defaultKind)
  return `<div class="top-in">`
    + `<a id="brand" href="/${lang}/">${esc(t.site)}</a>`
    + `<nav id="games" aria-label="Games">${gameTabs}</nav>`
    + `<nav id="nav">`
    + `<a href="${idxUrl}"${activeSection === 'list' ? ' class="on"' : ''}>${esc(t.list)}</a>`
    + `<a href="${gameHomePath(lang, curGame)}#random" data-random="${curGame}">${esc(t.random)}</a>`
    + `<a href="/${lang}/changelog"${activeSection === 'changelog' ? ' class="on"' : ''}>${esc(t.changelog)}</a>`
    + `</nav>`
    + `<div class="search" role="search"><input id="q" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(t.search)}" aria-label="${esc(t.search)}" /><div id="results" hidden></div></div>`
    + langSwitcherHtml(lang, pathWithoutLang)
    + `</div>`
}

function fill(tpl, { lang, game = 'eu5', activeSection = '', path, title, head = '', page = '', inline = false }) {
  const info = LANG_MAP[lang] || LANG_MAP.en
  const rest = path.replace(/^\/[a-z]{2}/, '') || '/'
  let out = tpl
    .replace(/<html lang="[^"]*">/, `<html lang="${info.bcp47}" data-lang="${lang}" data-game="${game}" data-data="${BUILD.data}" data-build="${BUILD.id}"${inline ? ` data-app="${BUILD.map.app}" data-preload="${BUILD.map.preloads.join(',')}" data-mapcss="${BUILD.map.mapCss}"` : ''}>`)
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>${head}`)
    .replace(/<header id="top">[\s\S]*?<\/header>/, `<header id="top">${headerHtml(lang, game, activeSection, rest)}</header>`)
    .replace('<main id="page" class="page"></main>', `<main id="page" class="page">${page}</main>`)
  if (inline) {
    out = out
      .replace(BUILD.map.sheetTag, `<style>${BUILD.map.css}</style>`)
      .replace(BUILD.map.appTag, `<script>${BUILD.map.startup}</script>`)
  }
  return out
}

function headTags({ lang, title, desc, path, game = null, ld = null, md = null, preload = [] }) {
  const info = LANG_MAP[lang] || LANG_MAP.en
  const t = ui(lang)
  const rest = path.replace(/^\/[a-z]{2}/, '') || '/'
  const eff = game ? effectiveLang(game, lang) : lang
  const canonicalPath = game && eff !== lang ? `/${eff}${rest}` : path
  const canonical = `${SITE}${canonicalPath}`
  const altLangs = game ? GAME_LANGS[game] : LANG_CODES
  const alts = altLangs.map((l) => `<link rel="alternate" hreflang="${LANG_MAP[l].bcp47}" href="${SITE}/${l}${rest}" />`).join('')
  const xdef = `<link rel="alternate" hreflang="x-default" href="${SITE}/en${rest}" />`
  const og = [
    `<meta name="description" content="${esc(desc)}" />`,
    `<link rel="canonical" href="${canonical}" />`,
    alts, xdef,
    `<meta property="og:type" content="${ld ? 'article' : 'website'}" />`,
    `<meta property="og:site_name" content="${esc(t.site)}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(desc)}" />`,
    `<meta property="og:url" content="${canonical}" />`,
    `<meta property="og:image" content="${SITE}/og.jpg" />`,
    `<meta property="og:locale" content="${info.locale}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ]
  if (game && eff !== lang) og.push('<meta name="robots" content="noindex, follow" />')
  if (md) og.push(`<link rel="alternate" type="text/markdown" href="${SITE}${md}" />`)
  for (const href of preload) og.push(`<link rel="preload" as="fetch" crossorigin href="${href}" />`)
  if (ld) og.push(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`)
  return og.join('')
}

function fallbackBannerHtml(game, lang) {
  const t = ui(lang)
  const avail = GAME_LANGS[game].map((l) => LANG_MAP[l].native).join(' · ')
  return `<div class="lang-note">${esc(t.fallbackNotice(avail))}</div>`
}

function articleHtml(entry, game, kind, id, lang) {
  const { meta, name, text, isFallback } = entry
  const t = ui(lang)
  const kName = kindLabel(kind, lang)
  const gHome = gameHomePath(lang, game)
  const crumbs = [`<a href="${gHome}">${esc(gameName(game, lang))}</a>`, `<a href="${listPath(lang, game, kind)}">${esc(kName)}</a>`]
  const cList = (lang === 'zh' ? meta.c?.zh : meta.c?.en) || []
  for (const c of cList) crumbs.push(`<span>${esc(c)}</span>`)

  const otherName = lang === 'zh' ? (meta.n?.en !== name ? meta.n?.en : '') : (meta.n?.zh !== name ? meta.n?.zh : '')
  const sub = otherName ? `<div class="sub">${esc(otherName)}</div>` : ''

  // 信息框
  const rows = (meta.f || []).map(([fk, target, enV, zhV]) => {
    const label = fieldLabel(fk, lang)
    const val = pickPair(enV, zhV, lang)
    let cell
    if (!target) cell = esc(val)
    else if (target.startsWith('http')) cell = `<a href="${esc(target)}" target="_blank" rel="noopener">${esc(val)}</a>`
    else cell = `<a href="/${lang}/${target}">${esc(val)}</a>`
    return `<tr><th>${esc(label)}</th><td>${cell}</td></tr>`
  }).join('')

  const mapSlot = game === 'eu5'
    ? `<div class="ib-map" id="slot-art" data-kind="${kind}" data-id="${esc(id)}"></div>`
    : ''
  const onMap = game === 'eu5'
    ? `<div class="ib-act"><a href="/${lang}/map/${kind}/${encodeURIComponent(id)}">${esc(t.onMap)}</a></div>`
    : ''
  const infobox = (rows || mapSlot)
    ? `<aside class="infobox"><div class="ib-title">${esc(name)}</div>${mapSlot}${rows ? `<table>${rows}</table>` : ''}${onMap}</aside>`
    : ''

  // 正文（渲染站内超链接 ⟪kind:id|surface⟫）
  const body = paras(text).map((p) => `<p>${renderRichText(p, lang, game)}</p>`).join('')

  // 相关条目
  const rels = (meta.r || []).map(([rkey, items]) => {
    if (!items?.length) return ''
    const heading = relLabel(rkey, lang)
    const lis = items.map(([target, enV, zhV]) => {
      const lbl = pickPair(enV, zhV, lang)
      return target ? `<li><a href="/${lang}/${target}">${esc(lbl)}</a></li>` : `<li>${esc(lbl)}</li>`
    }).join('')
    if (items.length > 60) {
      return `<details class="rel-more"><summary><h2>${esc(heading)}<span class="n">${items.length}</span></h2></summary><ul class="cols">${lis}</ul></details>`
    }
    return `<h2>${esc(heading)}</h2><ul class="cols">${lis}</ul>`
  }).join('')

  // 社区贡献（EU5）
  const comm = meta.cr?.length
    ? `<h2>${esc(t.community)}</h2><ul class="src">${meta.cr.map((c) => `<li><strong>${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a>` : esc(c.name)}</strong> (${esc(c.version)}): ${esc(pickPair(c.text?.en, c.text?.zh, lang))}</li>`).join('')}</ul>`
    : ''

  // 参考资料
  const sources = meta.s?.length
    ? `<h2>${esc(t.sources)}</h2><ol class="src">${meta.s.map((u) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(u)}</a></li>`).join('')}</ol>`
    : ''

  // 归属 Mod 与 Steam 工坊卡片
  const modId = meta.mod
  const mTitle = modName(modId, lang)
  const collLink = game === 'eu5'
    ? ` · <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=${GAMES.eu5.collection}" target="_blank" rel="noopener">${esc(t.collection)}</a>`
    : ''
  const foot = `<footer class="art-foot">${esc(t.from)}: <strong>${esc(mTitle)}</strong> · <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=${modId}" target="_blank" rel="noopener">${esc(t.workshop)}</a>${collLink}</footer>`

  return `<article class="article">`
    + `<nav class="crumbs" aria-label="breadcrumb">${crumbs.join('')}</nav>`
    + `<h1>${esc(name)}</h1>${sub}`
    + (isFallback ? fallbackBannerHtml(game, lang) : '')
    + `<div class="art">${infobox}<div class="text">${body}${rels}${comm}${sources}</div></div>`
    + foot
    + `</article>`
}

function articleMarkdown(entry, game, kind, id, lang) {
  const { meta, name, text } = entry
  const t = ui(lang)
  const lines = [`# ${name}`, '']
  const otherName = lang === 'zh' ? meta.n?.en : meta.n?.zh
  if (otherName && otherName !== name) lines.push(`*${otherName}*`, '')
  lines.push(`- ${gameName(game, lang)} / ${kindLabel(kind, lang)}`)
  for (const [fk, , enV, zhV] of meta.f || []) {
    lines.push(`- **${fieldLabel(fk, lang)}**: ${pickPair(enV, zhV, lang)}`)
  }
  lines.push('', markdownLinks(text, lang, game), '')
  if (meta.s?.length) {
    lines.push(`## ${t.sources}`, '')
    for (const u of meta.s) lines.push(`- ${u}`)
    lines.push('')
  }
  lines.push(`---`, `${t.from}: ${modName(meta.mod, lang)} (https://steamcommunity.com/sharedfiles/filedetails/?id=${meta.mod})`)
  return lines.join('\n')
}

function articleJsonLd(entry, game, kind, id, lang, url, desc) {
  const { meta, name } = entry
  const info = LANG_MAP[lang] || LANG_MAP.en
  const gHome = `${SITE}${gameHomePath(lang, game)}`
  const crumbs = [
    { '@type': 'ListItem', position: 1, name: gameName(game, lang), item: gHome },
    { '@type': 'ListItem', position: 2, name: kindLabel(kind, lang), item: `${SITE}${listPath(lang, game, kind)}` },
    { '@type': 'ListItem', position: 3, name, item: url },
  ]
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article', headline: name, description: desc, url, inLanguage: info.bcp47,
        image: `${SITE}/og.jpg`, author: AUTHOR, about: GAME_SCHEMA[game],
        isPartOf: { '@type': 'WebSite', name: ui(lang).site, url: `${SITE}/${lang}/` },
        ...(meta.wd ? { sameAs: `https://www.wikidata.org/wiki/${meta.wd}` } : {}),
      },
      { '@type': 'BreadcrumbList', itemListElement: crumbs },
    ],
  }
}

// ---------- EU5 交互地图首屏（保留既有渐进启动架构） ----------
function eu5HomeHtml(lang) {
  const t = ui(lang)
  const g = BUILD.games.eu5
  const modCards = GAMES.eu5.mods.map((mid) => {
    const m = MODS[mid]
    const cnt = m.kinds.reduce((a, k) => a + (g.counts[k] || 0), 0)
    return `<div class="modcard"><div class="mc-h"><strong>${esc(modName(mid, lang))}</strong><span class="mc-n">${cnt.toLocaleString()}</span></div>`
      + `<div class="mc-links"><a href="${listPath(lang, 'eu5', m.kinds[0])}">${esc(t.list)}</a> · <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=${mid}" target="_blank" rel="noopener">${esc(t.workshop)}</a></div></div>`
  }).join('')
  const otherGames = GAME_LIST.filter((x) => x !== 'eu5').map((gid) => {
    const cnt = BUILD.games[gid].total
    return `<a class="gpill" href="${gameHomePath(lang, gid)}"><strong>${esc(gameName(gid, lang))}</strong><span>${cnt.toLocaleString()}</span></a>`
  }).join('')
  const preview = `--world:url(data:image/webp;base64,${BUILD.map.image})`
  return `<div class="page mappage">`
    + `<div class="inspector"><div id="insp">`
    + `<h1 class="home-title">${esc(gameName('eu5', lang))}</h1>`
    + `<p class="lead">${esc(t.eu5Lead(g.total))}</p>`
    + `<div class="modcards">${modCards}</div>`
    + `<div class="coll-row"><a href="https://steamcommunity.com/sharedfiles/filedetails/?id=${GAMES.eu5.collection}" target="_blank" rel="noopener">${esc(t.collection)} ↗</a></div>`
    + `<div class="other-games">${otherGames}</div>`
    + `</div></div>`
    + `<div class="mapcol">`
    + `<div id="slot-map">`
    + `<div class="map-preview" style="${preview}" tabindex="0" role="application" aria-label="${esc(t.map)}" data-details="${esc(t.mapDetails)}" data-detail-error="${esc(t.mapDetailError)}" data-finding="${esc(t.mapFinding)}" data-empty="${esc(t.mapEmpty)}" data-pick-error="${esc(t.mapPickError)}">`
    + `<div class="preview-pin" hidden></div>`
    + `<div class="map-zoom"><button type="button" data-zoom="0.5" aria-label="${esc(t.zoomIn)}">+</button><button type="button" data-zoom="-0.5" aria-label="${esc(t.zoomOut)}">−</button></div>`
    + `<div class="map-status">${esc(t.mapLoading)}</div>`
    + `<div class="map-attr">${esc(t.coast)}</div>`
    + `</div></div>`
    + `<div id="layerbar" class="layerbar"></div>`
    + `</div></div>`
}

// ---------- EU4 / CK3 / Victoria 3 百科门户 ----------
function portalHtml(game, portalData, lang) {
  const t = ui(lang)
  const gInfo = BUILD.games[game]
  const mid = GAMES[game].mods[0]
  const m = MODS[mid]
  const isFallback = effectiveLang(game, lang) !== lang
  const langBadges = GAME_LANGS[game].map((l) => `<span class="ltag${l === lang ? ' on' : ''}">${esc(LANG_MAP[l].native)}</span>`).join('')
  const cards = GAMES[game].kinds.filter((k) => portalData.counts?.[k]).map((k) => {
    const cnt = portalData.counts[k]
    const feats = (portalData.featured?.[k] || []).map(([eid, enN, zhN]) =>
      `<li><a href="${entryPath(lang, game, k, eid)}">${esc(pickPair(enN, zhN, lang))}</a></li>`
    ).join('')
    return `<section class="pcard">`
      + `<header><h2><a href="${listPath(lang, game, k)}">${esc(kindLabel(k, lang))}</a></h2><span class="cnt">${cnt.toLocaleString()}</span></header>`
      + (feats ? `<ul class="pfeat">${feats}</ul>` : '')
      + `<div class="pmore"><a href="${listPath(lang, game, k)}">${esc(t.browseAll)} →</a></div>`
      + `</section>`
  }).join('')

  return `<article class="article portal-page">`
    + `<div class="portal-head">`
    + `<div><h1>${esc(gameName(game, lang))}</h1>`
    + `<p class="lead">${esc(t.portalLead(gameName(game, lang), gInfo.total, GAME_LANGS[game].length))}</p></div>`
    + `<div class="portal-mod">`
    + `<div class="pm-name">${esc(modName(mid, lang))} <span class="ver">v${esc(m.ver)}</span></div>`
    + `<div class="pm-act"><a class="btn-primary" href="https://steamcommunity.com/sharedfiles/filedetails/?id=${mid}" target="_blank" rel="noopener">${esc(t.workshop)} ↗</a> `
    + `<a class="btn" href="${listPath(lang, game, GAMES[game].defaultKind)}">${esc(t.list)}</a> `
    + `<a class="btn" href="/${lang}/changelog">${esc(t.changelog)}</a></div>`
    + `<div class="pm-langs">${langBadges}</div>`
    + `</div></div>`
    + (isFallback ? fallbackBannerHtml(game, lang) : '')
    + `<div class="pgrid">${cards}</div>`
    + `</article>`
}

// ---------- 更新日志 ----------
let clIndexCache
async function changelogIndex(env, origin) {
  if (!clIndexCache) clIndexCache = await fetchJson(env, origin, 'changelog/index.json')
  return clIndexCache
}

function changelogListHtml(list, lang) {
  const t = ui(lang)
  const sections = GAME_LIST.map((gid) => {
    const gMods = GAMES[gid].mods
    const modBlocks = gMods.map((mid) => {
      const items = list.filter((c) => c.mod === mid)
      if (!items.length) return ''
      const lis = items.map((c) => {
        const cnt = c.count?.[lang === 'zh' ? 'zh' : 'en'] || 0
        return `<li><a href="/${lang}/changelog/${c.id}"><span class="cl-ver">${esc(c.version)}</span>${esc(pickPair(c.title.en, c.title.zh, lang))}</a>`
          + `<span class="cl-meta">${esc(c.date)}${cnt ? ` · ${esc(t.changes(cnt))}` : ''}</span>`
          + `<p>${esc(pickPair(c.summary.en, c.summary.zh, lang))}</p></li>`
      }).join('')
      return `<h3>${esc(modName(mid, lang))} <a class="dim" href="https://steamcommunity.com/sharedfiles/filedetails/?id=${mid}" target="_blank" rel="noopener">(${esc(t.workshop)} ↗)</a></h3><ul class="cl-list">${lis}</ul>`
    }).join('')
    return `<section class="cl-game"><h2>${esc(gameName(gid, lang))}</h2>${modBlocks}</section>`
  }).join('')
  return `<article class="article changelog"><nav class="crumbs"><a href="/${lang}/">${esc(t.home)}</a><span>${esc(t.changelog)}</span></nav><h1>${esc(t.changelog)}</h1><p>${esc(t.changelogDesc)}</p>${sections}</article>`
}

function changelogHtml(c, lang, page, body) {
  const t = ui(lang)
  const clLang = lang === 'zh' ? 'zh' : 'en'
  const totalPages = c.pages[clLang] || 1
  const cnt = c.count[clLang] || 0
  let pager = ''
  if (totalPages > 1) {
    const mk = (p) => `/${lang}/changelog/${c.id}${p > 1 ? `/${p}` : ''}`
    const links = []
    if (page > 1) links.push(`<a href="${mk(page - 1)}">${esc(t.prev)}</a>`)
    for (let i = 1; i <= totalPages; i++) {
      links.push(i === page ? `<strong>${i}</strong>` : `<a href="${mk(i)}">${i}</a>`)
    }
    if (page < totalPages) links.push(`<a href="${mk(page + 1)}">${esc(t.next)}</a>`)
    pager = `<nav class="cl-pager" aria-label="${esc(t.pages)}">${links.join('')}</nav>`
  }
  return `<article class="article changelog">`
    + `<nav class="crumbs"><a href="/${lang}/">${esc(t.home)}</a><a href="/${lang}/changelog">${esc(t.changelog)}</a><span>${esc(c.version)}</span></nav>`
    + `<h1>${esc(pickPair(c.title.en, c.title.zh, lang))}</h1>`
    + `<span class="cl-meta">${esc(modName(c.mod, lang))} · v${esc(c.version)} · ${esc(c.date)}${cnt ? ` · ${esc(t.changes(cnt))}` : ''}</span>`
    + `<p class="cl-sum">${esc(pickPair(c.summary.en, c.summary.zh, lang))}</p>`
    + pager
    + (body || `<p class="cl-empty">${esc(t.unchanged)}</p>`)
    + pager
    + `</article>`
}

async function notFound(env, origin, lang = 'zh') {
  const t = ui(lang)
  const tpl = await shell(env, origin)
  return html(fill(tpl, {
    lang, path: `/${lang}/`, title: `${t.notfound} - ${t.site}`,
    head: '<meta name="robots" content="noindex">',
    page: `<article class="article"><h1>${esc(t.notfound)}</h1><p><a href="/${lang}/">${esc(t.site)}</a></p></article>`,
  }), 404, { lang, cache: false })
}

// 预压缩静态文件返回
async function packedAsset(req, env, origin, assetPath, contentType, { brOnly = false, empty200 = false } = {}) {
  const acceptBr = /\bbr\b/.test(req.headers.get('Accept-Encoding') || '')
  const useBr = brOnly || acceptBr
  let asset = await env.ASSETS.fetch(new Request(`${origin}${assetPath}.${useBr ? 'br' : 'gz'}`))
  if (!asset.ok && !useBr) {
    asset = await env.ASSETS.fetch(new Request(`${origin}${assetPath}.br`))
    if (asset.ok) {
      return new Response(req.method === 'HEAD' ? null : asset.body, {
        encodeBody: 'manual',
        headers: headers({
          'Content-Type': contentType, 'Content-Encoding': 'br',
          'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*', Vary: 'Accept-Encoding',
        }),
      })
    }
  }
  if (!asset.ok) {
    if (empty200) {
      return new Response(new Uint8Array(0), {
        status: 200,
        headers: headers({ 'Content-Type': contentType, 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' }),
      })
    }
    return new Response('Not Found', { status: 404, headers: headers() })
  }
  return new Response(req.method === 'HEAD' ? null : asset.body, {
    encodeBody: 'manual',
    headers: headers({
      'Content-Type': contentType,
      'Content-Encoding': useBr ? 'br' : 'gzip',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
      Vary: 'Accept-Encoding',
    }),
  })
}

async function respond(req, env, ctx, make) {
  const cache = caches.default
  const key = new Request(`${req.url}${req.url.includes('?') ? '&' : '?'}__v=${BUILD.id}`)
  if (req.method === 'GET') {
    const hit = await cache.match(key)
    if (hit) return hit
  }
  const res = await make()
  if (req.method === 'GET' && res.status === 200) ctx.waitUntil(cache.put(key, res.clone()))
  return res
}

function quickPanelHtml(entry, id, lang) {
  const { meta, name, text } = entry
  const t = ui(lang)
  const cList = (lang === 'zh' ? meta.c?.zh : meta.c?.en) || []
  const crumbs = cList.length ? `<div class="crumbs">${cList.map(esc).join(' › ')}</div>` : ''
  const body = paras(text).map((p) => `<p>${renderRichText(p, lang, 'eu5')}</p>`).join('')
  const rows = (meta.f || []).map(([fk, target, enV, zhV]) => {
    const val = pickPair(enV, zhV, lang)
    const link = target ? `<a href="/${lang}/${target}">${esc(val)}</a>` : esc(val)
    return `<span class="qchip"><b>${esc(fieldLabel(fk, lang))}</b> ${link}</span>`
  }).join('')
  return `<div class="rel"><div class="rk">${esc(kindLabel('location', lang))}</div>`
    + `${crumbs}<h2><a href="${entryPath(lang, 'eu5', 'location', id)}">${esc(name)}</a></h2>`
    + (rows ? `<div class="qchips">${rows}</div>` : '')
    + `<div class="text">${body}</div>`
    + `<p><a href="${entryPath(lang, 'eu5', 'location', id)}">${esc(t.readMore)} →</a></p></div>`
}

async function handleMapPick(env, origin, url, lang) {
  const coords = pickCoordinates(url.searchParams)
  if (!coords) return new Response('Bad Request', { status: 400, headers: headers() })
  const id = await pickLocation(env.ASSETS, `${origin}${BUILD.data}`, coords)
  if (!id) return new Response(null, { status: 204, headers: headers({ 'Cache-Control': 'public, max-age=86400' }) })
  const entry = await entryData(env, origin, 'eu5', 'location', id, lang)
  if (!entry) return new Response(null, { status: 204, headers: headers() })
  return Response.json({ id, html: quickPanelHtml(entry, id, lang) }, { headers: headers({ 'Cache-Control': 'public, max-age=86400' }) })
}

async function handle(req, env, ctx) {
  const url = new URL(req.url)
  const { origin, pathname: path } = url

  // 1. 预压缩静态数据文件
  if (path.startsWith(`${BUILD.data}/`)) {
    const rel = path.slice(BUILD.data.length + 1)
    if (BUILD.packed.includes(rel)) {
      return packedAsset(req, env, origin, `${BUILD.data}/${rel}`, 'application/json; charset=utf-8')
    }
    if (SEARCH_RE.test(rel) || NAMES_RE.test(rel)) {
      return packedAsset(req, env, origin, `${BUILD.data}/${rel}`, 'application/json; charset=utf-8', { brOnly: true })
    }
    if (TILE_RE.test(rel)) {
      const gz = await env.ASSETS.fetch(new Request(`${origin}${BUILD.data}/${rel}.gz`))
      if (!gz.ok) return new Response(new Uint8Array(0), { status: 200, headers: headers({ 'Content-Type': 'application/vnd.mapbox-vector-tile', 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' }) })
      return new Response(req.method === 'HEAD' ? null : gz.body, {
        encodeBody: 'manual',
        headers: headers({ 'Content-Type': 'application/vnd.mapbox-vector-tile', 'Content-Encoding': 'gzip', 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*', Vary: 'Accept-Encoding' }),
      })
    }
  }
  if (GLYPH_RE.test(path)) {
    return packedAsset(req, env, origin, path, 'application/x-protobuf', { brOnly: true })
  }


  // 3. 根路径语言协商
  if (path === '/') {
    return new Response(null, {
      status: 302,
      headers: headers({ Location: `/${negotiateLang(req)}/`, Vary: 'Accept-Language, Cookie' }),
    })
  }

  const segs = path.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean)
  const lang = segs[0]
  if (!LANG_SET.has(lang)) return notFound(env, origin, negotiateLang(req))
  const parts = segs.slice(1)
  const t = ui(lang)

  if (parts[0] === '_map' && parts[1] === 'pick') return handleMapPick(env, origin, url, lang)

  // 4. /{lang}/eu5/... -> 301 到 /{lang}/...（保持 EU5 既有 URL 规范）
  if (parts[0] === 'eu5') {
    const rest = parts.slice(1).join('/')
    return Response.redirect(`${origin}/${lang}/${rest}`, 301)
  }

  // 5. EU5 首页（交互地图）
  if (parts.length === 0 || (parts[0] === 'map' && parts.length <= 3)) {
    return respond(req, env, ctx, async () => {
      const tpl = await shell(env, origin)
      const title = `${t.site}`
      return html(fill(tpl, {
        lang, game: 'eu5', path: `/${lang}/`, title, inline: true,
        head: headTags({
          lang, title, desc: t.siteDesc, path: `/${lang}/`,
          preload: [`${BUILD.data}/idx-map.json`, `${BUILD.data}/labels.json`],
        }),
        page: eu5HomeHtml(lang),
      }), 200, { lang })
    })
  }

  // 6. 全局更新日志（全部 6 款 Mod）
  if (parts[0] === 'changelog' && parts.length <= 3 && (parts.length === 1 || CL_ID_RE.test(parts[1])) && (parts.length < 3 || /^(?:[2-9]|[1-9]\d{1,2})$/.test(parts[2]))) {
    return respond(req, env, ctx, async () => {
      const tpl = await shell(env, origin)
      const list = await changelogIndex(env, origin)
      if (!list) return notFound(env, origin, lang)
      if (parts.length === 1) {
        const title = `${t.changelog} - ${t.site}`
        return html(fill(tpl, {
          lang, game: 'eu5', activeSection: 'changelog', path, title,
          head: headTags({ lang, title, desc: t.changelogDesc, path }),
          page: changelogListHtml(list, lang),
        }), 200, { lang })
      }
      const c = list.find((x) => x.id === parts[1])
      const clLang = lang === 'zh' ? 'zh' : 'en'
      const page = parts.length === 3 ? Number(parts[2]) : 1
      if (!c || page > (c.pages[clLang] || 1)) return notFound(env, origin, lang)
      const r = await env.ASSETS.fetch(new Request(`${origin}${BUILD.data}/changelog/${c.id}.${clLang}${page > 1 ? `.${page}` : ''}.html`))
      if (!r.ok) return notFound(env, origin, lang)
      const title = `${pickPair(c.title.en, c.title.zh, lang)} - ${modName(c.mod, lang)} ${c.version} - ${t.site}`
      return html(fill(tpl, {
        lang, game: c.game || 'eu5', activeSection: 'changelog', path, title,
        head: headTags({ lang, title, desc: summary(pickPair(c.summary.en, c.summary.zh, lang)), path }),
        page: changelogHtml(c, lang, page, await r.text()),
      }), 200, { lang })
    })
  }

  // 7. 判断属于哪款游戏：eu4 / ck3 / v3 有前缀，其余为 eu5
  let game = 'eu5'
  let sub = parts
  if (parts[0] === 'eu4' || parts[0] === 'ck3' || parts[0] === 'v3') {
    game = parts[0]
    sub = parts.slice(1)
  }

  // 7a. EU4 / CK3 / V3 门户页：/{lang}/{game}/
  if (game !== 'eu5' && sub.length === 0) {
    return respond(req, env, ctx, async () => {
      const portalData = await fetchJson(env, origin, `portal/${game}.json`)
      if (!portalData) return notFound(env, origin, lang)
      const tpl = await shell(env, origin)
      const gName = gameName(game, lang)
      const title = `${gName} - ${t.site}`
      const desc = t.portalLead(gName, BUILD.games[game].total, GAME_LANGS[game].length)
      return html(fill(tpl, {
        lang, game, path: gameHomePath(lang, game), title,
        head: headTags({ lang, game, title, desc, path: gameHomePath(lang, game) }),
        page: portalHtml(game, portalData, lang),
      }), 200, { lang })
    })
  }

  // 7b. 索引列表页：/{lang}/[game/]list/{kind}
  if (sub[0] === 'list') {
    if (sub.length === 1) return Response.redirect(`${origin}${listPath(lang, game, GAMES[game].defaultKind)}`, 301)
    const kind = sub[1]
    if (sub.length === 2 && GAMES[game].kinds.includes(kind) && BUILD.games[game].counts[kind]) {
      return respond(req, env, ctx, async () => {
        const eff = effectiveLang(game, lang)
        const r = await env.ASSETS.fetch(new Request(`${origin}${BUILD.data}/list/${game}/${kind}.${eff}.html`))
        if (!r.ok) return notFound(env, origin, lang)
        const kName = kindLabel(kind, lang)
        const gName = gameName(game, lang)
        const cnt = BUILD.games[game].counts[kind].toLocaleString('en-US')
        const title = `${kName} - ${gName} - ${t.site}`
        const desc = `${gName} · ${kName} (${cnt})`
        const kindTabs = GAMES[game].kinds
          .filter((k) => BUILD.games[game].counts[k])
          .map((k) => k === kind ? `<strong>${esc(kindLabel(k, lang))}</strong>` : `<a href="${listPath(lang, game, k)}">${esc(kindLabel(k, lang))}</a>`)
          .join('')
        const tpl = await shell(env, origin)
        return html(fill(tpl, {
          lang, game, activeSection: 'list', path, title,
          head: headTags({ lang, game, title, desc, path }),
          page: `<article class="article hub" data-list-game="${game}" data-list-kind="${kind}">`
            + `<nav class="crumbs"><a href="${gameHomePath(lang, game)}">${esc(gName)}</a><span>${esc(t.list)}</span></nav>`
            + `<h1>${esc(kName)} <span class="cnt-h">${cnt}</span></h1>`
            + (eff !== lang ? fallbackBannerHtml(game, lang) : '')
            + `<nav class="hub-kinds">${kindTabs}</nav>`
            + `<div id="table-slot">${await r.text()}</div>`
            + `</article>`,
        }), 200, { lang })
      })
    }
    return notFound(env, origin, lang)
  }

  // 7c. 条目 Markdown 版：/{lang}/[game/]{kind}/{id}.md
  if (sub.length === 2 && GAMES[game].kinds.includes(sub[0]) && sub[1].endsWith('.md')) {
    const kind = sub[0]
    const id = decodeURIComponent(sub[1].slice(0, -3))
    if (!ID_RE.test(id)) return notFound(env, origin, lang)
    return respond(req, env, ctx, async () => {
      const entry = await entryData(env, origin, game, kind, id, lang)
      if (!entry) return new Response('Not Found', { status: 404, headers: headers({ 'Content-Type': 'text/plain; charset=utf-8' }) })
      return new Response(articleMarkdown(entry, game, kind, id, lang), {
        headers: headers({
          'Content-Type': 'text/markdown; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
          'Content-Language': LANG_MAP[lang].bcp47,
          Link: `<${SITE}${entryPath(lang, game, kind, id)}>; rel="canonical"`,
          'X-Robots-Tag': 'noindex',
        }),
      })
    })
  }

  // 7d. 条目正文页：/{lang}/[game/]{kind}/{id}
  if (sub.length === 2 && GAMES[game].kinds.includes(sub[0])) {
    const kind = sub[0]
    const id = decodeURIComponent(sub[1])
    if (!ID_RE.test(id)) return notFound(env, origin, lang)
    return respond(req, env, ctx, async () => {
      const entry = await entryData(env, origin, game, kind, id, lang)
      if (!entry) return notFound(env, origin, lang)
      const desc = summary(paras(entry.text)[0] || '')
      const title = `${entry.name} - ${gameName(game, lang)} ${kindLabel(kind, lang)} - ${t.site}`
      const fullUrl = `${SITE}${entryPath(lang, game, kind, id)}`
      const tpl = await shell(env, origin)
      return html(fill(tpl, {
        lang, game, path, title,
        head: headTags({
          lang, game, title, desc, path,
          ld: articleJsonLd(entry, game, kind, id, lang, fullUrl, desc),
          md: `${entryPath(lang, game, kind, id)}.md`,
        }),
        page: articleHtml(entry, game, kind, id, lang),
      }), 200, { lang })
    })
  }

  return notFound(env, origin, lang)
}

function withNonce(res) {
  if (!(res.headers.get('Content-Type') || '').startsWith('text/html')) return res
  const out = new Response(res.body, res)
  out.headers.set('Content-Security-Policy', csp(newNonce()))
  return out
}

export default {
  async fetch(req, env, ctx) {
    return withNonce(await handle(req, env, ctx))
  },
}
