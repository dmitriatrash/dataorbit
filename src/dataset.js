// Shared scientific data model. Rendering samples never replace the source grid.
export function attributeText(value) {
  if (value == null) return ''
  if (typeof value === 'string') return value.replace(/\0/g, '').trim()
  return ArrayBuffer.isView(value) || Array.isArray(value) ? Array.from(value).join(', ') : String(value)
}

function numbers(value) {
  return value == null ? [] : (Array.isArray(value) || ArrayBuffer.isView(value) ? Array.from(value) : [value]).filter(v => typeof v === 'number')
}

export function decodeValues(raw, attributes = {}, type = '') {
  const unsigned = attributeText(attributes._Unsigned).toLowerCase() === 'true'
  const bits = { byte: 8, short: 16, int: 32, '<b': 8, '>b': 8, '<h': 16, '>h': 16, '<i': 32, '>i': 32 }[type]
  if (unsigned && !bits) throw new Error(`Unsigned packing for type "${type}" is not supported.`)
  const packed = value => unsigned && value < 0 ? value + 2 ** bits : value
  const missing = [...numbers(attributes._FillValue), ...numbers(attributes.missing_value)].map(packed)
  const scale = numbers(attributes.scale_factor)[0] ?? 1
  const offset = numbers(attributes.add_offset)[0] ?? 0
  const range = numbers(attributes.valid_range).map(packed)
  const low = range[0] ?? numbers(attributes.valid_min).map(packed)[0] ?? -Infinity
  const high = range[1] ?? numbers(attributes.valid_max).map(packed)[0] ?? Infinity
  return Float64Array.from(raw, value => {
    // Missing and validity attributes apply in the packed domain, before scaling.
    if (!Number.isFinite(value)) return NaN
    value = packed(value)
    if (missing.includes(value) || value < low || value > high) return NaN
    const decoded = value * scale + offset
    return Number.isFinite(decoded) ? decoded : NaN
  })
}

export function normalizeLongitude(lon) {
  if (!Number.isFinite(lon) || lon < -180 || lon > 360) return NaN
  return lon > 180 ? lon - 360 : lon
}

export function coordinateAt(dataset, index) {
  const lat = dataset.latitudes[dataset.coordinateMode === 'axes' ? Math.floor(index / dataset.nx) : index]
  const lon = normalizeLongitude(dataset.longitudes[dataset.coordinateMode === 'axes' ? index % dataset.nx : index])
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) ? [lon, lat] : null
}

export function createDataset(options) {
  const dataset = { ...options, values: decodeValues(options.rawValues, options.variable.attributes, options.variable.type) }
  delete dataset.rawValues
  const count = dataset.ny * dataset.nx
  if (dataset.values.length !== count) throw new Error('Data and coordinate grid sizes do not match.')
  let minValue = Infinity, maxValue = -Infinity, validCount = 0, missingCount = 0, invalidCoordinateCount = 0
  let south = Infinity, north = -Infinity, west = Infinity, east = -Infinity
  for (let index = 0; index < count; index++) {
    const coordinate = coordinateAt(dataset, index)
    const value = dataset.values[index]
    if (!Number.isFinite(value)) missingCount++
    if (!coordinate) { invalidCoordinateCount++; continue }
    const [lon, lat] = coordinate
    south = Math.min(south, lat); north = Math.max(north, lat)
    west = Math.min(west, lon); east = Math.max(east, lon)
    if (!Number.isFinite(value)) continue
    minValue = Math.min(minValue, value); maxValue = Math.max(maxValue, value); validCount++
  }
  if (!validCount) throw new Error(`No valid geolocated numeric samples in "${dataset.variable.name}".`)
  const centerIndex = Math.floor(dataset.ny / 2) * dataset.nx + Math.floor(dataset.nx / 2)
  const center = coordinateAt(dataset, centerIndex)
  const neighbors = [centerIndex - 1, centerIndex - dataset.nx].filter(index => index >= 0).map(index => coordinateAt(dataset, index)).filter(Boolean)
  if (center && neighbors.length) {
    const stepLonDeg = Math.max(...neighbors.map(c => { const delta = Math.abs(c[0] - center[0]); return Math.min(delta, 360 - delta) }))
    const stepLatDeg = Math.max(...neighbors.map(c => Math.abs(c[1] - center[1])))
    dataset.gridMetrics = { centerLon: center[0], centerLat: center[1], stepLonDeg, stepLatDeg }
  }
  dataset.summary = { minValue, maxValue, validCount, missingCount, invalidCoordinateCount, gridCellCount: count, south, north, west, east }
  return dataset
}

