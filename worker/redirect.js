// eu5.wangyufeng.org -> lore.wangyufeng.org 全路径 301 永久重定向
const TARGET = 'https://lore.wangyufeng.org'

export default {
  fetch(req) {
    const url = new URL(req.url)
    return new Response(null, {
      status: 301,
      headers: {
        Location: `${TARGET}${url.pathname}${url.search}`,
        'Cache-Control': 'public, max-age=86400',
        'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  },
}
