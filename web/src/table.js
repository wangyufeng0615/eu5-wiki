// 列表模式：按类目列出全部条目，可全局搜索、按列筛选、点表头排序；行数多时只按需渲染可见的几十行。

const ROW_H = 28
const state = { kind: 'location', q: '', col: {}, sort: null }
const cache = new Map()
const collators = new Map()
const getCollator = (zh) => {
  const k = zh ? 'zh-Hans-CN' : 'en'
  let c = collators.get(k)
  if (!c) { c = new Intl.Collator(k, { numeric: true }); collators.set(k, c) }
  return c
}

export function renderTable(root, ctx, kind) {
  const { idx, lang, esc, kinds } = ctx
  if (kind && kind !== state.kind) { state.kind = kind; state.q = ''; state.col = {}; state.sort = null }
  const zh = lang === 'zh'
  const T = (a, b) => (zh ? a : b)
  const model = buildModel(ctx, state.kind)
  const order = ['location', 'character', 'country', 'dynasty', 'culture', 'culture_group', 'language', 'language_family',
    'religion', 'religion_group', 'religious_school', 'religious_aspect', 'god', 'holy_site', 'chivalric_order']

  root.innerHTML = `
    <div class="tbar">
      <h1>${esc(ctx.title)}</h1>
      <select id="tkind">${order.filter((k) => idx.kinds[k]).map((k) =>
        `<option value="${k}" ${k === state.kind ? 'selected' : ''}>${kinds[k][zh ? 0 : 1]} · ${idx.kinds[k].toLocaleString()}</option>`).join('')}</select>
      <input id="tq" type="search" placeholder="${T('筛选：可搜索所有列，多个词用空格分开', 'Filter all columns; separate terms with spaces')}" value="${esc(state.q)}" autocomplete="off" spellcheck="false" />
      <span id="tcount" class="tcount"></span>
    </div>
    <div class="twrap" id="twrap">
      <table class="grid" style="width:${model.cols.reduce((s, c) => s + c.w, 0)}px">
        <colgroup>${model.cols.map((c) => `<col style="width:${c.w}px">`).join('')}</colgroup>
        <thead>
          <tr>${model.cols.map((c, j) => `<th data-j="${j}" class="${c.num ? 'num' : ''}">${esc(c.label)}<span class="arrow"></span></th>`).join('')}</tr>
          <tr class="filters">${model.cols.map((c, j) => `<th><input data-j="${j}" value="${esc(state.col[j] || '')}" /></th>`).join('')}</tr>
        </thead>
        <tbody id="tbody"></tbody>
      </table>
    </div>`

  const wrap = root.querySelector('#twrap')
  const tbody = root.querySelector('#tbody')
  const countEl = root.querySelector('#tcount')
  const thead = root.querySelector('thead')
  const ths = [...root.querySelectorAll('thead tr:first-child th')]
  let headH = thead.offsetHeight || 60
  let rows = model.rows

  const ensureSearch = (r) => {
    if (r._hay != null) return
    const n = model.cols.length
    const low = new Array(n)
    let hay = ''
    for (let j = 0; j < n; j++) {
      const s = String(model.cols[j].text(r)).toLowerCase()
      low[j] = s
      hay += (j ? ' ' : '') + s
    }
    r._low = low
    r._hay = hay + ' ' + r.id.toLowerCase()
  }

  const apply = () => {
    const terms = state.q.toLowerCase().split(/\s+/).filter(Boolean)
    const colTerms = Object.entries(state.col).filter(([, v]) => v.trim()).map(([j, v]) => [+j, v.trim().toLowerCase()])
    if (!terms.length && !colTerms.length) {
      rows = state.sort ? model.rows.slice() : model.rows
    } else {
      const filtered = []
      const src = model.rows
      for (let i = 0; i < src.length; i++) {
        const r = src[i]
        ensureSearch(r)
        let ok = true
        for (let k = 0; k < terms.length; k++) {
          if (!r._hay.includes(terms[k])) { ok = false; break }
        }
        if (ok) {
          for (let k = 0; k < colTerms.length; k++) {
            const [j, t] = colTerms[k]
            if (!r._low[j].includes(t)) { ok = false; break }
          }
        }
        if (ok) filtered.push(r)
      }
      rows = filtered
    }
    if (state.sort) {
      const { j, dir } = state.sort
      const col = model.cols[j]
      const num = col.num
      const svOf = col.sv
      const coll = getCollator(zh)
      rows.sort((a, b) => {
        const x = svOf(a), y = svOf(b)
        if (x === '' || x == null) return y === '' || y == null ? 0 : 1
        if (y === '' || y == null) return -1
        return dir * (num ? x - y : coll.compare(x, y))
      })
    }
    countEl.textContent = `${rows.length.toLocaleString()} / ${model.rows.length.toLocaleString()}`
    for (let k = 0; k < ths.length; k++) {
      const th = ths[k]
      const on = state.sort && +th.dataset.j === state.sort.j
      th.querySelector('.arrow').textContent = on ? (state.sort.dir > 0 ? ' ▲' : ' ▼') : ''
    }
    wrap.scrollTop = 0
    draw()
  }

  const draw = () => {
    const top = Math.max(0, Math.floor((wrap.scrollTop - headH) / ROW_H) - 10)
    const n = Math.ceil(wrap.clientHeight / ROW_H) + 20
    const end = Math.min(rows.length, top + n)
    const cols = model.cols
    const colCount = cols.length
    let html = `<tr style="height:${top * ROW_H}px"></tr>`
    for (let i = top; i < end; i++) {
      const r = rows[i]
      html += `<tr data-h="${esc(r.href)}">`
      for (let j = 0; j < colCount; j++) {
        const c = cols[j]
        const cls = (c.num ? 'num' : '') + (j === 0 ? ' nm' : '')
        const txt = c.text(r)
        html += `<td class="${cls}" title="${esc(txt)}">${c.html(r, txt)}</td>`
      }
      html += '</tr>'
    }
    html += `<tr style="height:${Math.max(0, rows.length - end) * ROW_H}px"></tr>`
    tbody.innerHTML = html
  }

  let raf = 0
  wrap.addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw() })
  }, { passive: true })
  let timer
  root.querySelector('#tq').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { state.q = e.target.value; apply() }, 50) })
  root.querySelector('thead .filters').addEventListener('input', (e) => {
    const j = e.target.dataset.j
    clearTimeout(timer); timer = setTimeout(() => { state.col[j] = e.target.value; apply() }, 50)
  })
  root.querySelector('thead tr:first-child').addEventListener('click', (e) => {
    const th = e.target.closest('th'); if (!th) return
    const j = +th.dataset.j
    state.sort = state.sort?.j === j ? (state.sort.dir > 0 ? { j, dir: -1 } : null) : { j, dir: 1 }
    apply()
  })
  root.querySelector('#tkind').addEventListener('change', (e) => ctx.navigate(ctx.listPath(e.target.value)))
  tbody.addEventListener('click', (e) => {
    if (e.target.closest('a')) return
    const tr = e.target.closest('tr[data-h]'); if (tr) ctx.navigate(tr.dataset.h)
  })
  apply()
}

