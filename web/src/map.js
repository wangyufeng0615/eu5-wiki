import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { DEFAULT_CENTER, defaultMapZoom, MAX_TILE_ZOOM, OCEAN, WASTE, UNOWNED } from './map-data.js'

// 西文字形从本站加载。中文标签使用本地字体。
const GLYPHS = location.origin + '/glyphs/{fontstack}/{range}.pbf'
const FONT = ['Noto Sans Regular']
const FONT_BOLD = ['Noto Sans Medium']
const LAND = ['==', ['get', 'w'], false]
const SEA = ['==', ['get', 'w'], true]
const NONE = ['==', ['get', 'i'], -1]
const NO_OWNER = ['==', ['get', 'o'], -9]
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

const DETAIL_LAYERS = [
  { id: 'water', type: 'fill', source: 'cells', filter: SEA, paint: { 'fill-color': POLITICAL_FILL } },
  { id: 'water-line', type: 'line', source: 'cells', filter: SEA, minzoom: 3, paint: { 'line-color': '#b4cad9', 'line-width': 0.6, 'line-opacity': 0.6 } },
  { id: 'land', type: 'fill', source: 'cells', filter: LAND, paint: { 'fill-color': POLITICAL_FILL, 'fill-antialias': false } },
  { id: 'dim', type: 'fill', source: 'cells', filter: NONE, paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.7 } },
  { id: 'cell-line', type: 'line', source: 'cells', filter: LAND, minzoom: 3.5, paint: { 'line-color': '#ffffff', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 3.5, 0, 5, 0.45, 8, 0.7], 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.3, 8, 1] } },
  { id: 'province-line', type: 'line', source: 'provinces', minzoom: 3, paint: { 'line-color': '#ffffff', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 3, 0.3, 6, 0.8], 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.4, 7, 1.4] } },
  { id: 'country-line', type: 'line', source: 'countries', paint: { 'line-color': '#5b5f66', 'line-opacity': 0.7, 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.4, 5, 1, 8, 1.8] } },
  { id: 'hl-line', type: 'line', source: 'countries', filter: NO_OWNER, paint: { 'line-color': '#202122', 'line-width': 1.6 } },
  { id: 'hover', type: 'line', source: 'cells', paint: { 'line-color': '#202122', 'line-width': ['case', ['boolean', ['feature-state', 'hover'], false], 1.4, 0] } },
  { id: 'sel-fill', type: 'fill', source: 'cells', paint: { 'fill-color': '#d33', 'fill-opacity': ['case', ['boolean', ['feature-state', 'sel'], false], 0.35, 0] } },
  { id: 'sel', type: 'line', source: 'cells', paint: { 'line-color': '#b32424', 'line-width': ['case', ['boolean', ['feature-state', 'sel'], false], 2.2, 0] } },
]

