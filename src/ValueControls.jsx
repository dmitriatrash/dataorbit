import { useState } from 'react'

export default function ValueControls({ meta, renderMode, onModeChange, range, onRangeChange }) {
  const [min, setMin] = useState(String(range?.[0] ?? meta.minValue))
  const [max, setMax] = useState(String(range?.[1] ?? meta.maxValue))
  const [error, setError] = useState('')
  return <section className="value-controls" aria-label="Value rendering">
    <label className="inspector-search">Display mode<select value={renderMode} onChange={e => onModeChange(e.target.value)}>
      <option value="values">Quantitative · source values</option>
      <option value="density">Exploratory · heatmap density</option>
    </select></label>
    <p className={`dataset-note ${renderMode === 'density' ? 'dataset-note--warning' : ''}`}>{renderMode === 'values' ? 'Each point is colored by its decoded source value. Intensity and point budget do not change the value scale. Lower opacity blends colors with the map.' : 'Heatmap colors show relative weighted density, not physical values. Smoothing and intensity change their appearance.'}</p>
    {renderMode === 'values' ? <form noValidate onSubmit={event => {
      event.preventDefault()
      const lo = Number(min), hi = Number(max)
      if (!min.trim() || !max.trim() || !Number.isFinite(lo) || !Number.isFinite(hi) || lo >= hi) { setError('Enter finite bounds with minimum less than maximum.'); return }
      setError(''); onRangeChange([lo, hi])
    }}>
      <div className="coordinate-fields"><label>Color minimum<input type="number" step="any" value={min} onChange={e => setMin(e.target.value)} /></label><label>Color maximum<input type="number" step="any" value={max} onChange={e => setMax(e.target.value)} /></label></div>
      <div className="control-actions"><button className="drawer-secondary-button" type="submit">Apply range</button><button className="drawer-secondary-button" type="button" onClick={() => { setMin(String(meta.minValue)); setMax(String(meta.maxValue)); setError(''); onRangeChange(null) }}>Auto range</button></div>
      {error ? <p className="dataset-url__error" role="alert">{error}</p> : null}
      <p className="dataset-note">{range ? 'Custom range. Values outside these bounds use the endpoint colors.' : 'Auto range uses every valid source value in the displayed slice.'} Missing values are omitted; zero remains a valid value. Points are samples, not filled grid cells.</p>
    </form> : null}
  </section>
}
