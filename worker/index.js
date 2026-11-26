// eu5.wangyufeng.org 的边缘程序：
//  - 根路径按 Cookie / 浏览器语言跳到 /zh/ 或 /en/
//  - /{lang}/{kind}/{id} 服务器端渲染条目页（完整正文、元信息、JSON-LD），搜索引擎和 AI 不执行脚本也能读到
//  - 其余页面（首页、地图、条目索引）返回带首屏内容的前端外壳
//  - 统一加安全响应头；渲染结果按构建号放进边缘缓存
// 静态文件（/assets、/data、/fonts、/glyphs、站点地图等）由静态资源层直接返回，不经过这里。
import { BUILD } from './build-info.js'
import { MAX_TILE_ZOOM } from '../web/src/map-data.js'
import { pickCoordinates, pickLocation } from './map-pick.js'

const SITE = 'https://eu5.wangyufeng.org'
const LANGS = ['zh', 'en']
const ID_RE = /^[A-Za-z0-9_-]{1,100}$/
const TILE_RE = /^tiles\/(\d)\/(\d{1,2})\/(\d{1,2})\.pbf$/
const GLYPH_RE = /^\/glyphs\/[A-Za-z0-9% _-]+\/\d+-\d+\.pbf$/
const KINDS = {
  location: ['地块', 'Locations'], character: ['人物', 'Characters'], country: ['国家', 'Countries'],
  dynasty: ['王朝', 'Dynasties'], culture: ['文化', 'Cultures'], culture_group: ['文化组', 'Culture groups'],
  language: ['语言', 'Languages'], language_family: ['语族', 'Language families'], religion: ['宗教', 'Religions'],
  religion_group: ['宗教组', 'Religion groups'], religious_school: ['教派学派', 'Religious schools'],
  religious_aspect: ['宗教教义', 'Religious aspects'], god: ['神祇', 'Gods'], holy_site: ['圣地', 'Holy sites'],
  chivalric_order: ['骑士团', 'Chivalric orders'],
}
// 单条目标题里的类名（单数）
const SINGULAR = {
  location: 'Location', character: 'Character', country: 'Country', dynasty: 'Dynasty', culture: 'Culture',
  culture_group: 'Culture Group', language: 'Language', language_family: 'Language Family', religion: 'Religion',
  religion_group: 'Religion Group', religious_school: 'Religious School', religious_aspect: 'Religious Aspect',
  god: 'God', holy_site: 'Holy Site', chivalric_order: 'Chivalric Order',
}
const GAME = { '@type': 'VideoGame', name: 'Europa Universalis V', alternateName: ['EU5', '欧陆风云5'], publisher: { '@type': 'Organization', name: 'Paradox Interactive' } }
const AUTHOR = { '@type': 'Person', name: 'H2O (Wang Yufeng)', url: 'https://wangyufeng.org/' }
const T = {
  zh: {
    title: 'H2O 的 EU5 mod 工坊', other: 'English', list: '条目索引', random: '随机条目', search: '搜索条目',
    sources: '参考资料', from: '出自模组', onMap: '在地图上查看', community: '社区贡献', notfound: '没有找到这个条目',
    map: '地图', mapLoading: '正在载入地图', mapDetails: '详细图层加载中', mapDetailError: '详细图层暂时无法载入',
    mapFinding: '正在查询地块', mapEmpty: '这里没有地块', mapPickError: '查询失败，点击地块可重试',
    zoomIn: '放大地图', zoomOut: '缩小地图', coast: '海岸线：Natural Earth',
    desc: '《欧陆风云5》三个描述模组的全部条目：地块、历史人物、国家、文化、宗教、王朝等，中英双语，每篇附参考资料。',
    lead: (n) => `这里收录 H2O 为《欧陆风云5》制作的三个描述模组的全部 ${n.toLocaleString()} 篇条目。地图上点选任意地块，可以看到模组里与它相关的地块、国家、文化和宗教介绍。`,
    workshop: '创意工坊页面', locale: 'zh_CN', htmlLang: 'zh-Hans', game: '欧陆风云5', home: '首页',
    listDesc: (k, n) => `《欧陆风云5》模组中全部 ${n} 个${k}条目的索引，中英双语，每篇附参考资料。`,
    listLocDesc: (n) => `《欧陆风云5》全部 ${n} 个地块的描述条目，按大洲、地区和省份排列，中英双语。`,
    changelog: '更新日志', changelogDesc: '三个描述模组每次更新改了哪些条目、改了什么，逐条对比。',
    changes: (n) => `${n.toLocaleString('en-US')} 个条目`, unchanged: '这一版没有改动中文正文。', pages: '分页', prev: '上一页', next: '下一页',
  },
  en: {
    title: "H2O's EU5 Mod Workshop", other: '中文', list: 'Index', random: 'Random entry', search: 'Search entries',
    sources: 'References', from: 'From the mod', onMap: 'View on map', community: 'Community', notfound: 'No such entry',
    map: 'Map', mapLoading: 'Loading map', mapDetails: 'Loading detailed layers', mapDetailError: 'Detailed layers are unavailable',
    mapFinding: 'Looking up location', mapEmpty: 'No location here', mapPickError: 'Lookup failed. Select a location to retry.',
    zoomIn: 'Zoom in', zoomOut: 'Zoom out', coast: 'Coastlines: Natural Earth',
    desc: 'Every entry from three Europa Universalis V description mods: locations, historical characters, countries, cultures, religions, dynasties and more, in English and Chinese, each with its sources.',
    lead: (n) => `All ${n.toLocaleString()} entries from H2O's three description mods for Europa Universalis V. Pick any location on the map to see every entry the mods have about it: the location, its country, culture and religion.`,
    workshop: 'Workshop page', locale: 'en_US', htmlLang: 'en', game: 'Europa Universalis V', home: 'Home',
    listDesc: (k, n) => `All ${n} entries under ${k} from the Europa Universalis V description mods, in English and Chinese, each with its sources.`,
    listLocDesc: (n) => `All ${n} Europa Universalis V location descriptions, arranged by continent, region and province, in English and Chinese.`,
    changelog: 'Changelog', changelogDesc: 'What each update of the three description mods changed, entry by entry.',
    changes: (n) => `${n.toLocaleString('en-US')} entries`, unchanged: 'No change to the English text in this version.', pages: 'Pages', prev: 'Previous', next: 'Next',
  },
}
const MODS = {
  3830305546: { zh: '所有地块的描述', en: 'Descriptions for Every Tile', kinds: ['location'] },
  3833397845: { zh: '所有历史人物的描述', en: 'Descriptions for Every Historical Character', kinds: ['character'] },
  3838927963: { zh: '描述扩展：国家、文化、王朝及更多', en: 'Descriptions Expanded: Countries, Cultures, Dynasties & More',
    kinds: ['country', 'dynasty', 'culture', 'culture_group', 'language', 'language_family', 'religion', 'religion_group',
      'religious_school', 'religious_aspect', 'god', 'holy_site', 'chivalric_order'] },
}