export function createMap({ el, lang, data, view }) {
  const map = new maplibregl.Map({
    container: el,
    center: view?.center || DEFAULT_CENTER, zoom: view?.zoom ?? defaultMapZoom(), minZoom: 1.2, maxZoom: 10,
    attributionControl: { compact: true, customAttribution: lang === 'zh' ? '海岸线：Natural Earth' : 'Coastlines: Natural Earth' },
    localIdeographFontFamily: '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif',
    dragRotate: false, pitchWithRotate: false,
    style: {
      version: 8,
      glyphs: GLYPHS,
      sources: {},
      layers: [{ id: 'bg', type: 'background', paint: { 'background-color': OCEAN } }],
    },
  })
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
  if (import.meta.env.DEV) window.__map = map

  const styleReady = map.once('load').then(() => {
    map.addSource('detail', {
      type: 'vector', tiles: [location.origin + data + '/tiles/{z}/{x}/{y}.pbf'], maxzoom: MAX_TILE_ZOOM,
      promoteId: { cells: 'i' },
    })
    for (const { source, ...layer } of DETAIL_LAYERS) map.addLayer({ ...layer, source: 'detail', 'source-layer': source })
  })
  const waitForTiles = () => new Promise((resolve) => {
    if (map.getSource('detail') && map.isSourceLoaded('detail')) { resolve(true); return }
    let detailFailed = false
    let done = false
    const finish = (ok) => {
      if (done) return
      done = true
      map.off('render', onCheck)
      map.off('sourcedata', onCheck)
      map.off('idle', onIdle)
      map.off('error', onError)
      resolve(ok)
    }
    const onError = (e) => {
      if (e.sourceId === 'detail') {
        detailFailed = true
        console.error(e.error)
      }
    }
    const onCheck = () => {
      if (map.getSource('detail') && map.isSourceLoaded('detail')) finish(!detailFailed)
    }
    const onIdle = () => {
      if (map.getSource('detail') && map.isSourceLoaded('detail')) finish(!detailFailed)
    }
    map.on('error', onError)
    map.on('render', onCheck)
    map.on('sourcedata', onCheck)
    map.on('idle', onIdle)
    map.triggerRepaint()
  })
  const ready = styleReady.then(waitForTiles)

  let hovered = null
  let selected = null
  let locs = null
  let catTable = null
  let pointsAttached = false
  let countryLabels = true
  const api = { styleReady, ready, layer: 'country', onPick: null, onHover: null, onLeave: null, onNeedIndex: null }
  const tileFeature = (id) => ({ source: 'detail', sourceLayer: 'cells', id })

  function attachPoints() {
    if (pointsAttached || map.getZoom() < 4.5) return
    if (!locs || !catTable) { api.onNeedIndex?.(); return }
    pointsAttached = true
    map.off('zoom', attachPoints)
    const features = []
    for (let k = 0; k < locs.length; k++) {
      const l = locs[k]
      if (catTable[l[3]] !== 'ownable_land') continue
      features.push({ type: 'Feature', properties: { name: lang === 'zh' ? l[2] : l[1] }, geometry: { type: 'Point', coordinates: [l[4], l[5]] } })
    }
    map.addSource('points', { type: 'geojson', data: { type: 'FeatureCollection', features } })
    map.addLayer({
      id: 'loc-labels', type: 'symbol', source: 'points', minzoom: 5.4,
      layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 5.4, 10, 9, 13], 'text-padding': 3 },
      paint: { 'text-color': '#3a3d42', 'text-halo-color': 'rgba(255,255,255,0.75)', 'text-halo-width': 1.1 },
    })
  }

  // 国名标注直接用 labels.json 里的中英文名，不再等待 idx-map.json
  ready.then(() => {
    if (!map.getSource('labels')) {
      map.addSource('labels', { type: 'geojson', data: location.origin + data + '/labels.json' })
      map.addLayer({
        id: 'country-labels', type: 'symbol', source: 'labels',
        filter: ['>', ['get', 'a'], 0],
        layout: {
          'visibility': countryLabels ? 'visible' : 'none',
          'text-field': ['coalesce', ['get', lang === 'zh' ? 'zh' : 'en'], ['get', 'en'], ''],
          'text-font': FONT_BOLD,
          'symbol-sort-key': ['-', 0, ['get', 'a']],
          'text-size': ['interpolate', ['linear'], ['zoom'],
            2, ['interpolate', ['linear'], ['get', 'a'], 20000, 7, 300000, 11, 3000000, 17],
            6, ['interpolate', ['linear'], ['get', 'a'], 500, 10, 20000, 15, 300000, 23]],
          'text-letter-spacing': 0.04, 'text-max-width': 8, 'text-padding': 4,
        },
        paint: { 'text-color': '#202122', 'text-halo-color': 'rgba(255,255,255,0.8)', 'text-halo-width': 1.3, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 7.5, 1, 8.5, 0] },
      })
    }
    if (map.getZoom() >= 4.5) attachPoints()
    else map.on('zoom', attachPoints)
  })

  function setHover(i) {
    if (hovered === i) return
    if (hovered != null) map.setFeatureState(tileFeature(hovered), { hover: false })
    hovered = i
    if (i != null) map.setFeatureState(tileFeature(i), { hover: true })
  }
  styleReady.then(() => {
    let hoverRaf = 0, hoverPending = null
    const flushHover = () => {
      hoverRaf = 0
      const p = hoverPending
      if (!p) return
      setHover(p.i)
      api.onHover?.(p.i, p.x, p.y)
    }
    for (const layer of ['land', 'water']) {
      map.on('mousemove', layer, (e) => {
        const f = e.features[0]
        if (!f) return
        map.getCanvas().style.cursor = 'pointer'
        hoverPending = { i: f.properties.i, x: e.originalEvent.clientX, y: e.originalEvent.clientY }
        if (!hoverRaf) hoverRaf = requestAnimationFrame(flushHover)
      })
      map.on('mouseleave', layer, () => {
        hoverPending = null
        if (hoverRaf) { cancelAnimationFrame(hoverRaf); hoverRaf = 0 }
        setHover(null); map.getCanvas().style.cursor = ''; api.onLeave?.()
      })
    }
    map.on('click', (e) => {
      const f = map.queryRenderedFeatures(e.point, { layers: ['land', 'water'] })[0]
      if (f) api.onPick?.(f.properties.i)
    })
  })

  function bounds(pred) {
    let minX = 180, minY = 90, maxX = -180, maxY = -90
    locs.forEach((l, i) => {
      if (!pred(l, i)) return
      minX = Math.min(minX, l[4]); maxX = Math.max(maxX, l[4]); minY = Math.min(minY, l[5]); maxY = Math.max(maxY, l[5])
    })
    return minX <= maxX && maxX - minX < 200 ? [[minX, minY], [maxX, maxY]] : null
  }

  Object.assign(api, {
    setIndex(idx) {
      if (locs) return
      locs = idx.locs
      catTable = idx.tables.category
      ready.then(() => {
        if (pointsAttached) return
        if (map.getZoom() >= 4.5) attachPoints()
        else map.on('zoom', attachPoints)
      })
    },
    setColors(name, spec, options) {
      if (api.layer === name) return
      api.layer = name
      countryLabels = options.countryLabels
      map.setPaintProperty('land', 'fill-color', fillExpr(spec))
      if (map.getLayer('country-labels')) map.setLayoutProperty('country-labels', 'visibility', countryLabels ? 'visible' : 'none')
      map.setPaintProperty('country-line', 'line-opacity', countryLabels ? 0.7 : 0.35)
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
        return
      }
      const list = vals.filter((v) => v != null)
      const inSet = ['in', ['get', key], ['literal', list]]
      map.setFilter('dim', ['all', LAND, ['!', inSet]])
      map.setFilter('hl-line', key === 'o' ? inSet : NO_OWNER)
      if (!fit) return
      const set = new Set(list)
      const col = { o: 6, c: 7, r: 8 }[key]
      const b = bounds((l, i) => set.has(key === 'i' ? i : l[col]))
      if (b) map.fitBounds(b, { padding: 24, maxZoom, animate })
    },
    focusLoc(i, zoom = 5, animate = false) {
      const l = locs[i]
      const opts = { center: [l[4], l[5]], zoom: Math.max(zoom, animate ? map.getZoom() : 0) }
      animate ? map.flyTo({ ...opts, duration: 800 }) : map.jumpTo(opts)
    },
    async focusGeo(lon, lat, zoom = 5) {
      await styleReady
      map.jumpTo({ center: [lon, lat], zoom })
      await waitForTiles()
      const pt = map.project([lon, lat])
      const f = map.queryRenderedFeatures(pt, { layers: ['land', 'water'] })[0]
      if (f) api.select(f.properties.i)
    },
    view(center, zoom) { map.jumpTo({ center, zoom }) },
    async showView(view) {
      await styleReady
      map.jumpTo(view)
      return waitForTiles()
    },
    mount(target) {
      if (el.parentElement !== target) target.appendChild(el)
      map.resize()
    },
  })
  return api
}
