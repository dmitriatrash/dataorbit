import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NetCDFReader } from 'netcdfjs'
import { classicFixture } from './fixtures.mjs'
import { parseNetCDF3 } from '../src/netcdf3.js'
import { datasetMeta, findNearestSample } from '../src/dataset.js'

// Middleware-only Vite transforms JSX without opening a local network port.
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
after(() => server.close())
const dataset = parseNetCDF3(new NetCDFReader(classicFixture()), 'validation.nc')
const { meta } = datasetMeta(dataset, 2)
async function render(path, props) {
  const { default: Component } = await server.ssrLoadModule(path)
  return renderToStaticMarkup(createElement(Component, props))
}

test('empty application renders without a selected dataset or inspection', async () => {
  const html = await render('/src/App.jsx')
  assert.match(html, /No grid loaded/)
  assert.match(html, /aria-label="Inspect"/)
})
test('dataset inspector exposes file attributes, variables, full counts, and explicit slice', async () => {
  const html = await render('/src/DatasetInspector.jsx', { dataset })
  assert.match(html, /Air temperature/)
  assert.match(html, /Missing \/ invalid values/)
  assert.match(html, /index 0 of 2/)
  assert.match(html, /hours since 2026-12-18/)
  assert.match(html, /DataOrbit validation dataset/)
})
test('point inspector distinguishes missing data from physical zero', async () => {
  const missing = await render('/src/PointInspector.jsx', { dataset, point: findNearestSample(dataset, -104, 40) })
  assert.match(missing, /No data/)
  assert.match(missing, /Missing or invalid source value/)
  assert.match(missing, /aria-live="polite"/)
  const valid = await render('/src/PointInspector.jsx', { dataset, point: findNearestSample(dataset, -105, 41) })
  assert.match(valid, />265</)
})
test('density legend never labels colors with physical units or source-value ticks', async () => {
  const density = await render('/src/Legend.jsx', { meta, renderMode: 'density', colorRange: [250, 300] })
  assert.match(density, /not physical values/)
  assert.doesNotMatch(density, /250|300| · K/)
  const values = await render('/src/Legend.jsx', { meta, renderMode: 'values', colorRange: [250, 300] })
  assert.match(values, /250/)
  assert.match(values, /275/)
  assert.match(values, /300/)
  assert.match(values, / · K/)
})