// 内容安全策略：脚本只允许本站；样式允许内联（色块等 style 属性）；地图用 blob: 起 Web Worker
// Cloudflare 会在页面里注入访问统计（static.cloudflareinsights.com）和机器人检测的内联脚本，
// 内联脚本靠每次响应新生成的 nonce 放行，其余脚本只允许本站
const csp = (nonce) => [
  "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'sha256-${BUILD.map.integrity}' https://static.cloudflareinsights.com`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self' https://cloudflareinsights.com", "worker-src 'self' blob:",
  "child-src blob:", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'", 'upgrade-insecure-requests',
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

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const pick = (p, lang) => (p ? p[lang] || p.en || p.zh || '' : '')
const other = (lang) => (lang === 'zh' ? 'en' : 'zh')
const paras = (s) => String(s || '').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)

function fnv(s) {
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(s)) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return h
}

function headers(extra = {}) {
  return { ...SECURITY, ...extra }
}

function negotiate(req) {
  const cookie = req.headers.get('Cookie') || ''
  const m = cookie.match(/(?:^|;\s*)lang=(zh|en)/)
  let lang = m?.[1]
  if (!lang) {
    const al = (req.headers.get('Accept-Language') || '').toLowerCase()
    const prefs = al.split(',').map((p) => {
      const [tag, ...params] = p.trim().split(';')
      const q = params.find((x) => x.trim().startsWith('q='))
      return [tag.trim(), q ? parseFloat(q.split('=')[1]) || 0 : 1]
    }).filter(([tag]) => tag).sort((a, b) => b[1] - a[1])
    const first = prefs.find(([tag]) => tag.startsWith('zh') || tag.startsWith('en'))
    lang = first?.[0].startsWith('zh') ? 'zh' : 'en'
  }
  return new Response(null, {
    status: 302,
    headers: headers({ Location: `/${lang}/`, 'Cache-Control': 'private, no-store', Vary: 'Accept-Language, Cookie' }),
  })
}

let shellText = null
async function shell(env, origin) {
  if (!shellText) shellText = await (await env.ASSETS.fetch(new Request(`${origin}/shell.html`))).text()
  return shellText
}
const pageCache = new Map()
async function pageData(env, origin, kind, id) {
  const n = BUILD.shards[kind]
  if (!n) return null
  const key = `${kind}/${String(fnv(id) % n).padStart(3, '0')}`
  if (!pageCache.has(key)) {
    const r = await env.ASSETS.fetch(new Request(`${origin}${BUILD.data}/p/${key}.json`))
    if (!r.ok) return null
    if (pageCache.size > 40) pageCache.delete(pageCache.keys().next().value)
    pageCache.set(key, await r.json())
  }
  return pageCache.get(key)[id] || null
}

// ---------- 页面片段 ----------
function linkVal(v, lang) {
  const [name, path] = v
  if (!path) return esc(pick(name, lang))
  if (path.startsWith('https://')) return `<a href="${esc(path)}" rel="noopener" target="_blank">${esc(pick(name, lang))}</a>`
  return `<a href="/${lang}/${esc(path)}">${esc(pick(name, lang))}</a>`
}

