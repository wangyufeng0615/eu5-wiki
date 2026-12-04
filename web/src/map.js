import maplibregl from 'maplibre-gl'
import { DEFAULT_CENTER, defaultMapZoom, MAX_TILE_ZOOM, OCEAN, WASTE, UNOWNED } from './map-data.js'

const GLYPHS = location.origin + '/glyphs/{fontstack}/{range}.pbf'
const FONT = ['Noto Sans Regular']
const FONT_BOLD = ['Noto Sans Medium']
const LAND = ['==', ['get', 'w'], false]
const SEA = ['==', ['get', 'w'], true]
const NONE = ['==', ['get', 'i'], -1]
const NO_OWNER = ['==', ['get', 'o'], -9]
const NO_MATCH = ['==', ['get', 'o'], -999]
const POLITICAL_FILL = ['to-color', ['get', 'p']]

function fillExpr(spec) {
  if (!spec) return POLITICAL_FILL
  const prop = Array.isArray(spec) ? 'i' : spec.prop
  const colors = Array.isArray(spec) ? spec : spec.colors
  const at = prop === 'i'
    ? ['at', ['get', 'i'], ['literal', colors]]
    : ['case', ['>=', ['get', prop], 0], ['at', ['get', prop], ['literal', colors]], '']
  return ['case', ['!=', at, ''], ['to-color', at], ['==', ['get', 'x'], true], WASTE, UNOWNED]
}

let ovProtoRegistered = false
let ovProtoBase = ''
function ensureOvProtocol(baseData) {
  ovProtoBase = baseData
  if (ovProtoRegistered) return
  ovProtoRegistered = true
  maplibregl.addProtocol('ov', async (params, abortController) => {
    const key = params.url.slice('ov://'.length)
    const pre = window.__eu5Pre?.tiles
    if (pre && pre[key]) {
      const p = pre[key]
      delete pre[key]
      const buf = await p
      if (buf) return { data: buf }
    }
    const res = await fetch(`${ovProtoBase}/tiles-ov/${key}.pbf`, { signal: abortController?.signal })
    if (!res.ok) return { data: new ArrayBuffer(0) }
    return { data: await res.arrayBuffer() }
  })
}

