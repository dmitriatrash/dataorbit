import { useState } from 'react'
import { attributeText, formatValue } from './dataset'

export default function DatasetInspector({ dataset, onVariableChange }) {
  const [query, setQuery] = useState('')
  if (!dataset) return null
  const { variable, summary, slice } = dataset
  const variables = dataset.variables.filter(v => `${v.name} ${attributeText(v.attributes.long_name)} ${attributeText(v.attributes.standard_name)}`.toLowerCase().includes(query.toLowerCase()))
  return (
    <section className="inspector" aria-label="Dataset inspector">
      <h3>Dataset inspector</h3>
      <p className="dataset-note">{dataset.format}. Statistics cover the full displayed slice, including points omitted from the map.</p>
      <dl className="dataset-readout">
        <Row label="Description" value={attributeText(variable.attributes.long_name) || attributeText(variable.attributes.standard_name) || variable.name} />
        <Row label="Shape" value={variable.shape.join(' × ')} />
        <Row label="Grid" value={`${dataset.ny.toLocaleString()} × ${dataset.nx.toLocaleString()} · ${dataset.coordinateMode === 'axes' ? 'latitude/longitude axes' : 'paired coordinates'}`} />
        <Row label="Valid samples" value={summary.validCount.toLocaleString()} />
        <Row label="Missing / invalid values" value={`${summary.missingCount.toLocaleString()} of ${summary.gridCellCount.toLocaleString()}`} />
        <Row label="Invalid coordinates" value={summary.invalidCoordinateCount.toLocaleString()} />
        <Row label="Latitude extent" value={`${formatValue(summary.south)}° to ${formatValue(summary.north)}°`} />
        <Row label="Longitude extent" value={`${formatValue(summary.west)}° to ${formatValue(summary.east)}°`} />
      </dl>
      <h4>Displayed slice</h4>
      {slice.length ? <ul className="slice-list">{slice.map(s => <li key={s.name}><strong>{s.name}</strong>: index {s.index} of {s.size}{s.value != null ? ` · ${formatValue(s.value)} ${s.units}` : ''}</li>)}</ul> : <p className="dataset-note">Single spatial field. No additional time or level dimension.</p>}
      {slice.length > 0 ? <p className="dataset-note dataset-note--warning">The first index of each extra dimension is displayed. Time and level selection are not available yet.</p> : null}
      <h4>Variables <span>({dataset.variables.length})</span></h4>
      <label className="inspector-search">Find a variable<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Name or description" /></label>
      <div className="variable-list">
        {variables.length ? variables.map(v => <details key={v.name} className="variable-card" open={v.name === variable.name ? true : undefined}>
          <summary><strong>{v.name}</strong><span>{v.name === variable.name ? 'Selected' : v.selectable ? 'Available' : 'Metadata'}</span></summary>
          <p>{attributeText(v.attributes.long_name) || attributeText(v.attributes.standard_name) || 'No description provided.'}</p>
          <p className="mono">{v.dimensionNames.map((name, i) => `${name}: ${v.shape[i]}`).join(' × ') || 'Scalar'} · {v.type}</p>
          {v.selectable && v.name !== variable.name ? <button className="drawer-secondary-button" onClick={() => onVariableChange(v.name)}>Display variable</button> : null}
          <Attributes attributes={v.attributes} />
        </details>) : <p className="dataset-note">No matching variables.</p>}
      </div>
      <details className="variable-card"><summary>File attributes</summary><Attributes attributes={dataset.attributes} /></details>
    </section>
  )
}

function Row({ label, value }) { return <div className="dataset-readout__item"><dt>{label}</dt><dd>{value}</dd></div> }
function Attributes({ attributes }) {
  const entries = Object.entries(attributes).filter(([name]) => !['DIMENSION_LIST', 'REFERENCE_LIST'].includes(name))
  return entries.length ? <dl className="attribute-list">{entries.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{attributeText(value) || '—'}</dd></div>)}</dl> : <p className="dataset-note">No attributes provided.</p>
}