function articleHtml(p, kind, id, lang) {
  const t = T[lang]
  const name = pick(p.n, lang)
  const alt = pick(p.n, other(lang))
  const mod = MODS[p.m]
  const crumbs = p.c ? p.c[lang] : [KINDS[kind][lang === 'zh' ? 0 : 1]]
  const rows = [[lang === 'zh' ? '英文名' : 'Chinese name', alt && alt !== name ? esc(alt) : ''],
    ...p.f.map(([label, v]) => [pick({ zh: label[0], en: label[1] }, lang), linkVal(v, lang)])].filter(([, v]) => v)
  // 关联条目超过 60 个（大国的领地等）默认折叠，链接仍在页面里
  const rel = p.r.map(([label, items]) => {
    const h = esc(lang === 'zh' ? label[0] : label[1])
    const list = `<ul class="cols">${items.map((v) => `<li>${linkVal(v, lang)}</li>`).join('')}</ul>`
    return items.length > 60 ? `<details class="rel-more"><summary><h2>${h}<span class="n">${items.length.toLocaleString('en-US')}</span></h2></summary>${list}</details>` : `<h2>${h}</h2>${list}`
  }).join('')
  const credits = p.cr?.length ? `<h2>${esc(t.community)}</h2><ul class="plain">${p.cr.map((c) =>
    `<li><a href="${esc(c.url)}" rel="noopener" target="_blank">${esc(c.name)}</a>（${esc(pick(c.platform, lang))}，${esc(c.version)}）：${esc(pick(c.text, lang))}</li>`).join('')}</ul>` : ''
  const refs = p.s.length ? `<h2>${esc(t.sources)}</h2><ol class="refs">${p.s.map((u) => {
    let label = u
    try { label = decodeURI(u).replace(/^https?:\/\//, '') } catch { /* 保留原样 */ }
    return `<li><a href="${esc(u)}" rel="noopener nofollow" target="_blank">${esc(label)}</a></li>`
  }).join('')}</ol>` : ''
  const geoAttr = kind === 'location' && p.geo ? ` data-geo="${p.geo[1]},${p.geo[0]}"` : ''
  const mapSlot = kind === 'chivalric_order' || kind === 'language_family' ? '' : `<div class="slot" id="slot-ib"${geoAttr}></div>`
  const onMapLink = kind === 'location' && p.geo ? `<a class="ib-link" href="/${lang}/map/${esc(id)}">${esc(t.onMap)} →</a>` : ''
  return `<article class="article" data-ssr="${esc(kind)}:${esc(id)}">
      <nav class="crumbs" aria-label="breadcrumb">${p.c ? crumbs.map((c) => `<span>${esc(c)}</span>`).join('') : `<a href="/${lang}/list/${esc(kind)}">${esc(crumbs[0])}</a>`}</nav>
      <h1>${esc(name)}</h1>
      <div class="art">
        <aside class="infobox">
          <div class="ib-title">${esc(name)}</div>
          ${mapSlot}
          <table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join('')}</table>
          ${onMapLink}
          <div class="ib-mod">${esc(t.from)}<br><a href="https://steamcommunity.com/sharedfiles/filedetails/?id=${p.m}" rel="noopener" target="_blank">${esc(pick(mod, lang))}</a></div>
        </aside>
        <div class="text">${paras(pick(p.t, lang)).map((x) => `<p>${esc(x)}</p>`).join('')}</div>
      </div>
      ${rel}${credits}${refs}
    </article>`
}

function jsonLd(p, kind, id, lang, url, desc) {
  const name = pick(p.n, lang)
  const text = paras(pick(p.t, lang)).join('\n\n')
  const about = {
    '@type': kind === 'location' ? 'Place' : kind === 'character' ? 'Person' : kind === 'country' ? 'Country' : 'Thing',
    name, alternateName: pick(p.n, other(lang)),
    ...(kind === 'location' && p.geo ? { geo: { '@type': 'GeoCoordinates', latitude: p.geo[0], longitude: p.geo[1] } } : {}),
    ...(p.wd ? { sameAs: `https://www.wikidata.org/wiki/${p.wd}` } : {}),
  }
  const kindName = KINDS[kind][lang === 'zh' ? 0 : 1]
  return {
    '@context': 'https://schema.org',
    '@graph': [{
      '@type': 'Article',
      headline: name,
      description: desc,
      image: `${SITE}/og.jpg`,
      inLanguage: T[lang].htmlLang,
      url,
      mainEntityOfPage: url,
      articleSection: kindName,
      articleBody: text,
      about,
      mentions: GAME,
      citation: p.s,
      license: 'https://creativecommons.org/licenses/by-sa/4.0/',
      author: AUTHOR,
      isPartOf: { '@type': 'WebSite', name: T[lang].title, url: `${SITE}/${lang}/` },
      publisher: AUTHOR,
    }, {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: T[lang].title, item: `${SITE}/${lang}/` },
        { '@type': 'ListItem', position: 2, name: kindName, item: `${SITE}/${lang}/list/${kind}` },
        { '@type': 'ListItem', position: 3, name, item: url },
      ],
    }],
  }
}

