import { DEFAULT_CENTER, defaultMapZoom, PICK_COORD_SCALE } from './map-data.js'

const wrap = (n) => (n % 1 + 1) % 1
const mercatorY = (lat) => (1 - Math.asinh(Math.tan(Math.max(-85, Math.min(85, lat)) * Math.PI / 180)) / Math.PI) / 2
const latitude = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI

const slot = document.getElementById('slot-map')
const world = slot.querySelector('.map-preview')
const status = slot.querySelector('.map-status')
const statusText = status.querySelector('.ms-t') || status
const statusSpin = status.querySelector('.spin-inline')
const prog = slot.querySelector('.map-prog')
const panel = document.getElementById('insp')
const pin = world.querySelector('.preview-pin')
const { lang, app } = document.documentElement.dataset
const initialId = world.dataset.location || ''
const startingPoint = initialId ? [Number(world.dataset.lon), Number(world.dataset.lat)] : DEFAULT_CENTER
let x = (startingPoint[0] + 180) / 360, y = mercatorY(startingPoint[1]), zoom = defaultMapZoom()
let gesture, request, selected, revision = 0, transfer
let appStarted = false
const lifetime = new AbortController()
const options = { signal: lifetime.signal }
const panels = new Map([[initialId, { html: panel.innerHTML }]])
const size = () => 512 * 2 ** zoom
const view = () => ({ center: [x * 360 - 180, latitude(y)], zoom })
const idle = () => slot.dispatchEvent(new Event('map-preview-idle'))

function setStatus(msg, spinning = true) {
  statusText.textContent = msg
  if (statusSpin) statusSpin.hidden = !spinning
}

function loadApp() {
  if (appStarted || !world.isConnected) return
  appStarted = true
  void import(app).catch(() => {
    if (world.isConnected) {
      setStatus(world.dataset.detailError, false)
      prog?.classList.remove('active')
    }
  })
}

function draw() {
  const s = size()
  const margin = Math.min(0.5, world.clientHeight / s / 2)
  x = wrap(x)
  y = Math.max(margin, Math.min(1 - margin, y))
  world.style.backgroundSize = `${s}px ${s}px`
  world.style.backgroundPosition = `${world.clientWidth / 2 - x * s}px ${world.clientHeight / 2 - y * s}px`
  pin.hidden = !selected
  if (selected) {
    pin.style.left = `${world.clientWidth / 2 + (wrap(selected[0] - x + 0.5) - 0.5) * s}px`
    pin.style.top = `${world.clientHeight / 2 + (selected[1] - y) * s}px`
  }
  revision++
}

function show(id, selection) {
  panel.innerHTML = selection.html
  panel.dataset.location = id
  panel.parentElement.scrollTop = 0
  selected = selection.point
  draw()
}

async function pick(clientX, clientY) {
  request?.abort()
  const controller = new AbortController()
  request = controller
  const bounds = world.getBoundingClientRect()
  const u = wrap(x + (clientX - bounds.left - bounds.width / 2) / size())
  const v = y + (clientY - bounds.top - bounds.height / 2) / size()
  let message = world.dataset.details
  let spinning = true
  try {
    if (v < 0 || v >= 1) { message = world.dataset.empty; spinning = false; return }
    setStatus(world.dataset.finding, true)
    performance.mark('eu5-map-pick-start')
    const url = `/${lang}/_map/pick?x=${Math.floor(u * PICK_COORD_SCALE)}&y=${Math.floor(v * PICK_COORD_SCALE)}`
    const response = await fetch(url, { signal: controller.signal, priority: 'high' })
    if (response.status === 204) { message = world.dataset.empty; spinning = false; return }
    if (!response.ok) throw new Error(`Map pick returned ${response.status}`)
    const { id, html } = await response.json()
    if (request !== controller || !world.isConnected) return
    const selection = { html, point: [u, v] }
    if (panels.size >= 24 && !panels.has(id)) panels.delete([...panels.keys()].find((k) => k !== initialId))
    panels.set(id, selection)
    show(id, selection)
    const path = `/${lang}/eu5/map/${encodeURIComponent(id)}`
    if (location.pathname !== path) history.pushState(null, '', path)
    performance.mark('eu5-map-pick-result')
    window.dispatchEvent(new Event('map-preview-select'))
  } catch {
    if (!controller.signal.aborted) { message = world.dataset.pickError; spinning = false }
  } finally {
    if (request === controller) {
      request = null
      setStatus(message, spinning)
      idle()
      loadApp()
    }
  }
}

