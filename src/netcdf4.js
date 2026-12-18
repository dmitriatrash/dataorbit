import { attributeText, createDataset, decodeValues } from './dataset.js'

const HDF5_SIGNATURE = [0x89, 0x48, 0x44, 0x46, 0x0d, 0x0a, 0x1a, 0x0a]
export function isHdf5(buffer) {
  const bytes = new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength))
  return bytes.length === 8 && HDF5_SIGNATURE.every((byte, index) => bytes[index] === byte)
}

function attrs(entity) {
  return Object.fromEntries(Object.keys(entity.attrs ?? {}).map(name => [name, entity.attrs[name].value]))
}

// Shared with Node fixture tests; browser loading uses the WASM adapter below.
export function readNetCDF4(file, fileName, requestedVariable) {
  const sources = new Map()
  const variables = []
  function visit(group, prefix = '') {
    for (const name of group.keys()) {
      const entity = group.get(name)
      const path = prefix + name
      if (entity?.shape) {
        const attributes = attrs(entity)
        const shape = entity.shape
        const variable = { name: path, shape, attributes, type: String(entity.dtype), dimensionNames: shape.map((_, i) => `dim_${i}`) }
        variables.push(variable); sources.set(path, entity)
      } else if (typeof entity?.keys === 'function') visit(entity, `${path}/`)
    }
  }
  visit(file)
  const findCoord = (standard, pattern, axis) => variables.find(v => v.shape.length === 1 && (attributeText(v.attributes.standard_name).toLowerCase() === standard || pattern.test(v.name.split('/').at(-1)) || (!v.attributes.standard_name && attributeText(v.attributes.axis) === axis && /^degrees?(_north|_east)?$/i.test(attributeText(v.attributes.units)))))
  const latitude = findCoord('latitude', /^(lat|latitude)$/i, 'Y')
  const longitude = findCoord('longitude', /^(lon|longitude)$/i, 'X')
  if (!latitude || !longitude) throw new Error('This NetCDF4 file needs one-dimensional latitude and longitude axes. Curvilinear NetCDF4 coordinates are not yet supported.')
  const ny = latitude.shape[0], nx = longitude.shape[0], gridSize = ny * nx
  for (const v of variables) {
    const source = sources.get(v.name)
    v.selectable = v !== latitude && v !== longitude && v.shape.length >= 2 && v.shape.at(-2) === ny && v.shape.at(-1) === nx && /^[<>|]?[bhiqefd][0-9]*$/i.test(String(source.dtype)) && attributeText(v.attributes.coverage_content_type) !== 'auxiliaryInformation'
    // Read named dimension scales without loading the data arrays.
    v.dimensionNames = v.shape.map((_, i) => source.get_attached_scales(i)[0]?.replace(/^\//, '') || `dim_${i}`)
    if (v.selectable) {
      const spatialScales = v.dimensionNames.slice(-2)
      if (!spatialScales[0].startsWith('dim_') && spatialScales[0] !== latitude.name) v.selectable = false
      if (!spatialScales[1].startsWith('dim_') && spatialScales[1] !== longitude.name) v.selectable = false
    }
  }
  const candidates = variables.filter(v => v.selectable)
  const variable = requestedVariable ? candidates.find(v => v.name === requestedVariable) : candidates.find(v => /^COLMD/i.test(v.name)) || candidates.find(v => /^ch\d+$/i.test(v.name)) || candidates[0]
  if (!variable) throw new Error('No numeric variable matches the latitude/longitude grid.')
  const readFirst = (v, length) => {
    const source = sources.get(v.name)
    const ranges = v.shape.map((_, i) => i < v.shape.length - 2 ? [0, 1] : [])
    const raw = v.shape.length > 2 ? source.slice(ranges) : source.value
    if (!raw || raw.length < length) throw new Error(`Cannot read "${v.name}" as a numeric grid.`)
    return raw.slice(0, length)
  }
  const slice = variable.shape.slice(0, -2).map((size, i) => {
    const name = variable.dimensionNames[i]
    const coordinate = variables.find(v => v.name === name && v.shape.length === 1)
    const source = coordinate && sources.get(coordinate.name)
    const value = coordinate ? decodeValues(source.slice([[0, 1]]), coordinate.attributes, coordinate.type)[0] : null
    return { name, index: 0, size, value: Number.isFinite(value) ? value : null, units: attributeText(coordinate?.attributes.units) }
  })
  return createDataset({ fileName, format: 'NetCDF4 / HDF5', ny, nx, coordinateMode: 'axes',
    latitudes: decodeValues(readFirst(latitude, ny), latitude.attributes, latitude.type), longitudes: decodeValues(readFirst(longitude, nx), longitude.attributes, longitude.type),
    rawValues: readFirst(variable, gridSize), variable, variables, attributes: attrs(file), slice,
    dimensions: [{ name: latitude.name, size: ny }, { name: longitude.name, size: nx }],
  })
}

export async function parseNetCDF4(buffer, fileName, requestedVariable) {
  const h5wasm = await import('h5wasm')
  const api = h5wasm.default ?? h5wasm
  const module = await api.ready
  const path = `/dataorbit-${Date.now()}-${fileName.replace(/[^a-z0-9._-]/gi, '_')}`
  module.FS.writeFile(path, new Uint8Array(buffer))
  let file
  try { file = new api.File(path, 'r'); return readNetCDF4(file, fileName, requestedVariable) }
  finally { file?.close(); module.FS.unlink(path) }
}