// 每类条目的列定义：text(r) / html(r, txt) / sv(r) 按需计算，避免首屏对 2.8 万行全量拼接 HTML
function buildModel(ctx, kind) {
  const key = `${kind}:${ctx.lang}`
  if (cache.has(key)) return cache.get(key)
  const { idx, lang, esc, href, attrName } = ctx
  const zh = lang === 'zh'
  const T = (a, b) => (zh ? a : b)
  const Tb = idx.tables
  const nm = (n) => (n ? (zh ? n.zh || n.en : n.en || n.zh) : '')
  const textCol = (label, w, fn) => ({ label, w, text: fn, sv: fn, html: (r, txt) => esc(txt) })
  const linkCol = (label, w, k, idOf, fallbackOf) => {
    const text = (r) => {
      const id = idOf(r)
      if (!id) return ''
      const n = idx.name[k]?.[id]
      return n ? nm(n) : (fallbackOf ? fallbackOf(r) : id)
    }
    return {
      label, w, text, sv: text,
      html: (r, txt) => {
        const id = idOf(r)
        if (!id) return ''
        return idx.name[k]?.[id] ? `<a href="${href(k, id)}">${esc(txt)}</a>` : esc(txt)
      },
    }
  }
  const numCol = (label, w, valOf) => ({
    label, w, num: true,
    sv: (r) => { const v = valOf(r); return v == null || v === '' ? '' : Number(v) },
    text: (r) => { const v = valOf(r); return v == null || v === '' ? '' : String(v) },
    html: (r) => { const v = valOf(r); return v == null || v === '' ? '' : Number(v).toLocaleString() },
  })
  const nameCols = [
    { label: T('名称', 'Name'), w: 220, text: (r) => r.name, sv: (r) => r.name, html: (r, txt) => `<a href="${r.href}">${esc(txt)}</a>` },
    textCol(T('英文名', 'Chinese name'), 200, (r) => r.alt),
  ]

  let rows = []
  let cols = []
  if (kind === 'location') {
    // 预拆分 4,311 条 where（而不是 28,573 次 split）并预译 category/owner/culture/religion 名称
    const catNames = Tb.category.map((c) => attrName(c))
    const whereSplit = Tb.where.map((w) => (zh ? w[1] : w[0]).split(' / '))
    const ownerIds = Tb.owner.map((r) => r[0])
    const ownerNames = Tb.owner.map((r) => { const n = idx.name.country?.[r[0]]; return n ? nm(n) : (zh ? r[2] || r[1] : r[1]) })
    const cultIds = Tb.culture.map((r) => r[0])
    const cultNames = Tb.culture.map((r) => { const n = idx.name.culture?.[r[0]]; return n ? nm(n) : (zh ? r[2] || r[1] : r[1]) })
    const relIds = Tb.religion.map((r) => r[0])
    const relNames = Tb.religion.map((r) => { const n = idx.name.religion?.[r[0]]; return n ? nm(n) : (zh ? r[2] || r[1] : r[1]) })
    const locs = idx.locs
    rows = new Array(locs.length)
    for (let i = 0; i < locs.length; i++) {
      const l = locs[i]
      rows[i] = { id: l[0], href: href('location', l[0]), name: zh ? l[2] : l[1], alt: zh ? l[1] : l[2], l, w: whereSplit[l[13]] || [] }
    }
    const tbLink = (label, w, k, colIdx, ids, names) => ({
      label, w,
      text: (r) => { const j = r.l[colIdx]; return j >= 0 ? names[j] : '' },
      sv: (r) => { const j = r.l[colIdx]; return j >= 0 ? names[j] : '' },
      html: (r, txt) => { const j = r.l[colIdx]; return j >= 0 ? `<a href="${href(k, ids[j])}">${esc(txt)}</a>` : '' },
    })
    cols = [
      ...nameCols,
      textCol(T('类型', 'Type'), 92, (r) => catNames[r.l[3]] || ''),
      textCol(T('大洲', 'Continent'), 90, (r) => r.w[0] || ''),
      textCol(T('地区', 'Region'), 130, (r) => r.w[2] || ''),
      textCol(T('区域', 'Area'), 130, (r) => r.w[3] || ''),
      textCol(T('省', 'Province'), 130, (r) => r.w[4] || ''),
      tbLink(T('1337 归属', 'Owner 1337'), 140, 'country', 6, ownerIds, ownerNames),
      tbLink(T('文化', 'Culture'), 120, 'culture', 7, cultIds, cultNames),
      tbLink(T('宗教', 'Religion'), 110, 'religion', 8, relIds, relNames),
    ]
  } else if (kind === 'character') {
    const chars = idx.chars
    rows = new Array(chars.length)
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i]
      rows[i] = { id: c[0], href: href('character', c[0]), name: zh ? c[2] : c[1], alt: zh ? c[1] : c[2], c }
    }
    const pairCol = (label, w, colIdx) => textCol(label, w, (r) => { const p = r.c[colIdx]; return p ? (zh ? p.zh : p.en) : '' })
    cols = [
      ...nameCols,
      {
        label: T('生卒', 'Life'), w: 110, num: true,
        text: (r) => String(r.c[4] ?? ''),
        sv: (r) => { const v = String(r.c[4] ?? ''); return parseInt((v.match(/\d{3,4}/) || [''])[0]) || '' },
        html: (r, txt) => esc(txt),
      },
      linkCol(T('国家', 'Country'), 150, 'country', (r) => r.c[3]),
      linkCol(T('出生地', 'Birthplace'), 130, 'location', (r) => r.c[5]),
      pairCol(T('王朝', 'Dynasty'), 130, 6),
      pairCol(T('文化', 'Culture'), 110, 7),
      pairCol(T('宗教', 'Religion'), 110, 8),
    ]
  } else {
    const locsCount = (k, id) => {
      const ti = idx.tableIndex[k][id]
      return ti == null ? null : idx.counts[{ owner: 'o', culture: 'c', religion: 'r' }[k]][ti] || null
    }
    const byEnName = (k) => Object.fromEntries((idx.entries[k] || []).map((r) => [r[1], r[0]]))
    const list = idx.entries[kind] || []
    rows = new Array(list.length)
    for (let i = 0; i < list.length; i++) {
      const e = list[i]
      rows[i] = { id: e[0], href: href(kind, e[0]), name: zh ? e[2] || e[1] : e[1], alt: zh ? e[1] : e[2], f: e[3] || {} }
    }
    if (kind === 'country') {
      cols = [...nameCols,
        linkCol(T('首都', 'Capital'), 140, 'location', (r) => r.f.capital),
        linkCol(T('文化', 'Culture'), 130, 'culture', (r) => r.f.culture),
        linkCol(T('宗教', 'Religion'), 120, 'religion', (r) => r.f.religion),
        linkCol(T('宗主', 'Overlord'), 140, 'country', (r) => r.f.overlord),
        numCol(T('1337 地块数', 'Locations'), 96, (r) => locsCount('owner', r.id)),
        numCol(T('人物', 'Characters'), 70, (r) => idx.charsByTag[r.id]?.length),
      ]
    } else if (kind === 'culture') {
      const lang_ = byEnName('language'), grp = byEnName('culture_group')
      cols = [...nameCols,
        linkCol(T('语言', 'Language'), 130, 'language', (r) => lang_[r.f.language], (r) => r.f.language),
        linkCol(T('文化组', 'Group'), 140, 'culture_group', (r) => grp[r.f.group], (r) => r.f.group),
        numCol(T('1337 人口', 'Pop 1337'), 110, (r) => (r.f.pop != null ? Math.round(r.f.pop) : null)),
        numCol(T('地块数', 'Locations'), 80, (r) => locsCount('culture', r.id)),
      ]
    } else if (kind === 'religion') {
      cols = [...nameCols,
        linkCol(T('宗教组', 'Group'), 160, 'religion_group', (r) => r.f.group),
        numCol(T('1337 国家数', 'Countries'), 96, (r) => r.f.n),
        numCol(T('地块数', 'Locations'), 80, (r) => locsCount('religion', r.id)),
      ]
    } else if (kind === 'dynasty') {
      cols = [...nameCols,
        linkCol(T('发源地', 'Home'), 140, 'location', (r) => r.f.home),
        linkCol(T('国家', 'Country'), 150, 'country', (r) => r.f.country),
        numCol(T('游戏内成员', 'Members'), 90, (r) => r.f.n),
      ]
    } else if (kind === 'holy_site') {
      cols = [...nameCols,
        linkCol(T('位置', 'Location'), 140, 'location', (r) => r.f.location),
        textCol(T('类型', 'Type'), 100, (r) => r.f.type || ''),
        linkCol(T('宗教', 'Religion'), 130, 'religion', (r) => r.f.religion),
        numCol(T('重要度', 'Importance'), 80, (r) => r.f.n),
      ]
    } else if (['god', 'religious_aspect', 'religious_school'].includes(kind)) {
      cols = [...nameCols, linkCol(T('宗教', 'Religion'), 160, 'religion', (r) => r.f.religion)]
    } else {
      cols = [...nameCols, numCol(T('成员数', 'Members'), 90, (r) => r.f.n)]
    }
  }
  const model = { cols, rows }
  cache.set(key, model)
  return model
}