export function sampleDataset(dataset, maxPoints) {
  const stride = Math.max(1, Math.ceil(dataset.summary.validCount / maxPoints))
  const features = []
  let validIndex = 0
  for (let index = 0; index < dataset.values.length; index++) {
    const value = dataset.values[index]
    if (!Number.isFinite(value)) continue
    const coordinates = coordinateAt(dataset, index)
    if (!coordinates) continue
    if (validIndex++ % stride) continue
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { value, index } })
  }
  return { geojson: { type: 'FeatureCollection', features }, stride }
}

export function datasetMeta(dataset, maxPoints) {
  const { geojson, stride } = sampleDataset(dataset, maxPoints)
  const { variable, summary } = dataset
  return { geojson, meta: {
    ...summary,
    varName: variable.name,
    units: attributeText(variable.attributes.units) || '—',
    availableVariables: dataset.variables.filter(v => v.selectable).map(v => ({ name: v.name, label: attributeText(v.attributes.long_name) || v.name, units: attributeText(v.attributes.units) || '—' })),
    variableKind: /^ch\d+$/i.test(variable.name) ? 'channel' : 'variable',
    pointCount: geojson.features.length, subsampled: stride > 1, subsampleStride: stride,
    maxHeatmapFeatures: maxPoints, fileName: dataset.fileName, layerMode: 'grid',
    gridSize: { ny: dataset.ny, nx: dataset.nx }, gridMetrics: dataset.gridMetrics,
  } }
}

// Nearest spherical source coordinate, including missing cells. Never substitutes a
// nearby valid value for a missing sample, and never queries the rendered subset.
export function findNearestSample(dataset, longitude, latitude) {
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null
  const rad = Math.PI / 180
  let nearest = -1, best = Infinity
  for (let index = 0; index < dataset.values.length; index++) {
    const coordinate = coordinateAt(dataset, index)
    if (!coordinate) continue
    const [lon, lat] = coordinate
    const a = Math.sin((lat - latitude) * rad / 2) ** 2 + Math.cos(latitude * rad) * Math.cos(lat * rad) * Math.sin((lon - longitude) * rad / 2) ** 2
    if (a < best) { best = a; nearest = index }
  }
  if (nearest < 0) return null
  return { index: nearest, coordinates: coordinateAt(dataset, nearest), requested: [longitude, latitude], value: Number.isFinite(dataset.values[nearest]) ? dataset.values[nearest] : null,
    row: Math.floor(nearest / dataset.nx), column: nearest % dataset.nx,
    distanceKm: 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, best)))) }
}

export function formatValue(value) {
  if (!Number.isFinite(value)) return '—'
  if (value === 0) return '0'
  return Math.abs(value) < 0.001 || Math.abs(value) >= 100000 ? value.toExponential(4) : Number(value.toPrecision(6)).toString()
}

export const VALUE_COLORS = ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725']
export function valueColorExpression(min, max) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return VALUE_COLORS[2]
  if (min === max) return VALUE_COLORS[2]
  const stops = []
  VALUE_COLORS.forEach((color, i) => {
    const t = i / (VALUE_COLORS.length - 1)
    const value = min * (1 - t) + max * t
    if (!stops.length || value > stops[stops.length - 2]) stops.push(value, color)
  })
  return ['interpolate', ['linear'], ['get', 'value'], ...stops]
}