export async function createMap({ el, lang, data, view }) {
  const lblLang = lang === 'zh' ? 'zh' : 'en'
  const baseData = location.origin + data
  ensureOvProtocol(baseData)
  const labelsUrl = `${baseData}/labels.${lblLang}.json`
  const preLabels = window.__eu5Pre?.labels
  if (preLabels) delete window.__eu5Pre.labels
  const initialLabels = preLabels ? ((await preLabels) || labelsUrl) : labelsUrl

  // 核心加速：ov（通过零重复预取协议直取帧 0 内存缓存）、detail（z3..6）与 labels 直接写入初始 style
  const map = new maplibregl.Map({
    container: el,
    center: view?.center || DEFAULT_CENTER,
    zoom: view?.zoom ?? defaultMapZoom(),
    minZoom: 1.2,
    maxZoom: 10,
    attributionControl: { compact: true, customAttribution: lang === 'zh' ? '海岸线：Natural Earth' : 'Coastlines: Natural Earth' },
    localIdeographFontFamily: '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif',
    dragRotate: false,
    pitchWithRotate: false,
    style: {
      version: 8,
      glyphs: GLYPHS,
      sources: {
        ov: {
          type: 'vector',
          tiles: ['ov://{z}/{x}/{y}'],
          minzoom: 0,
          maxzoom: 2,
        },
        detail: {
          type: 'vector',
          tiles: [`${baseData}/tiles/{z}/{x}/{y}.pbf`],
          minzoom: 3,
          maxzoom: MAX_TILE_ZOOM,
          promoteId: { cells: 'i' },
        },
        labels: {
          type: 'geojson',
          data: initialLabels,
        },
      },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': OCEAN } },
        // 低缩放融合政治层（留在 detail 之下，放大跨越 z=3 时零蓝屏闪烁！）
        { id: 'ov-water', type: 'fill', source: 'ov', 'source-layer': 'regions', filter: SEA, paint: { 'fill-color': POLITICAL_FILL } },
        { id: 'ov-land', type: 'fill', source: 'ov', 'source-layer': 'regions', filter: LAND, paint: { 'fill-color': POLITICAL_FILL, 'fill-antialias': false } },
        { id: 'ov-dim', type: 'fill', source: 'ov', 'source-layer': 'regions', maxzoom: 3, filter: NO_MATCH, paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.7 } },
        { id: 'ov-country-line', type: 'line', source: 'ov', 'source-layer': 'regions', maxzoom: 3, filter: ['>=', ['get', 'o'], 0], paint: { 'line-color': '#5b5f66', 'line-opacity': 0.7, 'line-width': ['interpolate', ['linear'], ['zoom'], 1.2, 0.35, 3, 0.7] } },
        { id: 'ov-hl-line', type: 'line', source: 'ov', 'source-layer': 'regions', maxzoom: 3, filter: NO_OWNER, paint: { 'line-color': '#202122', 'line-width': 1.6 } },
        // 高缩放精细地块层（z >= 3 按视野按需加载）
        { id: 'water', type: 'fill', source: 'detail', 'source-layer': 'cells', minzoom: 3, filter: SEA, paint: { 'fill-color': POLITICAL_FILL } },
        { id: 'water-line', type: 'line', source: 'detail', 'source-layer': 'cells', minzoom: 3, filter: SEA, paint: { 'line-color': '#b4cad9', 'line-width': 0.6, 'line-opacity': 0.6 } },
        { id: 'land', type: 'fill', source: 'detail', 'source-layer': 'cells', minzoom: 3, filter: LAND, paint: { 'fill-color': POLITICAL_FILL, 'fill-antialias': false } },
        { id: 'dim', type: 'fill', source: 'detail', 'source-layer': 'cells', minzoom: 3, filter: NONE, paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.7 } },
        { id: 'cell-line', type: 'line', source: 'detail', 'source-layer': 'cells', minzoom: 3.5, filter: LAND, paint: { 'line-color': '#ffffff', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, 0, 5, 0.45, 8, 0.7], 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.3, 8, 1] } },
        { id: 'province-line', type: 'line', source: 'detail', 'source-layer': 'provinces', minzoom: 3, paint: { 'line-color': '#ffffff', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 3, 0.3, 6, 0.8], 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.4, 7, 1.4] } },
        { id: 'country-line', type: 'line', source: 'detail', 'source-layer': 'countries', minzoom: 3, paint: { 'line-color': '#5b5f66', 'line-opacity': 0.7, 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.7, 5, 1, 8, 1.8] } },
        { id: 'hl-line', type: 'line', source: 'detail', 'source-layer': 'countries', minzoom: 3, filter: NO_OWNER, paint: { 'line-color': '#202122', 'line-width': 1.6 } },
        { id: 'hover', type: 'line', source: 'detail', 'source-layer': 'cells', minzoom: 3, paint: { 'line-color': '#202122', 'line-width': ['case', ['boolean', ['feature-state', 'hover'], false], 1.4, 0] } },
        { id: 'sel-fill', type: 'fill', source: 'detail', 'source-layer': 'cells', minzoom: 3, paint: { 'fill-color': '#d33', 'fill-opacity': ['case', ['boolean', ['feature-state', 'sel'], false], 0.35, 0] } },
        { id: 'sel', type: 'line', source: 'detail', 'source-layer': 'cells', minzoom: 3, paint: { 'line-color': '#b32424', 'line-width': ['case', ['boolean', ['feature-state', 'sel'], false], 2.2, 0] } },
        // 国名标注（与 ov 瓦片帧 0 并行拉取）
        {
          id: 'country-labels', type: 'symbol', source: 'labels',
          filter: ['>', ['get', 'a'], 0],
          layout: {
            'visibility': 'visible',
            'text-field': ['get', 'n'],
            'text-font': FONT_BOLD,
            'symbol-sort-key': ['-', 0, ['get', 'a']],
            'text-size': ['interpolate', ['linear'], ['zoom'],
              2, ['interpolate', ['linear'], ['get', 'a'], 20000, 7, 300000, 11, 3000000, 17],
              6, ['interpolate', ['linear'], ['get', 'a'], 500, 10, 20000, 15, 300000, 23]],
            'text-letter-spacing': 0.04, 'text-max-width': 8, 'text-padding': 4,
          },
          paint: { 'text-color': '#202122', 'text-halo-color': 'rgba(255,255,255,0.8)', 'text-halo-width': 1.3, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 7.5, 1, 8.5, 0] },
        },
      ],
    },
  })
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
  if (import.meta.env.DEV) window.__map = map

  const styleReady = map.isStyleLoaded() ? Promise.resolve() : map.once('style.load')

  function activeVectorSource() {
    if (map.getZoom() >= 3) return 'detail'
    if (api.layer === 'culture' && map.getSource('ov-cul')) return 'ov-cul'
    if (api.layer === 'religion' && map.getSource('ov-rel')) return 'ov-rel'
    return 'ov'
  }

  const waitForSource = (srcId) => new Promise((resolve) => {
    if (map.getSource(srcId) && map.isSourceLoaded(srcId)) { resolve(true); return }
    let failed = false, done = false
    const finish = (ok) => {
      if (done) return
      done = true
      clearTimeout(timer)
      map.off('render', onCheck)
      map.off('sourcedata', onCheck)
      map.off('idle', onIdle)
      map.off('error', onError)
      resolve(ok)
    }
    const onError = (e) => {
      if (e.sourceId === srcId) { failed = true; console.error(e.error) }
    }
    const onCheck = () => {
      if (map.getSource(srcId) && map.isSourceLoaded(srcId)) finish(!failed)
    }
    const onIdle = () => {
      if (map.getSource(srcId) && map.isSourceLoaded(srcId)) finish(!failed)
    }
    // 兜底超时避免极端网络卡死预览态
    const timer = setTimeout(() => finish(!failed), 12000)
    map.on('error', onError)
    map.on('render', onCheck)
    map.on('sourcedata', onCheck)
    map.on('idle', onIdle)
    map.triggerRepaint()
  })

  const ready = styleReady.then(() => waitForSource(activeVectorSource()))

  let hovered = null
  let selected = null
  let locs = null
  let catTable = null
  let pointsAttached = false
  let countryLabels = true
  let pinMarker = null
  let busyTimer = null
  let isBusy = false

  const api = {
    styleReady, ready, layer: 'country',
    onPickCell: null, onPickGeo: null,
    onHoverCell: null, onHoverRegion: null, onLeave: null,
    onNeedIndex: null, onLoadingChange: null,
  }
  const tileFeature = (id) => ({ source: 'detail', sourceLayer: 'cells', id })

  // 监测缩放/切换图层后的瓦片加载状态，驱动非阻塞加载动效
  function setBusy(next) {
    if (isBusy === next) return
    isBusy = next
    api.onLoadingChange?.(next)
  }
  map.on('dataloading', (e) => {
    if (e.dataType !== 'source') return
    if (e.sourceId !== 'detail' && e.sourceId !== 'ov-cul' && e.sourceId !== 'ov-rel') return
    clearTimeout(busyTimer)
    busyTimer = setTimeout(() => {
      const s = activeVectorSource()
      if (map.getSource(s) && !map.isSourceLoaded(s)) setBusy(true)
    }, 120)
  })
  map.on('idle', () => {
    clearTimeout(busyTimer)
    setBusy(false)
  })
  map.on('sourcedata', (e) => {
    if (e.isSourceLoaded && e.sourceId === activeVectorSource()) {
      clearTimeout(busyTimer)
      setBusy(false)
    }
  })

  // 懒加载文化/宗教低缩放融合源（仅在用户切换图层时才添加与请求）
  function ensureOvTheme(kind) {
    const srcId = kind === 'culture' ? 'ov-cul' : 'ov-rel'
    const dir = kind === 'culture' ? 'tiles-cul' : 'tiles-rel'
    if (map.getSource(srcId)) return
    map.addSource(srcId, { type: 'vector', tiles: [`${baseData}/${dir}/{z}/{x}/{y}.pbf`], minzoom: 0, maxzoom: 2 })
    // 插在 detail 的 water 之下，保持 z>=3 时 detail 无缝盖在上面
    const before = 'water'
    map.addLayer({ id: `${srcId}-land`, type: 'fill', source: srcId, 'source-layer': 'regions', filter: LAND, layout: { visibility: 'none' }, paint: { 'fill-color': POLITICAL_FILL, 'fill-antialias': false } }, before)
    map.addLayer({ id: `${srcId}-water`, type: 'fill', source: srcId, 'source-layer': 'regions', filter: SEA, layout: { visibility: 'none' }, paint: { 'fill-color': POLITICAL_FILL } }, before)
    map.addLayer({ id: `${srcId}-dim`, type: 'fill', source: srcId, 'source-layer': 'regions', maxzoom: 3, filter: NO_MATCH, layout: { visibility: 'none' }, paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.7 } }, before)
  }

  function attachPoints() {
    if (pointsAttached || map.getZoom() < 4.5) return
    if (!locs || !catTable) { api.onNeedIndex?.(); return }
    pointsAttached = true
    const features = []
    for (let k = 0; k < locs.length; k++) {
      const l = locs[k]
      if (catTable[l[2]] !== 'ownable_land') continue
      features.push({ type: 'Feature', properties: { name: l[1] }, geometry: { type: 'Point', coordinates: [l[3], l[4]] } })
    }
    map.addSource('points', { type: 'geojson', data: { type: 'FeatureCollection', features } })
    map.addLayer({
      id: 'loc-labels', type: 'symbol', source: 'points', minzoom: 5.4,
      layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 5.4, 10, 9, 13], 'text-padding': 3 },
      paint: { 'text-color': '#3a3d42', 'text-halo-color': 'rgba(255,255,255,0.75)', 'text-halo-width': 1.1 },
    })
  }

  // 放大到 z >= 3 时开始后台按需加载地块索引，低缩放不浪费 200+ KB 带宽
  map.on('zoom', () => {
    const z = map.getZoom()
    if (z >= 3) api.onNeedIndex?.()
    if (z >= 4.5) attachPoints()
    if (z >= 3 && pinMarker) { pinMarker.remove(); pinMarker = null }
  })

  function setHover(i) {
    if (hovered === i) return
    if (hovered != null) map.setFeatureState(tileFeature(hovered), { hover: false })
    hovered = i
    if (i != null) map.setFeatureState(tileFeature(i), { hover: true })
  }

  let hoverRaf = 0, hoverPending = null
  const flushHover = () => {
    hoverRaf = 0
    const p = hoverPending
    if (!p) return
    if (p.cell != null) {
      setHover(p.cell)
      api.onHoverCell?.(p.cell, p.x, p.y)
    } else {
      setHover(null)
      api.onHoverRegion?.(p.layer, p.val, p.x, p.y)
    }
  }

  map.on('mousemove', (e) => {
    const z = map.getZoom()
    if (z >= 3) {
      const f = map.queryRenderedFeatures(e.point, { layers: ['land', 'water'] })[0]
      if (f && f.properties?.i != null) {
        map.getCanvas().style.cursor = 'pointer'
        hoverPending = { cell: f.properties.i, x: e.originalEvent.clientX, y: e.originalEvent.clientY }
        if (!hoverRaf) hoverRaf = requestAnimationFrame(flushHover)
        return
      }
    }
    const ovLayer = api.layer === 'culture' && map.getLayer('ov-cul-land') ? 'ov-cul-land'
      : api.layer === 'religion' && map.getLayer('ov-rel-land') ? 'ov-rel-land'
      : 'ov-land'
    const propKey = ovLayer === 'ov-cul-land' ? 'c' : ovLayer === 'ov-rel-land' ? 'r' : 'o'
    const ovf = map.queryRenderedFeatures(e.point, { layers: [ovLayer] })[0]
    if (ovf) {
      map.getCanvas().style.cursor = 'pointer'
      hoverPending = { cell: null, layer: api.layer, val: ovf.properties?.[propKey], x: e.originalEvent.clientX, y: e.originalEvent.clientY }
      if (!hoverRaf) hoverRaf = requestAnimationFrame(flushHover)
      return
    }
    hoverPending = null
    if (hoverRaf) { cancelAnimationFrame(hoverRaf); hoverRaf = 0 }
    setHover(null)
    map.getCanvas().style.cursor = ''
    api.onLeave?.()
  })

  map.getCanvas().addEventListener('mouseleave', () => {
    hoverPending = null
    if (hoverRaf) { cancelAnimationFrame(hoverRaf); hoverRaf = 0 }
    setHover(null)
    map.getCanvas().style.cursor = ''
    api.onLeave?.()
  })

  map.on('click', (e) => {
    if (map.getZoom() >= 3) {
      const f = map.queryRenderedFeatures(e.point, { layers: ['land', 'water'] })[0]
      if (f && f.properties?.i != null) {
        if (pinMarker) { pinMarker.remove(); pinMarker = null }
        api.onPickCell?.(f.properties.i)
        return
      }
    }
    api.onPickGeo?.(e.lngLat)
  })

  function bounds(pred) {
    if (!locs) return null
    let minX = 180, minY = 90, maxX = -180, maxY = -90
    for (let i = 0; i < locs.length; i++) {
      const l = locs[i]
      if (!pred(l, i)) continue
      minX = Math.min(minX, l[3]); maxX = Math.max(maxX, l[3]); minY = Math.min(minY, l[4]); maxY = Math.max(maxY, l[4])
    }
    return minX <= maxX && maxX - minX < 200 ? [[minX, minY], [maxX, maxY]] : null
  }

  Object.assign(api, {
    getZoom: () => map.getZoom(),
    easeTo: (opts) => map.easeTo(opts),
    setPin(lngLat) {
      if (!pinMarker) {
        const dot = document.createElement('div')
        dot.className = 'map-pin-dot'
        pinMarker = new maplibregl.Marker({ element: dot }).setLngLat(lngLat).addTo(map)
      } else {
        pinMarker.setLngLat(lngLat)
      }
    },
    clearPin() { if (pinMarker) { pinMarker.remove(); pinMarker = null } },
    setIndex(idx) {
      if (locs) return
      locs = idx.locs
      catTable = idx.category
      ready.then(() => {
        if (!pointsAttached && map.getZoom() >= 4.5) attachPoints()
      })
    },
    async setColors(name, spec, options) {
      if (api.layer === name) return
      api.layer = name
      countryLabels = options.countryLabels
      await styleReady
      // 同步低缩放融合层可见性
      const showOvPol = name === 'country' || name === 'location'
      const showOvCul = name === 'culture'
      const showOvRel = name === 'religion'
      if (showOvCul) ensureOvTheme('culture')
      if (showOvRel) ensureOvTheme('religion')
      for (const id of ['ov-land', 'ov-water', 'ov-dim']) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', showOvPol ? 'visible' : 'none')
      }
      for (const id of ['ov-cul-land', 'ov-cul-water', 'ov-cul-dim']) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', showOvCul ? 'visible' : 'none')
      }
      for (const id of ['ov-rel-land', 'ov-rel-water', 'ov-rel-dim']) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', showOvRel ? 'visible' : 'none')
      }
      // 精细层染色
      map.setPaintProperty('land', 'fill-color', fillExpr(spec))
      if (map.getLayer('country-labels')) map.setLayoutProperty('country-labels', 'visibility', countryLabels ? 'visible' : 'none')
      map.setPaintProperty('country-line', 'line-opacity', countryLabels ? 0.7 : 0.35)
      map.setPaintProperty('ov-country-line', 'line-opacity', countryLabels ? 0.7 : 0.28)
      if (map.getZoom() < 3 && (showOvCul || showOvRel)) {
        await waitForSource(showOvCul ? 'ov-cul' : 'ov-rel')
      }
    },
    select(i) {
      if (selected != null) map.setFeatureState(tileFeature(selected), { sel: false })
      selected = i
      if (i != null) map.setFeatureState(tileFeature(i), { sel: true })
    },
    highlight(key, vals, { fit = true, animate = false, maxZoom = 6 } = {}) {
      if (!key) {
        map.setFilter('dim', NONE)
        map.setFilter('hl-line', NO_OWNER)
        map.setFilter('ov-dim', NO_MATCH)
        map.setFilter('ov-hl-line', NO_OWNER)
        if (map.getLayer('ov-cul-dim')) map.setFilter('ov-cul-dim', NO_MATCH)
        if (map.getLayer('ov-rel-dim')) map.setFilter('ov-rel-dim', NO_MATCH)
        return
      }
      const list = vals.filter((v) => v != null)
      const inSet = ['in', ['get', key], ['literal', list]]
      map.setFilter('dim', ['all', LAND, ['!', inSet]])
      map.setFilter('hl-line', key === 'o' ? inSet : NO_OWNER)
      if (key === 'o') {
        map.setFilter('ov-dim', ['all', LAND, ['!', inSet]])
        map.setFilter('ov-hl-line', inSet)
      } else if (key === 'c' && map.getLayer('ov-cul-dim')) {
        map.setFilter('ov-cul-dim', ['all', LAND, ['!', inSet]])
      } else if (key === 'r' && map.getLayer('ov-rel-dim')) {
        map.setFilter('ov-rel-dim', ['all', LAND, ['!', inSet]])
      }
      if (!fit) return
      const set = new Set(list)
      const col = { o: 5, c: 6, r: 7 }[key]
      const b = bounds((l, i) => set.has(key === 'i' ? i : l[col]))
      if (b) map.fitBounds(b, { padding: 24, maxZoom, animate })
    },
    focusLoc(i, zoom = 5, animate = false) {
      if (!locs?.[i]) return
      const l = locs[i]
      const opts = { center: [l[3], l[4]], zoom: Math.max(zoom, animate ? map.getZoom() : 0) }
      animate ? map.flyTo({ ...opts, duration: 800 }) : map.jumpTo(opts)
    },
    focusLngLat(ll, zoom = 5) { map.jumpTo({ center: ll, zoom }) },
    view(center, zoom) { map.jumpTo({ center, zoom }) },
    async showView(v) {
      await styleReady
      if (v) map.jumpTo(v)
      return waitForSource(activeVectorSource())
    },
    mount(target) {
      if (el.parentElement !== target) target.appendChild(el)
      map.resize()
    },
  })
  return api
}
