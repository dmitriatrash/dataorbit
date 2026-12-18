import { useEffect, useRef, useCallback, useLayoutEffect } from 'react'
import maplibregl from 'maplibre-gl'
import { HEATMAP_COLOR_EXPR, getHeatmapRadiusAtZoom } from './heatmapColors'
import { BASEMAPS, boundaryOutlineColor, naStateLineColor } from './basemaps'
import {
  NA_ADMIN1_SOURCE_ID,
  NA_STATE_LAYER_ID,
  NATURAL_EARTH_ADMIN1_GEOJSON,
  NA_ADMIN1_FILTER,
} from './naStateBoundaries'
import { valueColorExpression } from './dataset'
import { DEFAULT_MAP_VIEW } from './mapViewDefaults'

const SOURCE_ID = 'nc-data'
const LAYER_ID  = 'nc-heatmap'
const BASEMAP_SOURCE_ID = 'basemap'

const EMPTY_FC = { type:'FeatureCollection', features:[] }

export default function GlobeMap({
  geojson,
  renderMode = 'values',
  colorRange = [0, 1],
  sourceRange = [0, 1],
  point,
  onInspect,
  radius,
  detailBoost,
  noSmoothing = false,
  intensity,
  opacity,
  boundaryOpacity,
  basemap = 'dark',
  viewMode = 'globe',
  showNaStateBorders = false,
  gridMetrics,
  resetSignal = 0,
  /** Fired when the map is ready (and null on teardown). Used to coordinate UI scroll vs map wheel-zoom. */
  onMapReady,
}) {
  const containerRef = useRef(null)
  const mapRef       = useRef(null)
  const loadedRef    = useRef(false)
  const inspectionRef = useRef(onInspect)
  const onMapReadyRef = useRef(onMapReady)
  const paintRef = useRef({ radius, detailBoost, noSmoothing, intensity, opacity, boundaryOpacity, basemap, renderMode, colorRange, sourceRange })
  const viewRef       = useRef({ basemap, viewMode, showNaStateBorders })
  const gridRef       = useRef(gridMetrics)
  useLayoutEffect(() => {
    inspectionRef.current = onInspect
    onMapReadyRef.current = onMapReady
    paintRef.current = { radius, detailBoost, noSmoothing, intensity, opacity, boundaryOpacity, basemap, renderMode, colorRange, sourceRange }
    viewRef.current = { basemap, viewMode, showNaStateBorders }
    gridRef.current = gridMetrics
  }, [radius, detailBoost, noSmoothing, intensity, opacity, boundaryOpacity, basemap, viewMode, showNaStateBorders, gridMetrics, onMapReady, onInspect, renderMode, colorRange, sourceRange])

  const computeGridMinRadius = useCallback((map, detail) => {
    const metrics = gridRef.current
    if (!metrics) return null
    const { centerLat, centerLon, stepLatDeg, stepLonDeg } = metrics
    if (!Number.isFinite(centerLat) || !Number.isFinite(centerLon)) return null
    if (!Number.isFinite(stepLatDeg) || !Number.isFinite(stepLonDeg)) return null
    const base = map.project([centerLon, centerLat])
    const pxLon = map.project([centerLon + stepLonDeg, centerLat])
    const pxLat = map.project([centerLon, centerLat + stepLatDeg])
    const dx = Math.hypot(pxLon.x - base.x, pxLon.y - base.y)
    const dy = Math.hypot(pxLat.x - base.x, pxLat.y - base.y)
    const spacing = Math.max(dx, dy)
    if (!Number.isFinite(spacing) || spacing <= 0) return null
    const overlap = Math.max(0.18, 0.82 * (1 - detail * 0.78))
    const min = spacing * overlap
    return Math.max(2, Math.min(60, min))
  }, [])

  const computeRadiusAtZoom = useCallback((map) => {
    const p = paintRef.current
    if (p.noSmoothing) {
      return Math.max(1, p.radius)
    }
    const z = map.getZoom()
    const base = getHeatmapRadiusAtZoom(p.radius, p.detailBoost, z)
    const minFromGrid = computeGridMinRadius(map, Math.min(1, Math.max(0, p.detailBoost)))
    return minFromGrid ? Math.max(base, minFromGrid) : base
  }, [computeGridMinRadius])

  const applyHeatAndBoundary = useCallback((map) => {
    const p = paintRef.current
    const op = p.boundaryOpacity / 100
    const outline = boundaryOutlineColor(p.basemap, op)
    map.setLayoutProperty(LAYER_ID, 'visibility', p.renderMode === 'density' ? 'visible' : 'none')
    map.setLayoutProperty('nc-values', 'visibility', p.renderMode === 'values' ? 'visible' : 'none')
    map.setPaintProperty('nc-values', 'circle-color', valueColorExpression(...p.colorRange))
    map.setPaintProperty('nc-values', 'circle-opacity', p.opacity / 100)
    const [lo, hi] = p.sourceRange
    map.setPaintProperty(LAYER_ID, 'heatmap-weight', lo === hi ? 1 : ['interpolate', ['linear'], ['get', 'value'], lo, 0.05, hi, 1])
    map.setPaintProperty(LAYER_ID, 'heatmap-radius',    computeRadiusAtZoom(map))
    map.setPaintProperty(LAYER_ID, 'heatmap-intensity', p.intensity)
    map.setPaintProperty(LAYER_ID, 'heatmap-opacity',   p.opacity / 100)
    map.setPaintProperty('country-border', 'fill-outline-color', outline)
  }, [computeRadiusAtZoom])

  const applyBasemap = useCallback((map, basemapId) => {
    const cfg = BASEMAPS[basemapId]
    const src = map.getSource(BASEMAP_SOURCE_ID)
    if (src && typeof src.setTiles === 'function') {
      src.setTiles(cfg.tiles)
    }
    if (map.getLayer('bg')) {
      map.setPaintProperty('bg', 'background-color', cfg.background)
    }
  }, [])

  const applyProjection = useCallback((map, mode) => {
    const globe = mode === 'globe'
    map.setProjection(globe ? { type: 'globe' } : { type: 'mercator' })
    if (!globe) {
      map.easeTo({ pitch: 0, duration: 500, essential: true })
    }
  }, [])

  const applyNaStateBorders = useCallback((map, visible, basemapId) => {
    if (!map.getLayer(NA_STATE_LAYER_ID)) return
    map.setLayoutProperty(NA_STATE_LAYER_ID, 'visibility', visible ? 'visible' : 'none')
    map.setPaintProperty(NA_STATE_LAYER_ID, 'line-color', naStateLineColor(basemapId))
  }, [])

  // ── Init map once (first-render basemap / viewMode only for style snapshot) ─
  useEffect(() => {
    if (mapRef.current) return

    const initialBasemap = viewRef.current.basemap
    const initialViewMode = viewRef.current.viewMode
    const initial = BASEMAPS[initialBasemap] ?? BASEMAPS.dark

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
        sources: {
          [BASEMAP_SOURCE_ID]: {
            type: 'raster',
            tiles: initial.tiles,
            tileSize: 256,
            attribution: initial.attribution,
          },
          admin: {
            type: 'vector',
            url: 'https://demotiles.maplibre.org/tiles/tiles.json',
          },
          [SOURCE_ID]: {
            type: 'geojson',
            data: EMPTY_FC,
          },
          'nc-selection': { type: 'geojson', data: EMPTY_FC },
          [NA_ADMIN1_SOURCE_ID]: {
            type: 'geojson',
            data: NATURAL_EARTH_ADMIN1_GEOJSON,
          },
        },
        layers: [
          { id:'bg', type:'background', paint:{ 'background-color': initial.background } },
          { id:'base', type:'raster', source: BASEMAP_SOURCE_ID, paint:{ 'raster-opacity':1 } },

          {
            id: LAYER_ID,
            type: 'heatmap',
            source: SOURCE_ID,
            maxzoom: 12,
            paint: {
              'heatmap-weight':     1,
              'heatmap-intensity':  intensity,
              'heatmap-radius':     getHeatmapRadiusAtZoom(radius, detailBoost, DEFAULT_MAP_VIEW.zoom, { noSmoothing }),
              'heatmap-opacity':    opacity / 100,
              'heatmap-color':      HEATMAP_COLOR_EXPR,
            },
          },

          { id: 'nc-values', type: 'circle', source: SOURCE_ID, paint: { 'circle-radius': 3, 'circle-color': valueColorExpression(...colorRange), 'circle-opacity': opacity / 100, 'circle-stroke-width': 0, 'circle-blur': 0 } },
          { id: 'nc-selected-point', type: 'circle', source: 'nc-selection', paint: { 'circle-radius': 9, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } },
          {
            id: 'country-border',
            type: 'fill',
            source: 'admin',
            'source-layer': 'countries',
            paint: {
              'fill-color': 'rgba(0,0,0,0)',
              'fill-outline-color': boundaryOutlineColor(initialBasemap, boundaryOpacity / 100),
              'fill-antialias': true,
            },
          },

          {
            id: NA_STATE_LAYER_ID,
            type: 'line',
            source: NA_ADMIN1_SOURCE_ID,
            filter: NA_ADMIN1_FILTER,
            layout: {
              visibility: showNaStateBorders ? 'visible' : 'none',
            },
            paint: {
              'line-color': naStateLineColor(initialBasemap),
              'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.4, 4, 0.85, 8, 1.5],
              'line-opacity': 0.92,
              'line-dasharray': [1.2, 0.8],
            },
          },
        ],
      },
      center: DEFAULT_MAP_VIEW.center,
      zoom: DEFAULT_MAP_VIEW.zoom,
      projection: initialViewMode === 'globe' ? { type: 'globe' } : { type: 'mercator' },
      attributionControl: false,
    })

    map.addControl(new maplibregl.NavigationControl({ visualizePitch:true }), 'bottom-right')
    map.addControl(new maplibregl.AttributionControl({ compact:true }),       'bottom-left')

    map.on('load', () => {
      loadedRef.current = true
      applyBasemap(map, viewRef.current.basemap)
      applyProjection(map, viewRef.current.viewMode)
      applyNaStateBorders(map, viewRef.current.showNaStateBorders, viewRef.current.basemap)
      applyHeatAndBoundary(map)
      onMapReadyRef.current?.(map)
    })

    map.on('click', event => {
      const lon = ((event.lngLat.lng + 180) % 360 + 360) % 360 - 180
      inspectionRef.current?.(lon, event.lngLat.lat)
    })
    map.getCanvas().setAttribute('aria-label', 'Scientific data map. Use the Inspect panel to inspect values by keyboard.')
    mapRef.current = map
    return () => {
      onMapReadyRef.current?.(null)
      map.remove()
      mapRef.current = null
      loadedRef.current = false
    }
    // Single map instance; heatmap defaults are refreshed by applyHeatAndBoundary effect.
  }, [applyHeatAndBoundary, applyBasemap, applyProjection, applyNaStateBorders]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Update GeoJSON data when it changes ────────────────────────────────────
  const updateData = useCallback(() => {
    const map = mapRef.current
    if (!map || !loadedRef.current) return
    const src = map.getSource(SOURCE_ID)
    if (src) src.setData(geojson || EMPTY_FC)
  }, [geojson])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (loadedRef.current) {
      updateData()
    } else {
      map.once('load', updateData)
    }
    return () => map.off('load', updateData)
  }, [updateData])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const update = () => map.getSource('nc-selection')?.setData(point ? { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: point.coordinates }, properties: {} }] } : EMPTY_FC)
    if (loadedRef.current) update()
    else map.once('load', update)
    return () => map.off('load', update)
  }, [point])

  // ── Basemap tiles + background ─────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map || !loadedRef.current) return
    applyBasemap(map, basemap)
  }, [basemap, applyBasemap])

  // ── 2D / 3D projection ───────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map || !loadedRef.current) return
    applyProjection(map, viewMode)
  }, [viewMode, applyProjection])

  // ── Heatmap + boundary paint ───────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map || !loadedRef.current) return
    applyHeatAndBoundary(map)
  }, [radius, detailBoost, noSmoothing, intensity, opacity, boundaryOpacity, basemap, renderMode, colorRange, sourceRange, applyHeatAndBoundary])

  // ── Keep heatmap radius in sync with zoom ─────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map || !loadedRef.current) return
    let raf = 0
    const applyRadius = () => {
      raf = 0
      const m = mapRef.current
      if (!m || !loadedRef.current) return
      m.setPaintProperty(LAYER_ID, 'heatmap-radius', computeRadiusAtZoom(m))
    }
    const onZoom = () => {
      if (raf) return
      raf = requestAnimationFrame(applyRadius)
    }
    onZoom()
    map.on('zoom', onZoom)
    return () => {
      map.off('zoom', onZoom)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [computeRadiusAtZoom])

  // ── N. America state/province lines (all basemaps, opt-in) ─────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map || !loadedRef.current) return
    applyNaStateBorders(map, showNaStateBorders, basemap)
  }, [basemap, showNaStateBorders, applyNaStateBorders])

  // ── Reset camera to default (triggered from UI) ───────────────────────────
  useEffect(() => {
    if (resetSignal === 0) return
    const map = mapRef.current
    if (!map) return
    const apply = () => {
      const m = mapRef.current
      if (!m || !loadedRef.current) return
      m.easeTo({
        ...DEFAULT_MAP_VIEW,
        duration: 750,
        essential: true,
      })
    }
    if (loadedRef.current) apply()
    else map.once('load', apply)
  }, [resetSignal])

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-0 min-h-0 min-w-0"
      style={{ width:'100%', height:'100%' }}
    />
  )
}