// 第一段正文截成摘要：优先在句末断开，其次词边界，不在词中间切
function summary(text, max = 155) {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const end = Math.max(...['。', '. ', '！', '？', '! ', '? '].map((m) => cut.lastIndexOf(m)))
  if (end > max * 0.5) return cut.slice(0, end + 1).trim()
  const sp = cut.lastIndexOf(' ')
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,，;；:：、\s]+$/, '') + '…'
}

// 条目的 Markdown 版本：给 AI 工具和不跑脚本的读者直接取正文、信息框和来源
function markdown(p, kind, id, lang) {
  const t = T[lang]
  const name = pick(p.n, lang)
  const alt = pick(p.n, other(lang))
  const val = (v) => {
    const [n, path] = v
    const label = pick(n, lang)
    if (!path) return label
    return `[${label}](${path.startsWith('https://') ? path : `${SITE}/${lang}/${path}`})`
  }
  const lines = [`# ${name}`, '']
  if (alt && alt !== name) lines.push(`${lang === 'zh' ? '英文名' : 'Chinese name'}: ${alt}`)
  lines.push(`${lang === 'zh' ? '类型' : 'Kind'}: ${t.game} ${lang === 'zh' ? KINDS[kind][0] : SINGULAR[kind]}`)
  if (p.c) lines.push(`${lang === 'zh' ? '位置' : 'Region'}: ${p.c[lang].join(' / ')}`)
  for (const [label, v] of p.f) lines.push(`${pick({ zh: label[0], en: label[1] }, lang)}: ${val(v)}`)
  if (kind === 'location' && p.geo) lines.push(`${lang === 'zh' ? '坐标' : 'Coordinates'}: ${p.geo[0]}, ${p.geo[1]}`)
  lines.push('', ...paras(pick(p.t, lang)).flatMap((x) => [x, '']))
  for (const [label, items] of p.r) lines.push(`## ${lang === 'zh' ? label[0] : label[1]}`, '', ...items.map((v) => `- ${val(v)}`), '')
  if (p.s.length) lines.push(`## ${t.sources}`, '', ...p.s.map((u, i) => `${i + 1}. ${u}`), '')
  lines.push('---', `${lang === 'zh' ? '原文' : 'Source page'}: ${SITE}/${lang}/${kind}/${id}`,
    `${t.from}: ${pick(MODS[p.m], lang)} (https://steamcommunity.com/sharedfiles/filedetails/?id=${p.m})`,
    `${lang === 'zh' ? '许可' : 'License'}: CC BY-SA 4.0`)
  return lines.join('\n') + '\n'
}

function headTags({ lang, title, desc, path, canonical, noindex, ld, md }) {
  const t = T[lang]
  const url = `${SITE}${canonical ?? path}`
  const otherCanonical = (canonical ?? path).replace(/^\/(zh|en)/, `/${other(lang)}`)
  return [
    `<meta name="description" content="${esc(desc)}">`,
    noindex ? '<meta name="robots" content="noindex, follow">' : '',
    `<link rel="canonical" href="${esc(url)}">`,
    `<link rel="alternate" hreflang="${T[lang].htmlLang}" href="${esc(url)}">`,
    `<link rel="alternate" hreflang="${T[other(lang)].htmlLang}" href="${esc(SITE + otherCanonical)}">`,
    `<link rel="alternate" hreflang="x-default" href="${esc(SITE + (canonical ?? path).replace(/^\/(zh|en)/, '/en'))}">`,
    '<link rel="license" href="https://creativecommons.org/licenses/by-sa/4.0/">',
    `<meta property="og:type" content="${ld ? 'article' : 'website'}">`,
    `<meta property="og:site_name" content="${esc(t.title)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:locale" content="${t.locale}">`,
    `<meta property="og:image" content="${SITE}/og.jpg">`,
    '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : '',
    md ? `<link rel="alternate" type="text/markdown" href="${esc(SITE + md)}">` : '',
    `<link rel="alternate" type="text/plain" href="${SITE}/llms.txt" title="llms.txt">`,
  ].filter(Boolean).join('\n  ')
}

