import test from 'node:test'
import assert from 'node:assert/strict'
import { NetCDFReader } from 'netcdfjs'
import { decodeValues, createDataset, sampleDataset, findNearestSample, valueColorExpression, datasetMeta } from '../src/dataset.js'
import { parseNetCDF3 } from '../src/netcdf3.js'
import { readNetCDF4, isHdf5 } from '../src/netcdf4.js'
import { classicFixture } from './fixtures.mjs'

const classic = () => parseNetCDF3(new NetCDFReader(classicFixture()), 'validation.nc')
test('decodes packing after masking fill, missing arrays, valid range, and nonfinite data', () => {
  const result = decodeValues([0, 10, -999, -998, 100, Infinity], { _FillValue: -999, missing_value: [-998], valid_range: [0, 50], scale_factor: [0.5], add_offset: 250 })
  assert.deepEqual(Array.from(result), [250, 255, NaN, NaN, NaN, NaN])
})
test('real classic file: first time slice, physical values, full source statistics, longitude normalization', () => {
  const data = classic()
  assert.equal(data.summary.minValue, 250); assert.equal(data.summary.maxValue, 300)
  assert.equal(data.summary.missingCount, 1)
  assert.equal(data.summary.gridCellCount, 6)
  assert.deepEqual(data.slice, [{ name: 'time', index: 0, size: 2, value: 0, units: 'hours since 2026-12-18 00:00:00' }])
  assert.equal(findNearestSample(data, -105, 41).value, 265)
  assert.equal(findNearestSample(data, -105, 41).distanceKm, 0)
})
test('sampling budget does not change inspection, physical colors, or full-grid extrema', () => {
  const data = classic()
  const low = datasetMeta(data, 1), high = datasetMeta(data, 100)
  assert.equal(low.geojson.features.length, 1)
  assert.equal(low.meta.maxValue, high.meta.maxValue)
  assert.equal(findNearestSample(data, -104, 41).value, 300)
  assert.equal(low.geojson.features[0].properties.value, 250)
  assert.deepEqual(valueColorExpression(low.meta.minValue, low.meta.maxValue), valueColorExpression(high.meta.minValue, high.meta.maxValue))
})
test('missing source samples stay missing rather than snapping to nearby valid samples', () => {
  const point = findNearestSample(classic(), -104, 40)
  assert.equal(point.value, null); assert.equal(point.index, 2); assert.equal(point.distanceKm, 0)
})
test('constant zero remains visible and yields a valid constant color', () => {
  const data = parseNetCDF3(new NetCDFReader(classicFixture()), 'validation.nc', 'zero')
  assert.equal(data.summary.minValue, 0); assert.equal(data.summary.maxValue, 0)
  assert.equal(sampleDataset(data, 100).geojson.features.length, 6)
  assert.equal(typeof valueColorExpression(0, 0), 'string')
})
test('paired curvilinear lookup crosses the antimeridian and rejects invalid coordinates', () => {
  const data = createDataset({ ny: 1, nx: 3, coordinateMode: 'paired', latitudes: [0, 0, NaN], longitudes: [179.9, -175, 0], rawValues: [-5, 0, 99], variable: { name: 'test', attributes: {} } })
  assert.equal(findNearestSample(data, -179.9, 0).value, -5)
  assert.equal(data.summary.invalidCoordinateCount, 1)
  assert.equal(data.summary.maxValue, 0)
  assert.equal(findNearestSample(data, 0, 95), null)
})
test('record-dimension grids read only the first level of the first record', () => {
  const variables = [
    { name: 'XLAT', dimensions: [0, 2, 3], record: true, type: 'float', attributes: [] },
    { name: 'XLONG', dimensions: [0, 2, 3], record: true, type: 'float', attributes: [] },
    { name: 'field', dimensions: [0, 1, 2, 3], record: true, type: 'float', attributes: [] },
  ]
  const raw = { XLAT: [[40, 40, 41, 41]], XLONG: [[-105, -104, -105, -104]], field: [[1, 2, 3, 4, 999, 999, 999, 999]] }
  const data = parseNetCDF3({ dimensions: [{ name: 'Time', size: 0 }, { name: 'level', size: 2 }, { name: 'y', size: 2 }, { name: 'x', size: 2 }], recordDimension: { id: 0, length: 1 }, variables, getDataVariable: name => raw[name] }, 'record.nc')
  assert.equal(data.summary.maxValue, 4)
  assert.deepEqual(data.slice.map(s => s.name), ['Time', 'level'])
})
test('real HDF5 file: packed short grid, named scales, missing values, and first time slice', async () => {
  const h5 = await import('h5wasm/node')
  await h5.ready
  const fileName = `/tmp/dataorbit-validation-${Date.now()}.nc4`
  let file = new h5.File(fileName, 'w')
  try {
    const time = file.create_dataset({ name: 'time', data: [0, 6] }); time.make_scale('time'); time.create_attribute('units', 'hours since 2026-12-18 00:00:00')
    const lat = file.create_dataset({ name: 'lat', data: [40, 41] }); lat.make_scale('lat')
    const lon = file.create_dataset({ name: 'lon', data: [254, 255, 256] }); lon.make_scale('lon')
    const field = file.create_dataset({ name: 'temperature', data: new Int16Array([0, 10, -999, 20, 30, 100, 500, 500, 500, 500, 500, 500]), shape: [2, 2, 3] })
    field.attach_scale(0, '/time'); field.attach_scale(1, '/lat'); field.attach_scale(2, '/lon')
    field.create_attribute('_FillValue', -999); field.create_attribute('scale_factor', 0.5); field.create_attribute('add_offset', 250); field.create_attribute('units', 'K')
    file.flush()
    const data = readNetCDF4(file, 'validation.nc4')
    assert.equal(data.summary.minValue, 250); assert.equal(data.summary.maxValue, 300); assert.equal(data.summary.missingCount, 1)
    assert.equal(data.slice[0].name, 'time'); assert.equal(data.slice[0].value, 0)
    assert.equal(findNearestSample(data, -104, 40).value, null)
    assert.equal(findNearestSample(data, -104, 41).value, 300)
  } finally { file.close(); const { unlinkSync } = await import('node:fs'); unlinkSync(fileName) }
})
test('file signature rejects truncated HDF5 headers', () => {
  assert.equal(isHdf5(new Uint8Array([137]).buffer), false)
})
test('signed storage marked unsigned is reinterpreted before masking and scaling', () => {
  assert.deepEqual(Array.from(decodeValues([-32768, -1, 0], { _Unsigned: 'true', _FillValue: -1, scale_factor: 0.5 }, 'short')), [16384, NaN, 0])
})
test('quantitative color expressions validate for negative, constant, and extreme finite ranges', async () => {
  const { validateStyleMin } = await import('@maplibre/maplibre-gl-style-spec')
  for (const [min, max] of [[-20, 20], [0, 0], [-1e308, 1e308], [1, 1 + Number.EPSILON]]) {
    const errors = validateStyleMin({ version: 8, sources: { data: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }, layers: [{ id: 'values', type: 'circle', source: 'data', paint: { 'circle-color': valueColorExpression(min, max) } }] })
    assert.deepEqual(errors.map(e => e.message), [])
  }
})
