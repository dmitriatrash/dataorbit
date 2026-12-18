import { useState, useCallback, useMemo, useRef } from 'react'
import { isHdf5, parseNetCDF4 } from './netcdf4.js'
import { parseNetCDF3 } from './netcdf3.js'
import { datasetMeta } from './dataset.js'
import { MAX_FILE_BYTES, fetchNetcdfFile, fileNameFromUrl, fileTooLargeMessage, parseNetcdfUrl } from './netcdfUrl'

export function useNetCDF({ maxHeatmapFeatures = 45_000 } = {}) {
  const [state, setState] = useState({ status: 'idle', dataset: null, error: null, parsingFileName: null })
  const lastFileRef = useRef(null)
  const parseGenerationRef = useRef(0)
  const parse = useCallback(async (source, requestedVariable = null) => {
    if (!source) return
    const generation = ++parseGenerationRef.current
    let displayName = typeof source === 'string' ? source : source.name
    try { if (typeof source === 'string') displayName = fileNameFromUrl(parseNetcdfUrl(source)) } catch { /* Report validation errors below. */ }
    setState({ status: 'parsing', dataset: null, error: null, parsingFileName: displayName })
    try {
      const file = typeof source === 'string' ? await fetchNetcdfFile(source) : source
      if (generation !== parseGenerationRef.current) return
      lastFileRef.current = file
      if (file.size > MAX_FILE_BYTES) throw new Error(fileTooLargeMessage(file.size))
      const buffer = await file.arrayBuffer()
      if (generation !== parseGenerationRef.current) return
      let dataset
      if (isHdf5(buffer)) dataset = await parseNetCDF4(buffer, file.name, requestedVariable)
      else {
        const { NetCDFReader } = await import('netcdfjs')
        dataset = parseNetCDF3(new NetCDFReader(buffer), file.name, requestedVariable)
      }
      if (generation !== parseGenerationRef.current) return
      dataset.id = generation
      setState({ status: 'ready', dataset, error: null, parsingFileName: null })
    } catch (error) {
      if (generation !== parseGenerationRef.current) return
      setState({ status: 'error', dataset: null, error: error.message, parsingFileName: null })
    }
  }, [])
  const rendered = useMemo(() => state.dataset ? datasetMeta(state.dataset, Math.max(1, maxHeatmapFeatures)) : { geojson: null, meta: null }, [state.dataset, maxHeatmapFeatures])
  const selectVariable = useCallback(name => { if (lastFileRef.current) parse(lastFileRef.current, name) }, [parse])
  const reset = useCallback(() => {
    parseGenerationRef.current++
    lastFileRef.current = null
    setState({ status: 'idle', dataset: null, error: null, parsingFileName: null })
  }, [])
  return { ...state, ...rendered, parse, selectVariable, reset }
}
