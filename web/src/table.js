// 虚拟滚动筛选排序表格（支持 EU5 / EU4 / CK3 / Victoria 3 全类目与 11 语官方译名）
import { esc, ui } from './shared.js'

const ROW_H = 34
const OVERSCAN = 15

export function mountTable(slot, { cols, rows, lang }) {
  const t = ui(lang)
  let sortCol = 0
  let sortDir = 1
  let globalQ = ''
  const colQ = cols.map(() => '')
  let filtered = rows

  slot.innerHTML = `<div class="tbar">`
    + `<input class="t-q" type="search" placeholder="${esc(t.filterAll)}" autocomplete="off" spellcheck="false" />`
    + `<span class="t-cnt">${esc(t.rowsCount(rows.length, rows.length))}</span>`
    + `</div>`
    + `<div class="twrap"><table class="grid">`
    + `<thead>`
    + `<tr class="heads">${cols.map((c, i) => `<th data-ci="${i}" class="${c.num ? 'num' : ''}">${esc(c.label)}<span class="sa"></span></th>`).join('')}</tr>`
    + `<tr class="filters">${cols.map((c, i) => `<th><input data-fi="${i}" type="search" autocomplete="off" spellcheck="false" aria-label="${esc(c.label)}" /></th>`).join('')}</tr>`
    + `</thead><tbody></tbody>`
    + `</table></div>`

  const wrap = slot.querySelector('.twrap')
  const tbody = slot.querySelector('tbody')
  const cntEl = slot.querySelector('.t-cnt')
  const heads = [...slot.querySelectorAll('tr.heads th')]

  function applyFilterAndSort() {
    const gTerms = globalQ.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const cTerms = colQ.map((q) => q.trim().toLowerCase())
    filtered = rows.filter((r) => {
      for (let i = 0; i < cTerms.length; i++) {
        if (cTerms[i] && !String(r.v[i] ?? '').toLowerCase().includes(cTerms[i])) return false
      }
      if (gTerms.length) {
        const hay = r.hay
        for (const term of gTerms) if (!hay.includes(term)) return false
      }
      return true
    })
    const isNum = !!cols[sortCol]?.num
    filtered.sort((a, b) => {
      const av = a.v[sortCol], bv = b.v[sortCol]
      if (isNum) return ((Number(av) || 0) - (Number(bv) || 0)) * sortDir
      return String(av ?? '').localeCompare(String(bv ?? ''), undefined, { sensitivity: 'base', numeric: true }) * sortDir
    })
    cntEl.textContent = t.rowsCount(filtered.length, rows.length)
    heads.forEach((th, i) => {
      th.querySelector('.sa').textContent = i === sortCol ? (sortDir > 0 ? ' ▲' : ' ▼') : ''
    })
    wrap.scrollTop = 0
    renderSlice()
  }

  function renderSlice() {
    const h = wrap.clientHeight || 560
    const top = wrap.scrollTop
    const start = Math.max(0, Math.floor(top / ROW_H) - OVERSCAN)
    const end = Math.min(filtered.length, Math.ceil((top + h) / ROW_H) + OVERSCAN)
    const padTop = start * ROW_H
    const padBot = Math.max(0, (filtered.length - end) * ROW_H)
    const out = []
    if (padTop > 0) out.push(`<tr class="pad" style="height:${padTop}px"><td colspan="${cols.length}"></td></tr>`)
    for (let i = start; i < end; i++) {
      const r = filtered[i]
      const tds = cols.map((c, ci) => {
        const val = r.v[ci] ?? ''
        if (ci === 0) return `<td class="nm"><a href="${r.href}">${esc(val)}</a></td>`
        if (c.link && r.links?.[ci]) return `<td><a href="${r.links[ci]}">${esc(val)}</a></td>`
        return `<td class="${c.num ? 'num' : ''}">${esc(val)}</td>`
      }).join('')
      out.push(`<tr data-h="${r.href}">${tds}</tr>`)
    }
    if (padBot > 0) out.push(`<tr class="pad" style="height:${padBot}px"><td colspan="${cols.length}"></td></tr>`)
    tbody.innerHTML = out.join('')
  }

  let timer
  const debounced = () => { clearTimeout(timer); timer = setTimeout(applyFilterAndSort, 80) }
  slot.querySelector('.t-q').addEventListener('input', (e) => { globalQ = e.target.value; debounced() })
  slot.querySelectorAll('tr.filters input').forEach((inp) => {
    inp.addEventListener('input', (e) => { colQ[Number(inp.dataset.fi)] = e.target.value; debounced() })
  })
  heads.forEach((th) => {
    th.addEventListener('click', () => {
      const ci = Number(th.dataset.ci)
      if (sortCol === ci) sortDir = -sortDir
      else { sortCol = ci; sortDir = cols[ci].num ? -1 : 1 }
      applyFilterAndSort()
    })
  })
  tbody.addEventListener('click', (e) => {
    if (e.target.closest('a')) return
    const tr = e.target.closest('tr[data-h]')
    if (tr) location.href = tr.dataset.h
  })
  wrap.addEventListener('scroll', () => requestAnimationFrame(renderSlice), { passive: true })
  applyFilterAndSort()
}
