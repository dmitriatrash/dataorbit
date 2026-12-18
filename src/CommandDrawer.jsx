import { Button, Spinner } from '@heroui/react'
import UploadPanel from './UploadPanel'
import MapViewControls from './MapViewControls'
import ControlPanel from './ControlPanel'
import { BASEMAPS } from './basemaps'
import DatasetInspector from './DatasetInspector'
import PointInspector from './PointInspector'
import ValueControls from './ValueControls'

const DESTINATIONS = [
  { id: 'dataset', label: 'Dataset', icon: 'database' },
  { id: 'inspect', label: 'Inspect', icon: 'crosshair' },
  { id: 'map', label: 'Map', icon: 'map-2' },
  { id: 'adjust', label: 'Adjust', icon: 'adjustments-horizontal' },
]

export default function CommandDrawer({
  dataset, point, onInspect, onClearInspection, range, onRangeChange,
  status,
  meta,
  error,
  parsingFileName,
  onFile,
  onVariableChange,
  onResetDataset,
  basemap,
  viewMode,
  showNaStateBorders,
  onBasemap,
  onViewMode,
  onShowNaStateBorders,
  onResetMapView,
  controls,
  onChange,
  activeDestination,
  onDestinationChange,
  isOpen,
  onToggle,
  openDisclosure,
  onDisclosureChange,
}) {
  const currentBasemap = BASEMAPS[basemap]

  return (
    <>
      <aside className={`command-drawer ${isOpen ? 'is-open' : 'is-collapsed'}`} aria-label="DataOrbit command drawer">
        <nav className="command-rail" aria-label="Drawer destinations">
          <span className="command-rail__eyebrow">CMD</span>
          {DESTINATIONS.map((destination) => (
            <button
              key={destination.id}
              type="button"
              className={`command-rail__item ${activeDestination === destination.id ? 'is-active' : ''}`}
              aria-current={activeDestination === destination.id ? 'page' : undefined}
              aria-label={destination.label}
              onClick={() => {
                onDestinationChange(destination.id)
                if (!isOpen) onToggle()
              }}
            >
              <i className={`ti ti-${destination.icon}`} aria-hidden="true" />
              <span>{destination.label}</span>
            </button>
          ))}
          <div className="command-rail__actions">
            <button type="button" className="command-rail__icon" onClick={onResetMapView} aria-label="Reset view" title="Reset view">
              <i className="ti ti-rotate" aria-hidden="true" />
              <span>Reset</span>
            </button>
            <button type="button" className="command-rail__icon" onClick={onToggle} aria-expanded={isOpen} aria-controls="command-drawer-content" aria-label={isOpen ? 'Hide controls' : 'Show controls'} title={isOpen ? 'Hide controls' : 'Show controls'}>
              <i className={`ti ti-layout-sidebar-${isOpen ? 'right-collapse' : 'right-expand'}`} aria-hidden="true" />
              <span>{isOpen ? 'Hide' : 'Show'}</span>
            </button>
          </div>
        </nav>

        <div id="command-drawer-content" className="command-drawer__content" hidden={!isOpen}>
          {activeDestination === 'dataset' && (
            <section className="drawer-section drawer-section--dataset" aria-labelledby="dataset-heading">
              <div className="drawer-section__heading">
                <h2 id="dataset-heading">{status === 'ready' && meta ? 'Dataset readout' : status === 'error' ? 'Couldn’t read file' : status === 'parsing' ? 'Reading dataset' : 'Open file'}</h2>
                {status === 'ready' && meta ? (
                  <Button size="sm" variant="ghost" onPress={onResetDataset} className="drawer-quiet-button">Clear</Button>
                ) : null}
              </div>
              <UploadPanel
                status={status}
                meta={meta}
                error={error}
                parsingFileName={parsingFileName}
                onFile={onFile}
                onVariableChange={onVariableChange}
                onReset={onResetDataset}
              />
              {dataset ? <DatasetInspector key={meta.varName} dataset={dataset} onVariableChange={onVariableChange} /> : null}
            </section>
          )}

          {activeDestination === 'inspect' && (
            <section className="drawer-section" aria-labelledby="inspect-heading">
              <div className="drawer-section__heading"><h2 id="inspect-heading">Point inspection</h2></div>
              <PointInspector key={meta?.varName || 'empty'} dataset={dataset} point={point} onInspect={onInspect} onClear={onClearInspection} />
            </section>
          )}

          {activeDestination === 'map' && (
            <section className="drawer-section" aria-labelledby="map-heading">
              <div className="drawer-section__heading">
                <h2 id="map-heading">Map commands</h2>
                <span className="drawer-section__value">{currentBasemap?.label}</span>
              </div>
              <MapViewControls
                basemap={basemap}
                viewMode={viewMode}
                showNaStateBorders={showNaStateBorders}
                onBasemap={onBasemap}
                onViewMode={onViewMode}
                onShowNaStateBorders={onShowNaStateBorders}
                onResetMapView={onResetMapView}
              />
            </section>
          )}

          {activeDestination === 'adjust' && (
            <section className="drawer-section drawer-section--adjust" aria-labelledby="adjust-heading">
              <div className="drawer-section__heading">
                <h2 id="adjust-heading">Rendering controls</h2>
                <span className="drawer-section__value drawer-section__value--live">Live</span>
              </div>
              {meta ? <ValueControls key={`${meta.fileName}:${meta.varName}`} meta={meta} renderMode={controls.renderMode} onModeChange={mode => onChange('renderMode', mode)} range={range} onRangeChange={onRangeChange} /> : null}
              <ControlPanel
                {...controls}
                layerMode={meta?.layerMode}
                onChange={onChange}
                openDisclosure={openDisclosure}
                onDisclosureChange={onDisclosureChange}
              />
            </section>
          )}
        </div>
      </aside>

      {status === 'parsing' ? (
        <div className="map-status map-status--loading" role="status" aria-live="polite" aria-busy="true">
          <Spinner size="sm" color="accent" className="dataorbit-spinner" />
          <span>{parsingFileName ? `Reading ${parsingFileName}` : 'Reading variables and sampling the grid.'}</span>
        </div>
      ) : null}
    </>
  )
}
