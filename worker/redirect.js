// eu5.wangyufeng.org -> lore.wangyufeng.org 永久重定向（EU5 旧路径一步直达 /{lang}/eu5/...）
const TARGET = 'https://lore.wangyufeng.org'
const LANGS = new Set(['zh', 'en', 'fr', 'de', 'es', 'pt', 'pl', 'ru', 'tr', 'ja', 'ko'])
const OTHER_TOP = new Set(['eu5', 'eu4', 'ck3', 'v3', 'changelog', '_map'])

function negotiateLang(req) {
  const cookie = (req.headers.get('Cookie') || '').match(/(?:^|;\s*)lang=([a-z]{2})\b/)?.[1]
  if (cookie && LANGS.has(cookie)) return cookie
  const accept = (req.headers.get('Accept-Language') || '').toLowerCase()
  for (const part of accept.split(',')) {
    const tag = part.trim().split(';')[0]
    if (!tag) continue
    if (tag.startsWith('zh')) return 'zh'
    const base = tag.split('-')[0]
    if (LANGS.has(base)) return base
  }
  return 'en'
}

export default {
  fetch(req) {
    const url = new URL(req.url)
    const path = url.pathname
    if (path === '/') {
      return new Response(null, {
        status: 302,
        headers: {
          Location: `${TARGET}/${negotiateLang(req)}/eu5/`,
          Vary: 'Accept-Language, Cookie',
          'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }
    const segs = path.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean)
    let destPath = path
    if (segs.length >= 1 && !LANGS.has(segs[0]) && LANGS.has(segs[0].toLowerCase())) segs[0] = segs[0].toLowerCase()
    if (segs.length >= 1 && OTHER_TOP.has(segs[0]) && segs[0] !== '_map') {
      // 无语言段的游戏路径：交给主站按语言补全，这里只负责换域名
      destPath = `/${segs.join('/')}${path.endsWith('/') ? '/' : ''}`
    } else if (segs.length >= 1 && LANGS.has(segs[0])) {
      if (segs.length === 1) {
        destPath = `/${segs[0]}/eu5/`
      } else if (!OTHER_TOP.has(segs[1])) {
        destPath = `/${segs[0]}/eu5/${segs.slice(1).join('/')}`
      }
    }
    return new Response(null, {
      status: 301,
      headers: {
        Location: `${TARGET}${destPath}${url.search}`,
        'Cache-Control': 'public, max-age=86400',
        'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  },
}