function fill(tpl, { lang, path, title, head, page, pageClass = 'page' }) {
  const t = T[lang]
  const otherPath = path.replace(/^\/(zh|en)/, `/${other(lang)}`)
  const isMap = pageClass.includes('mappage')
  if (isMap) {
    tpl = tpl.replace(BUILD.map.appTag, '').replace(BUILD.map.sheetTag, () => `<style>${BUILD.map.css}</style>`)
      .replace('</body>', () => `<script>${BUILD.map.startup}</script></body>`)
  }
  const isList = pageClass.includes('listpage')
  const listKind = isList ? path.split('/')[3] || 'location' : ''
  const preloadFiles = isList ? (listKind === 'location' ? ['idx-map.json'] : ['idx-map.json', 'idx-rest.json']) : []
  const modPreloads = !isMap && page.includes('data-geo=') ? (BUILD.map.preloads || []).map((href) => `<link rel="modulepreload" href="${href}">`) : []
  const preloads = [
    ...preloadFiles.map((f) => `<link rel="preload" href="${BUILD.data}/${f}" as="fetch" crossorigin>`),
    ...modPreloads,
  ].join('\n  ')
  const mapAttrs = isMap
    ? ` data-app="${esc(BUILD.map.app)}" data-preload="${esc((BUILD.map.preloads || []).join(','))}"${BUILD.map.mapCss ? ` data-mapcss="${esc(BUILD.map.mapCss)}"` : ''}`
    : ''
  return tpl
    .replace('<html lang="zh-CN">', `<html lang="${t.htmlLang}" data-lang="${lang}" data-data="${BUILD.data}"${mapAttrs}>`)
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>\n  ${preloads}\n  ${head}`)
    .replace('<a id="brand" href="/"></a>', `<a id="brand" href="/${lang}/">${esc(t.title)}</a>`)
    .replace('<nav id="nav"></nav>', `<nav id="nav"><a href="/${lang}/list/location" data-nav="list">${esc(t.list)}</a><a href="/${lang}/random" data-nav="random" id="rand">${esc(t.random)}</a><a href="/${lang}/changelog" data-nav="changelog">${esc(t.changelog)}</a></nav>`)
    .replace('<input id="q" type="search"', `<input id="q" type="search" placeholder="${esc(t.search)}" aria-label="${esc(t.search)}"`)
    .replace('<a id="lang" href="/"></a>', `<a id="lang" href="${esc(otherPath)}" hreflang="${T[other(lang)].htmlLang}" lang="${T[other(lang)].htmlLang}">${esc(t.other)}</a>`)
    .replace('<main id="page" class="page"></main>', `<main id="page" class="${pageClass}">${page}</main>`)
}

// ---------- 更新日志 ----------
// 构建时（build/changelog.py）已把每个版本的逐条对比渲染成 HTML 分页，这里只套外壳，避免大版本占用 CPU
const CL_ID_RE = /^[0-9a-z.-]{1,80}$/
let clIndex = null
async function changelogIndex(env, origin) {
  if (!clIndex) {
    const r = await env.ASSETS.fetch(new Request(`${origin}${BUILD.data}/changelog/index.json`))
    if (!r.ok) return null
    clIndex = await r.json()
  }
  return clIndex
}
function clDate(d, lang) {
  const [y, m, day] = d.split('-').map(Number)
  return lang === 'zh' ? `${y}年${m}月${day}日` : new Date(Date.UTC(y, m - 1, day)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}
function changelogListHtml(list, lang) {
  const t = T[lang]
  const mods = Object.keys(MODS).filter((m) => list.some((c) => c.mod === m))
  return `<article class="article changelog" data-changelog><nav class="crumbs" aria-label="breadcrumb"><a href="/${lang}/">${esc(t.home)}</a><span>${esc(t.changelog)}</span></nav><h1>${esc(t.changelog)}</h1>
    ${mods.map((m) => `<h2>${esc(pick(MODS[m], lang))}</h2><ol class="cl-list">${list.filter((c) => c.mod === m).map((c) =>
      `<li><a href="/${lang}/changelog/${esc(c.id)}"><span class="cl-ver">${esc(c.version)}</span>${esc(pick(c.title, lang))}</a><span class="cl-meta">${esc(clDate(c.date, lang))}${c.count[lang] ? ` · ${esc(t.changes(c.count[lang]))}` : ''}</span><p>${esc(pick(c.summary, lang))}</p></li>`).join('')}</ol>`).join('')}</article>`
}
function clPager(c, lang, page) {
  const n = c.pages[lang]
  if (n < 2) return ''
  const t = T[lang]
  const href = (k) => `/${lang}/changelog/${esc(c.id)}${k > 1 ? `/${k}` : ''}`
  const nums = Array.from({ length: n }, (_, i) => i + 1).map((k) => (k === page ? `<strong>${k}</strong>` : `<a href="${href(k)}">${k}</a>`)).join('')
  return `<nav class="cl-pager" aria-label="${esc(t.pages)}">${page > 1 ? `<a href="${href(page - 1)}">${esc(t.prev)}</a>` : ''}${nums}${page < n ? `<a href="${href(page + 1)}">${esc(t.next)}</a>` : ''}</nav>`
}
function changelogHtml(c, lang, page, body) {
  const t = T[lang]
  const empty = c.count[lang] ? '' : `<p class="cl-empty">${esc(t.unchanged)}</p>`
  return `<article class="article changelog" data-changelog><nav class="crumbs" aria-label="breadcrumb"><a href="/${lang}/">${esc(t.home)}</a><a href="/${lang}/changelog">${esc(t.changelog)}</a><span>${esc(c.version)}</span></nav>
    <h1>${esc(pick(c.title, lang))}</h1><p class="cl-meta">${esc(pick(MODS[c.mod], lang))} ${esc(c.version)} · ${esc(clDate(c.date, lang))}${c.count[lang] ? ` · ${esc(t.changes(c.count[lang]))}` : ''}</p><p class="cl-sum">${esc(pick(c.summary, lang))}</p>${empty}${clPager(c, lang, page)}${body}${clPager(c, lang, page)}</article>`
}

let communityData = null
async function homeHtml(env, origin, lang) {
  const t = T[lang]
  if (!communityData) communityData = await (await env.ASSETS.fetch(new Request(`${origin}${BUILD.data}/community.json`))).json()
  const comm = communityData
  const mods = Object.entries(MODS).map(([item, m]) => `<section class="portal"><h2>${esc(pick(m, lang))}</h2><ul>${m.kinds.filter((k) => BUILD.kinds[k]).map((k) =>
    `<li><a href="/${lang}/list/${k}">${esc(KINDS[k][lang === 'zh' ? 0 : 1])}</a><span>${BUILD.kinds[k].toLocaleString('en-US')}</span></li>`).join('')}</ul><a class="ext" href="https://steamcommunity.com/sharedfiles/filedetails/?id=${item}" rel="noopener" target="_blank">${esc(t.workshop)} ↗</a></section>`).join('')
  const community = `<section class="portal community"><h2>${esc(t.community)}</h2>${comm.map((who) => `<div class="who"><div class="wn"><a href="${esc(who.url)}" rel="noopener" target="_blank">${esc(who.name)}</a><span class="plat">${esc(pick(who.platform, lang))}</span></div><ul>${who.items.map((it) =>
    `<li><span class="ver">${esc(it.version)}</span><span>${esc(lang === 'zh' ? it.zh : it.en)}</span></li>`).join('')}</ul></div>`).join('')}</section>`
  const intro = `<h1 class="home-title">${esc(t.title)}</h1><p class="lead">${esc(t.lead(Object.values(BUILD.kinds).reduce((a, b) => a + b, 0)))}</p>`
  return mapHtml(intro + mods + community, lang)
}

function mapHtml(panel, lang, id = '', geo = null) {
  const t = T[lang]
  const initial = id && geo ? ` data-location="${esc(id)}" data-lon="${geo[1]}" data-lat="${geo[0]}"` : ''
  const preview = `<div class="map-preview" role="region" aria-label="${t.map}" tabindex="0" style="--world:url(data:image/webp;base64,${BUILD.map.image})"${initial}
    data-details="${t.mapDetails}" data-detail-error="${t.mapDetailError}" data-finding="${t.mapFinding}" data-empty="${t.mapEmpty}" data-pick-error="${t.mapPickError}">
    <div class="preview-zoom"><button type="button" data-zoom="1" aria-label="${t.zoomIn}">+</button><button type="button" data-zoom="-1" aria-label="${t.zoomOut}">−</button></div>
    <span class="preview-pin" aria-hidden="true" hidden></span><span class="preview-credit">${t.coast}</span></div>`
  return `<aside class="inspector"><div id="insp"${id ? ` data-location="${esc(id)}"` : ''}>${panel}</div></aside><div class="mapcol"><div class="slot" id="slot-map">${preview}<div class="map-status" role="status">${t.mapLoading}</div></div></div>`
}

function mapPanel(p, lang, id) {
  const crumbs = p.c?.[lang] || []
  return `<div class="crumbs">${crumbs.map((c) => `<span>${esc(c)}</span>`).join('')}</div>
    <h2 class="it"><a href="/${lang}/location/${esc(id)}">${esc(pick(p.n, lang))}</a></h2>
    <div class="ia">${esc(pick(p.n, other(lang)))}</div>
    <div class="ix">${paras(pick(p.t, lang)).map((text) => `<p>${esc(text)}</p>`).join('')}</div>`
}

async function respond(req, env, ctx, build) {
  const url = new URL(req.url)
  const cache = caches.default
  const key = new Request(`${url.origin}${url.pathname}?__b=${BUILD.id}`)
  const hit = await cache.match(key)
  if (hit) {
    // 边缘缓存存一天；给浏览器只缓存 5 分钟，发版后很快能看到新内容
    const res = new Response(hit.body, hit)
    res.headers.set('Cache-Control', 'public, max-age=300')
    return res
  }
  const res = await build()
  if (res.status === 200) {
    const stored = new Response(res.clone().body, res)
    stored.headers.set('Cache-Control', 'public, max-age=86400')
    ctx.waitUntil(cache.put(key, stored))
  }
  return res
}

function html(body, status = 200, extra = {}) {
  return new Response(body, {
    status,
    headers: headers({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'Content-Language': extra.lang === 'zh' ? 'zh-Hans' : 'en', ...extra.headers }),
  })
}

async function notFound(env, origin, lang = 'zh') {
  const t = T[lang]
  const tpl = await shell(env, origin)
  const path = `/${lang}/`
  return html(fill(tpl, {
    lang, path, title: `${t.notfound} - ${t.title}`,
    head: '<meta name="robots" content="noindex">',
    page: `<article class="article"><h1>${esc(t.notfound)}</h1><p><a href="/${lang}/">${esc(t.title)}</a></p></article>`,
  }), 404, { lang })
}

// 预压缩静态文件（scripts/finalize.mjs）：按浏览器支持选 br 或 gz，原样带 Content-Encoding 返回
async function packedAsset(req, env, origin, assetPath, contentType) {
  const br = /\bbr\b/.test(req.headers.get('Accept-Encoding') || '')
  const enc = br ? 'br' : 'gzip'
  const asset = await env.ASSETS.fetch(new Request(`${origin}${assetPath}.${br ? 'br' : 'gz'}`))
  if (!asset.ok) return new Response('Not Found', { status: 404, headers: headers() })
  return new Response(req.method === 'HEAD' ? null : asset.body, {
    encodeBody: 'manual',
    headers: headers({
      'Content-Type': contentType,
      'Content-Encoding': enc,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
      Vary: 'Accept-Encoding',
    }),
  })
}
const packed = (req, env, origin, name) => packedAsset(req, env, origin, `${BUILD.data}/${name}`,
  name.endsWith('.pbf') ? 'application/vnd.mapbox-vector-tile' : 'application/json; charset=utf-8')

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

async function handle(req, env, ctx) {
  {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: headers({ Allow: 'GET, HEAD' }) })
    }
    const url = new URL(req.url)
    const origin = url.origin
    const path = url.pathname
    if (path === '/') return negotiate(req)
    if (GLYPH_RE.test(path)) return packedAsset(req, env, origin, path, 'application/x-protobuf')
    if (path.startsWith(`${BUILD.data}/`)) {
      const name = path.slice(BUILD.data.length + 1)
      if (BUILD.packed.includes(name)) return packed(req, env, origin, name)
      const tile = name.match(TILE_RE)
      if (tile && Number(tile[1]) <= MAX_TILE_ZOOM) return packed(req, env, origin, name)
    }
    const m = path.match(/^\/(zh|en)(\/.*)?$/)
    if (!m) return notFound(env, origin, 'en')
    const lang = m[1]
    const rest = m[2] || ''
    if (rest === '') return Response.redirect(`${origin}/${lang}/`, 301)
    if (rest.length > 1 && rest.endsWith('/')) return Response.redirect(`${origin}/${lang}${rest.replace(/\/+$/, '')}`, 301)
    const t = T[lang]
    const parts = rest.split('/').slice(1).map((x) => { try { return decodeURIComponent(x) } catch { return '\u0000' } })

    if (rest === '/_map/pick') {
      const point = pickCoordinates(url.searchParams)
      if (!point) return new Response('Invalid map coordinates', { status: 400, headers: headers({ 'Cache-Control': 'no-store' }) })
      const cache = caches.default
      const key = new Request(`${origin}/${lang}/_map/pick?x=${point[0]}&y=${point[1]}&__b=${BUILD.id}`)
      const hit = await cache.match(key)
      if (hit) return new Response(hit.body, hit)
      const id = await pickLocation(env.ASSETS, origin + BUILD.data, point)
      const p = id && await pageData(env, origin, 'location', id)
      const cacheHdrs = headers({ 'Cache-Control': 'public, max-age=86400' })
      const res = p ? Response.json({ id, html: mapPanel(p, lang, id) }, { headers: cacheHdrs }) : new Response(null, { status: 204, headers: cacheHdrs })
      ctx.waitUntil(cache.put(key, res.clone()))
      return res
    }

    // 首页（地图）
    if (rest === '/') {
      return respond(req, env, ctx, async () => {
        const tpl = await shell(env, origin)
        return html(fill(tpl, {
          lang, path, title: t.title, pageClass: 'page mappage',
          head: headTags({ lang, title: t.title, desc: t.desc, path }) +
            `\n  <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: t.title, url: `${SITE}/${lang}/`, inLanguage: t.htmlLang, description: t.desc, about: GAME, author: AUTHOR, license: 'https://creativecommons.org/licenses/by-sa/4.0/' })}</script>`,
          page: await homeHtml(env, origin, lang),
        }), 200, { lang })
      })
    }
    // 随机条目由前端处理；无脚本时回到首页
    if (rest === '/random') return Response.redirect(`${origin}/${lang}/`, 302)

    // 地图选中某地块：前端外壳，不进索引（规范链接指向条目页）
    if (parts[0] === 'map' && parts.length === 2 && ID_RE.test(parts[1])) {
      return respond(req, env, ctx, async () => {
        const tpl = await shell(env, origin)
        const [, id] = parts
        const p = await pageData(env, origin, 'location', id)
        if (!p) return notFound(env, origin, lang)
        return html(fill(tpl, {
          lang, path, title: t.title, pageClass: 'page mappage',
          head: headTags({ lang, title: t.title, desc: t.desc, path, canonical: `/${lang}/location/${id}`, noindex: true }),
          page: mapHtml(mapPanel(p, lang, id), lang, id, p.geo),
        }), 200, { lang })
      })
    }

    // 条目索引：服务器端给出全部条目链接（构建时预生成），前端再换成可筛选的表格
    if (parts[0] === 'list' && parts.length === 2 && KINDS[parts[1]] && BUILD.kinds[parts[1]]) {
      const kind = parts[1]
      return respond(req, env, ctx, async () => {
        const r = await env.ASSETS.fetch(new Request(`${origin}${BUILD.data}/p/list/${kind}.${lang}.html`))
        if (!r.ok) return notFound(env, origin, lang)
        const kindName = KINDS[kind][lang === 'zh' ? 0 : 1]
        const n = BUILD.kinds[kind].toLocaleString('en-US')
        const title = `${kindName} - ${t.list} - ${t.title}`
        const desc = kind === 'location' ? t.listLocDesc(n) : t.listDesc(kindName, n)
        const ld = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description: desc, url: `${SITE}${path}`, inLanguage: t.htmlLang, about: GAME,
          isPartOf: { '@type': 'WebSite', name: t.title, url: `${SITE}/${lang}/` } }
        const tpl = await shell(env, origin)
        return html(fill(tpl, {
          lang, path, title,
          head: headTags({ lang, title, desc, path, ld }),
          page: `<article class="article hub"><nav class="crumbs" aria-label="breadcrumb"><a href="/${lang}/">${esc(t.home)}</a><span>${esc(t.list)}</span></nav><h1>${esc(kindName)}</h1><p>${esc(desc)}</p>
            <nav class="hub-kinds">${Object.keys(KINDS).filter((k) => BUILD.kinds[k]).map((k) => k === kind ? `<strong>${esc(KINDS[k][lang === 'zh' ? 0 : 1])}</strong>` : `<a href="/${lang}/list/${k}">${esc(KINDS[k][lang === 'zh' ? 0 : 1])}</a>`).join('')}</nav>
            ${await r.text()}</article>`,
        }), 200, { lang })
      })
    }
    if (parts[0] === 'list' && parts.length === 1) return Response.redirect(`${origin}/${lang}/list/location`, 301)

    // 更新日志：列表与每个版本的逐条对比（只做服务器端渲染）；/changelog/<编号>/<页码> 是第 2 页起
    if (parts[0] === 'changelog' && parts.length <= 3 && (parts.length === 1 || CL_ID_RE.test(parts[1])) && (parts.length < 3 || /^(?:[2-9]|[1-9]\d{1,2})$/.test(parts[2]))) {
      return respond(req, env, ctx, async () => {
        const tpl = await shell(env, origin)
        const list = await changelogIndex(env, origin)
        if (!list) return notFound(env, origin, lang)
        if (parts.length === 1) {
          const title = `${t.changelog} - ${t.title}`
          return html(fill(tpl, { lang, path, title, head: headTags({ lang, title, desc: t.changelogDesc, path }), page: changelogListHtml(list, lang) }), 200, { lang })
        }
        const c = list.find((x) => x.id === parts[1])
        const page = parts.length === 3 ? Number(parts[2]) : 1
        if (!c || page > c.pages[lang]) return notFound(env, origin, lang)
        const r = await env.ASSETS.fetch(new Request(`${origin}${BUILD.data}/changelog/${c.id}.${lang}${page > 1 ? `.${page}` : ''}.html`))
        if (!r.ok) return notFound(env, origin, lang)
        const name = `${pick(MODS[c.mod], lang)} ${c.version}`
        const title = `${pick(c.title, lang)} - ${name} - ${t.changelog} - ${t.title}`
        return html(fill(tpl, { lang, path, title, head: headTags({ lang, title, desc: summary(pick(c.summary, lang)), path }), page: changelogHtml(c, lang, page, await r.text()) }), 200, { lang })
      })
    }

    // 条目的 Markdown 版本
    if (parts.length === 2 && KINDS[parts[0]] && parts[1].endsWith('.md') && ID_RE.test(parts[1].slice(0, -3))) {
      const [kind, file] = parts
      const id = file.slice(0, -3)
      return respond(req, env, ctx, async () => {
        const p = await pageData(env, origin, kind, id)
        if (!p) return new Response('Not Found', { status: 404, headers: headers({ 'Content-Type': 'text/plain; charset=utf-8' }) })
        return new Response(markdown(p, kind, id, lang), {
          headers: headers({ 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'Content-Language': t.htmlLang,
            Link: `<${SITE}/${lang}/${kind}/${id}>; rel="canonical"`, 'X-Robots-Tag': 'noindex' }),
        })
      })
    }

    // 条目页
    if (parts.length === 2 && KINDS[parts[0]] && ID_RE.test(parts[1])) {
      const [kind, id] = parts
      return respond(req, env, ctx, async () => {
        const p = await pageData(env, origin, kind, id)
        if (!p) return notFound(env, origin, lang)
        const name = pick(p.n, lang)
        const desc = summary(paras(pick(p.t, lang))[0] || '')
        const title = `${name} - ${t.game} ${lang === 'zh' ? KINDS[kind][0] : SINGULAR[kind]} - ${t.title}`
        const url = `${SITE}${path}`
        const tpl = await shell(env, origin)
        return html(fill(tpl, {
          lang, path, title,
          head: headTags({ lang, title, desc, path, ld: jsonLd(p, kind, id, lang, url, desc), md: `${path}.md` }),
          page: articleHtml(p, kind, id, lang),
        }), 200, { lang })
      })
    }
    return notFound(env, origin, lang)
  }
}
