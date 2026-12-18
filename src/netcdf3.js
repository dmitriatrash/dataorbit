import { attributeText, createDataset, decodeValues } from './dataset.js'

function attrs(list = []) { return Object.fromEntries(list.map(a => [a.name, a.value])) }

export function parseNetCDF3(reader, fileName, requestedVariable) {
  const dimensions = reader.dimensions.map((d, index) => ({ name: d.name, size: d.size || (index === reader.recordDimension?.id ? reader.recordDimension.length : 0) }))
  const variables = reader.variables.map(v => ({ name: v.name, shape: v.dimensions.map(id => dimensions[id].size), dimensionNames: v.dimensions.map(id => dimensions[id].name), attributes: attrs(v.attributes), type: v.type, source: v }))
  const findCoord = (standard, pattern, axis) => variables.find(v => attributeText(v.attributes.standard_name) === standard) || variables.find(v => pattern.test(v.name)) || variables.find(v => !v.attributes.standard_name && attributeText(v.attributes.axis) === axis && /^degrees?(_north|_east)?$/i.test(attributeText(v.attributes.units)))
  const latitude = findCoord('latitude', /^(lat|latitude|xlat|gridlat(_.*)?)$/i, 'Y')
  const longitude = findCoord('longitude', /^(lon|longitude|xlong|gridlon(_.*)?)$/i, 'X')
  if (!latitude || !longitude) throw new Error('No latitude/longitude coordinates found. Expected lat/lon, gridlat/gridlon, or XLAT/XLONG.')
  const axes = latitude.shape.length === 1 && longitude.shape.length === 1 && latitude.dimensionNames[0] !== longitude.dimensionNames[0]
  const ny = axes ? latitude.shape[0] : latitude.shape.at(-2) ?? 1
  const nx = axes ? longitude.shape[0] : latitude.shape.at(-1)
  const spatialNames = axes ? [latitude.dimensionNames[0], longitude.dimensionNames[0]] : latitude.dimensionNames.slice(-2)
  const gridSize = ny * nx
  for (const v of variables) {
    v.selectable = v !== latitude && v !== longitude && v.type !== 'char' && (axes ? v.shape.length >= 2 : v.shape.length >= spatialNames.length) && v.dimensionNames.slice(-spatialNames.length).every((name, i) => name === spatialNames[i])
  }
  const candidates = variables.filter(v => v.selectable)
  const variable = requestedVariable ? candidates.find(v => v.name === requestedVariable) : candidates.find(v => /^COLMD/i.test(v.name)) || candidates[0]
  if (!variable) throw new Error(requestedVariable ? `Variable "${requestedVariable}" is not compatible with this coordinate grid.` : 'No numeric variable matches the latitude/longitude grid dimensions.')
  const firstSlice = (v, length) => {
    let raw = reader.getDataVariable(v.name)
    if (v.source.record) raw = raw[0]
    if (typeof raw === 'number') raw = [raw]
    if (!raw || raw.length < length) throw new Error(`Cannot read the first spatial slice of "${v.name}".`)
    return raw.slice(0, length)
  }
  const leading = variable.shape.length - spatialNames.length
  const slice = variable.dimensionNames.slice(0, leading).map((name, i) => {
    const coordinate = variables.find(v => v.name === name && v.shape.length === 1)
    const value = coordinate ? decodeValues(firstSlice(coordinate, 1), coordinate.attributes, coordinate.type)[0] : null
    return { name, index: 0, size: variable.shape[i], value: Number.isFinite(value) ? value : null, units: attributeText(coordinate?.attributes.units) }
  })
  return createDataset({ fileName, format: 'NetCDF classic', ny, nx, coordinateMode: axes ? 'axes' : 'paired',
    latitudes: decodeValues(firstSlice(latitude, axes ? ny : gridSize), latitude.attributes, latitude.type),
    longitudes: decodeValues(firstSlice(longitude, axes ? nx : gridSize), longitude.attributes, longitude.type),
    rawValues: firstSlice(variable, gridSize), variable, variables: variables.map(v => ({ name: v.name, shape: v.shape, dimensionNames: v.dimensionNames, attributes: v.attributes, type: v.type, selectable: v.selectable })), dimensions, attributes: attrs(reader.globalAttributes), slice,
  })
}