world.addEventListener('pointerdown', (e) => {
  if (gesture || e.button !== 0 || e.target.closest('button')) return
  world.setPointerCapture(e.pointerId)
  gesture = { id: e.pointerId, left: e.clientX, top: e.clientY, x, y, moved: false }
}, options)
world.addEventListener('pointermove', (e) => {
  if (gesture?.id !== e.pointerId) return
  const dx = e.clientX - gesture.left, dy = e.clientY - gesture.top
  if (!gesture.moved && Math.hypot(dx, dy) < 4) return
  if (!gesture.moved) performance.mark('eu5-map-dragged')
  gesture.moved = true
  world.classList.add('dragging')
  x = gesture.x - dx / size()
  y = gesture.y - dy / size()
  draw()
}, options)
function endPointer(e) {
  if (gesture?.id !== e.pointerId) return
  const click = !gesture.moved && e.type === 'pointerup'
  gesture = null
  world.classList.remove('dragging')
  if (click) void pick(e.clientX, e.clientY)
  idle()
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) world.addEventListener(type, endPointer, options)

function zoomBy(delta, clientX = 0, clientY = 0) {
  const oldSize = size()
  zoom = Math.max(1.2, Math.min(3.5, zoom + delta))
  x += clientX * (1 / oldSize - 1 / size())
  y += clientY * (1 / oldSize - 1 / size())
  draw()
}
world.addEventListener('wheel', (e) => {
  if (gesture) return
  e.preventDefault()
  const rect = world.getBoundingClientRect()
  zoomBy(-Math.sign(e.deltaY) * 0.25, e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2)
}, { ...options, passive: false })
world.addEventListener('click', (e) => {
  const button = e.target.closest('[data-zoom]')
  if (button) zoomBy(Number(button.dataset.zoom))
}, options)
world.addEventListener('keydown', (e) => {
  if (e.target !== world) return
  const keys = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  if (keys[e.key]) {
    const [dx, dy] = keys[e.key]
    x += 70 * dx / size()
    y += 70 * dy / size()
    draw()
  } else if (e.key === '+' || e.key === '-') {
    zoomBy(e.key === '+' ? 0.5 : -0.5)
  } else if (e.key === 'Enter') {
    const r = world.getBoundingClientRect()
    void pick(r.left + r.width / 2, r.top + r.height / 2)
  } else return
  e.preventDefault()
}, options)

window.addEventListener('popstate', () => {
  request?.abort()
  request = null
  const id = location.pathname.split('/map/')[1] || ''
  if (panels.has(id)) show(id, panels.get(id))
  setStatus(world.dataset.details, true)
  idle()
}, options)
const resize = new ResizeObserver(draw)
resize.observe(world)

function dispose() {
  lifetime.abort()
  request?.abort()
  resize.disconnect()
  prog?.classList.remove('active')
  if (world.isConnected) {
    world.classList.add('fade-out')
    setTimeout(() => world.remove(), 220)
  }
  delete slot.previewMap
  idle()
}

slot.previewMap = {
  view,
  dispose,
  handoff(showView) {
    transfer ??= (async () => {
      while (world.isConnected) {
        if (gesture || request) await new Promise((resolve) => slot.addEventListener('map-preview-idle', resolve, { once: true }))
        if (!world.isConnected) return false
        if (gesture || request) continue
        const version = revision
        if (!await showView(view())) return false
        if (!world.isConnected) return false
        if (version !== revision || gesture || request) continue
        dispose()
        return true
      }
      return false
    })().finally(() => { transfer = null })
    return transfer
  },
}

draw()
setStatus(world.dataset.details, true)
// 帧 0 与 index/map/maplibre 全并行预取首屏 4 块低缩放融合瓦片 + 国名标注，交由 MapLibre 零重复消费
{
  const dataBase = document.documentElement.dataset.data || '/data'
  const lblLang = lang === 'zh' ? 'zh' : 'en'
  const pre = window.__eu5Pre || (window.__eu5Pre = { tiles: Object.create(null), labels: null })
  if (!pre.labels) {
    pre.labels = fetch(`${dataBase}/labels.${lblLang}.json`, { priority: 'high' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
  }
  for (const key of ['1/1/0', '1/0/0', '1/1/1', '1/0/1']) {
    if (!pre.tiles[key]) {
      pre.tiles[key] = fetch(`${dataBase}/tiles-ov/${key}.pbf`, { priority: 'high' }).then((r) => (r.ok ? r.arrayBuffer() : new ArrayBuffer(0))).catch(() => null)
    }
  }
}
loadApp()
const firstImage = new Image()
firstImage.src = world.style.getPropertyValue('--world').slice(4, -1)
firstImage.decode().then(() => requestAnimationFrame(() => performance.mark('eu5-map-drag-ready')), () => {})
