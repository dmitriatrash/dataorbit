// Small real classic NetCDF fixture, with packed values and two time slices.
export function classicFixture() {
  const uint = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b }
  const text = s => { const b = Buffer.from(s); return Buffer.concat([uint(b.length), b, Buffer.alloc((4 - b.length % 4) % 4)]) }
  const numeric = (values, type) => {
    const size = type === 3 ? 2 : type === 6 ? 8 : 4
    const b = Buffer.alloc(Math.ceil(values.length * size / 4) * 4)
    values.forEach((v, i) => type === 3 ? b.writeInt16BE(v, i * size) : type === 6 ? b.writeDoubleBE(v, i * size) : b.writeFloatBE(v, i * size))
    return b
  }
  const attributes = entries => entries.length ? Buffer.concat([uint(12), uint(entries.length), ...entries.map(([name, type, value]) => Buffer.concat([text(name), uint(type), uint(type === 2 ? Buffer.byteLength(value) : value.length), type === 2 ? Buffer.concat([Buffer.from(value), Buffer.alloc((4 - Buffer.byteLength(value) % 4) % 4)]) : numeric(value, type)]))]) : Buffer.alloc(8)
  const vars = [
    { name: 'time', dims: [0], type: 5, values: [0, 6], attrs: [['units', 2, 'hours since 2026-12-18 00:00:00']] },
    { name: 'lat', dims: [1], type: 5, values: [40, 41], attrs: [['units', 2, 'degrees_north']] },
    { name: 'lon', dims: [2], type: 5, values: [254, 255, 256], attrs: [['units', 2, 'degrees_east']] },
    { name: 'temperature', dims: [0, 1, 2], type: 3, values: [0, 10, -999, 20, 30, 100, 200, 210, 220, 230, 240, 250], attrs: [['units', 2, 'K'], ['long_name', 2, 'Air temperature'], ['scale_factor', 6, [0.5]], ['add_offset', 6, [250]], ['_FillValue', 3, [-999]]] },
    { name: 'zero', dims: [1, 2], type: 5, values: [0, 0, 0, 0, 0, 0], attrs: [['units', 2, '1']] },
  ]
  function header(offsets) { return Buffer.concat([Buffer.from([67, 68, 70, 1]), uint(0), uint(10), uint(3), text('time'), uint(2), text('lat'), uint(2), text('lon'), uint(3), attributes([['title', 2, 'DataOrbit validation dataset']]), uint(11), uint(vars.length), ...vars.map((v, i) => Buffer.concat([text(v.name), uint(v.dims.length), ...v.dims.map(uint), attributes(v.attrs), uint(v.type), uint(numeric(v.values, v.type).length), uint(offsets[i] || 0)]))]) }
  let offset = header([]).length
  const offsets = vars.map(v => { const start = offset; offset += numeric(v.values, v.type).length; return start })
  return Buffer.concat([header(offsets), ...vars.map(v => numeric(v.values, v.type))])
}
