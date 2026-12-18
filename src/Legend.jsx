import { VALUE_COLORS, formatValue } from './dataset'
import { TICK_COLORS } from './heatmapColors'

export default function Legend({ meta, renderMode = 'values', colorRange }) {
  if (!meta) return null
  const density = renderMode === 'density'
  const [min, max] = colorRange || [meta.minValue, meta.maxValue]
  const constant = min === max
  const colors = density ? TICK_COLORS : constant ? [VALUE_COLORS[2], VALUE_COLORS[2]] : VALUE_COLORS
  const ticks = density ? ['Low', 'Relative density', 'High'] : constant ? [formatValue(min)] : [min, min / 2 + max / 2, max].map(formatValue)
  return <section className="source-legend" aria-label={density ? 'Relative density legend' : 'Source value legend'}>
    <div className="source-legend__heading"><div><strong>{meta.varName}{!density && meta.units !== '—' ? <span> · {meta.units}</span> : null}</strong><small>{density ? 'Exploratory heatmap · not physical values' : 'Quantitative · source point values'}</small></div></div>
    <div className="source-legend__ramp" aria-hidden="true" style={{ background: `linear-gradient(to right, ${colors.join(', ')})` }} />
    <div className="source-legend__ticks">{ticks.map((tick, i) => <span key={i}>{tick}</span>)}</div>
    <div className="source-legend__footer"><span>{density ? 'Colors change with smoothing, overlap, and intensity.' : `${constant ? 'Constant field. ' : ''}Missing values omitted. ${meta.subsampled ? 'Map subsampled; inspection uses the full grid.' : 'No smoothing or interpolation.'}`}</span></div>
  </section>
}
