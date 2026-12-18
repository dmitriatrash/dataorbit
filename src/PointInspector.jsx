import { useState } from 'react'
import { attributeText, formatValue } from './dataset'

export default function PointInspector({ dataset, point, onInspect, onClear }) {
  const [error, setError] = useState('')
  if (!dataset) return <p className="dataset-note">Load a dataset to inspect source values.</p>
  return <section className="point-inspector" aria-label="Point inspection">
    <p className="dataset-note">Click the map or enter coordinates to find the nearest source point. Values come from the full grid, without smoothing or interpolation.</p>
    <form onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const latText = form.get('latitude'), lonText = form.get('longitude')
      const lat = Number(latText), lon = Number(lonText)
      if (!latText.trim() || !lonText.trim() || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) { setError('Enter latitude from −90 to 90 and longitude from −180 to 180.'); return }
      setError(''); onInspect(lon, lat)
    }} noValidate>
      <div className="coordinate-fields">
        <label>Latitude<input name="latitude" type="number" step="any" min="-90" max="90" placeholder="40.4" aria-describedby={error ? 'point-coordinate-error' : undefined} /></label>
        <label>Longitude<input name="longitude" type="number" step="any" min="-180" max="180" placeholder="-105.1" aria-describedby={error ? 'point-coordinate-error' : undefined} /></label>
      </div>
      <button className="drawer-secondary-button" type="submit">Inspect coordinates</button>
      {error ? <p className="dataset-url__error" id="point-coordinate-error" role="alert">{error}</p> : null}
    </form>
    <div aria-live="polite" aria-atomic="true">
      {point ? <>
        <div className="point-value"><small>{dataset.variable.name} · nearest source point</small><strong title={point.value == null ? undefined : String(point.value)}>{point.value == null ? 'No data' : formatValue(point.value)}</strong><span>{point.value == null ? 'Missing or invalid source value' : attributeText(dataset.variable.attributes.units) || 'Units not provided'}</span></div>
        <dl className="dataset-readout">
          <Row label="Sample latitude" value={`${point.coordinates[1].toFixed(6)}°`} />
          <Row label="Sample longitude" value={`${point.coordinates[0].toFixed(6)}°`} />
          <Row label="Distance from request" value={`${formatValue(point.distanceKm)} km`} />
          <Row label="Grid index (zero-based)" value={`row ${point.row}, column ${point.column}`} />
          <Row label="Requested coordinates" value={`${point.requested[1].toFixed(6)}°, ${point.requested[0].toFixed(6)}°`} />
        </dl>
        <p className="dataset-note">Nearest-point lookup can return a distant point outside the dataset footprint. Check the distance; this is a source sample, not an estimate at the requested location.</p>
        {dataset.slice.length > 0 ? <p className="dataset-note">Slice: {dataset.slice.map(s => `${s.name}[${s.index}]${s.value != null ? ` = ${formatValue(s.value)} ${s.units}` : ''}`).join(' · ')}</p> : null}
        <button className="drawer-secondary-button" onClick={onClear}>Clear inspection</button>
      </> : <p className="inspection-empty">Select a location to inspect its nearest source point.</p>}
    </div>
  </section>
}
function Row({ label, value }) { return <div className="dataset-readout__item"><dt>{label}</dt><dd>{value}</dd></div> }
