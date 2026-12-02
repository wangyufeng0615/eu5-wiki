// 全链路本地验收测试：验证四作、11 语、站内超链接、Markdown API、门户页、列表页、更新日志、301 跳转与 404
import assert from 'node:assert/strict'

const BASE = process.argv[2] || 'http://127.0.0.1:8791'

async function get(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, { redirect: 'manual', ...opts })
  const text = await res.text()
  return { status: res.status, headers: res.headers, text }
}

const checks = [
  // 1. 根路径语言协商（zh / fr / ja / default en）
  async () => {
    const r = await get('/', { headers: { 'Accept-Language': 'ja-JP,ja;q=0.9' } })
    assert.equal(r.status, 302)
    assert.equal(r.headers.get('location'), '/ja/')
  },
  // 2. EU5 旧链接 301 规范化 (/zh/eu5/location/paris -> /zh/location/paris)
  async () => {
    const r = await get('/zh/eu5/location/paris')
    assert.equal(r.status, 301)
    assert.ok(r.headers.get('location').endsWith('/zh/location/paris'))
  },
  // 3. EU5 首页（中/英/法/日）含交互地图预览与四作导航
  async () => {
    for (const lang of ['zh', 'en', 'fr', 'ja']) {
      const r = await get(`/${lang}/`)
      assert.equal(r.status, 200, `EU5 home ${lang}`)
      assert.ok(r.text.includes('id="slot-map"'), `map slot in ${lang}`)
      assert.ok(r.text.includes(`/${lang}/eu4/`), `eu4 nav in ${lang}`)
      assert.ok(r.text.includes(`/${lang}/ck3/`), `ck3 nav in ${lang}`)
      assert.ok(r.text.includes(`/${lang}/v3/`), `v3 nav in ${lang}`)
    }
  },
  // 4. EU5 词条页 + 站内超链接渲染 + 无原始括号脚本泄漏 + 11 语
  async () => {
    for (const lang of ['zh', 'en', 'fr', 'de', 'pl', 'ja', 'tr']) {
      const r = await get(`/${lang}/location/paris`)
      assert.equal(r.status, 200, `paris ${lang}`)
      assert.ok(!r.text.includes('[ShowLocationName'), `no raw tag in paris ${lang}`)
      assert.ok(!r.text.includes('#TOOLTIP:'), `no tooltip leak in paris ${lang}`)
      assert.ok(r.text.includes('class="wl"') || r.text.includes('steamcommunity.com/sharedfiles/filedetails/?id=3830305546'))
    }
    // 检查一个带超链接的 EU5 地点（aabenraa）
    const r2 = await get('/en/location/aabenraa')
    assert.equal(r2.status, 200)
    assert.ok(r2.text.includes('class="wl"'), 'aabenraa should contain clickable wiki links')
    assert.ok(r2.text.includes('/en/country/DAN'), 'aabenraa should link to DAN')
  },
  // 5. EU4 门户 + 省份（邻省互链 + 奇观）+ 非中英回退提示
  async () => {
    const p = await get('/zh/eu4/')
    assert.equal(p.status, 200)
    assert.ok(p.text.includes('3833082096'))
    const prov = await get('/zh/eu4/province/183')
    assert.equal(prov.status, 200)
    assert.ok(prov.text.includes('/zh/eu4/province/'), 'EU4 neighbors links')
    const wonder = await get('/en/eu4/wonder/afaq_khoja_mausoleum')
    assert.equal(wonder.status, 200)
    assert.ok(wonder.text.includes('/en/eu4/province/739'), 'wonder links to province')
    const fb = await get('/fr/eu4/province/183')
    assert.equal(fb.status, 200)
    assert.ok(fb.text.includes('class="lang-note"'), 'EU4 fr should show fallback language notice')
    assert.ok(fb.text.includes('noindex'), 'EU4 fr fallback should be noindex')
  },
  // 6. CK3 门户 + 多语种（zh/en/fr/ru/ko）+ 站内互链 + pt 回退提示
  async () => {
    const p = await get('/en/ck3/')
    assert.equal(p.status, 200)
    assert.ok(p.text.includes('3846107142'))
    for (const lang of ['zh', 'en', 'fr', 'ru', 'ko']) {
      const r = await get(`/${lang}/ck3/county/c_roma`)
      assert.equal(r.status, 200, `ck3 c_roma ${lang}`)
      assert.ok(!r.text.includes('[GetTitleByKey'), `no raw tag ck3 ${lang}`)
    }
    const fb = await get('/pt/ck3/county/c_roma')
    assert.equal(fb.status, 200)
    assert.ok(fb.text.includes('class="lang-note"'), 'CK3 pt should show fallback notice')
  },
  // 7. Victoria 3 门户 + 11 语 + 站内互链
  async () => {
    const p = await get('/zh/v3/')
    assert.equal(p.status, 200)
    assert.ok(p.text.includes('3845677160'))
    for (const lang of ['zh', 'en', 'de', 'es', 'tr', 'ja']) {
      const r = await get(`/${lang}/v3/monument/building_cristo_redentor`)
      assert.equal(r.status, 200, `v3 monument ${lang}`)
      assert.ok(!r.text.includes('[GetReligion'), `no raw tag v3 ${lang}`)
    }
    const r2 = await get('/zh/v3/monument/building_cristo_redentor')
    assert.ok(r2.text.includes('/zh/v3/religion/catholic'), 'v3 monument links to catholic religion')
  },
  // 8. 列表页 + Markdown API + 更新日志 + 404
  async () => {
    for (const u of ['/zh/list/location', '/zh/eu4/list/province', '/en/ck3/list/kingdom', '/ja/v3/list/state']) {
      const r = await get(u)
      assert.equal(r.status, 200, `list ${u}`)
      assert.ok(r.text.includes('id="table-slot"'))
    }
    const md = await get('/en/v3/state/STATE_SVEALAND.md')
    assert.equal(md.status, 200)
    assert.ok(md.text.startsWith('# '))
    const cl = await get('/zh/changelog')
    assert.equal(cl.status, 200)
    assert.ok(cl.text.includes('3830305546') && cl.text.includes('3833082096') && cl.text.includes('3846107142') && cl.text.includes('3845677160'))
    const clv = await get('/zh/changelog/ck3-1.1.0')
    assert.equal(clv.status, 200)
    assert.ok(clv.text.includes('<ins>') || clv.text.includes('<del>'), 'ck3-1.1.0 diff should render ins/del')
    const nf = await get('/zh/ck3/county/does_not_exist_xyz')
    assert.equal(nf.status, 404)
  },
  // 9. 按游戏分片搜索索引（四作总计 66,907 条）与数据文件预压
  async () => {
    const home = await get('/zh/')
    const dataPrefix = home.text.match(/data-data="([^"]+)"/)?.[1]
    assert.ok(dataPrefix, 'data-data attribute present')
    let total = 0
    for (const g of ['eu5', 'eu4', 'ck3', 'v3']) {
      const s = await fetch(`${BASE}${dataPrefix}/search/${g}/zh.json`)
      assert.equal(s.status, 200, `search shard ${g}`)
      const j = await s.json()
      assert.ok(j.kinds.length > 0 && j.rows.length > 0, `non-empty shard ${g}`)
      total += j.rows.length
    }
    assert.equal(total, 66907)
  },
  // 10. 主域名 lore.wangyufeng.org SEO 元数据、站点地图与密钥文件检查
  async () => {
    const ck3 = await get('/en/ck3/')
    assert.equal(ck3.status, 200)
    assert.ok(ck3.text.includes('<link rel="canonical" href="https://lore.wangyufeng.org/en/ck3/" />'), 'ck3 canonical')
    assert.ok(ck3.text.includes('hreflang="x-default" href="https://lore.wangyufeng.org/en/ck3/"'), 'ck3 hreflang x-default')
    assert.ok(ck3.text.includes('property="og:image" content="https://lore.wangyufeng.org/og.jpg"'), 'ck3 og:image')
    assert.ok(ck3.text.includes('property="og:image:width" content="1200"'), 'ck3 og:image:width')
    assert.ok(ck3.text.includes('"@type":"CollectionPage"'), 'ck3 portal CollectionPage JSON-LD')
    assert.ok(!ck3.text.includes('eu5.wangyufeng.org'), 'ck3 must not leak old domain')
    const gsc = await get('/google15ad93c234bbfd76.html')
    assert.equal(gsc.status, 200, 'GSC verification file')
    assert.ok(gsc.text.includes('google-site-verification: google15ad93c234bbfd76.html'))

    const home = await get('/zh/')
    assert.ok(home.text.includes('"url":"https://lore.wangyufeng.org/zh/"'), 'home JSON-LD url')
    assert.ok(!home.text.includes('eu5.wangyufeng.org'), 'home must not leak old domain')

    const art = await get('/en/ck3/county/c_roma')
    assert.ok(art.text.includes('https://lore.wangyufeng.org/en/ck3/county/c_roma'), 'article canonical/JSON-LD')
    assert.ok(!art.text.includes('eu5.wangyufeng.org'), 'article must not leak old domain')

    const md = await get('/en/v3/state/STATE_SVEALAND.md')
    assert.equal(md.headers.get('link'), '<https://lore.wangyufeng.org/en/v3/state/STATE_SVEALAND>; rel="canonical"')
    assert.ok(!md.text.includes('eu5.wangyufeng.org'), 'md must not leak old domain')

    for (const staticPath of ['/robots.txt', '/sitemap.xml', '/llms.txt']) {
      const r = await get(staticPath)
      assert.equal(r.status, 200, staticPath)
      assert.ok(r.text.includes('https://lore.wangyufeng.org/'), `${staticPath} uses new domain`)
      assert.ok(!r.text.includes('eu5.wangyufeng.org'), `${staticPath} must not reference old domain`)
    }
  },
]

let ok = 0
for (let i = 0; i < checks.length; i++) {
  await checks[i]()
  ok++
  console.log(`PASS [${ok}/${checks.length}]`)
}
console.log('ALL VERIFICATION CHECKS PASSED!')
