# DataOrbit

A browser-based NetCDF explorer built with React, HeroUI, MapLibre GL, and Tailwind CSS.

## Explore a dataset

1. Choose a local `.nc`, `.nc4`, or `.netcdf` file, or paste a file URL. Remote hosts must permit browser requests (CORS).
2. In **Dataset**, choose a compatible variable and open the dataset inspector. Browse descriptions, dimensions, attributes, units, spatial extents, full-slice statistics, and missing-value counts.
3. Click the map, or open **Inspect** and enter latitude/longitude. The readout reports the nearest source point, its physical value and units, grid index, sample coordinates, and distance from the requested location. A white ring marks the sample. Missing cells report **No data** rather than borrowing a neighboring valid value.
4. In **Adjust**, select a display mode and set the point budget, opacity, and color range.

## Display modes

**Quantitative · source values** is the default. Each rendered point gets a color directly from its decoded source value on a sequential palette. The legend uses the same linear color stops. Automatic bounds use every valid geolocated value in the selected spatial slice, not just rendered samples. A custom range clamps out-of-range colors to its endpoints without changing source values. Constant fields, negative values, and zero are supported. Missing or invalid values are omitted.

Points represent source locations, not filled grid-cell footprints. At small scales points can overlap; lower layer opacity blends their colors with the map. Increase the point budget or zoom in for greater spatial detail. Full-grid inspection remains available at every point budget.

**Exploratory · heatmap density** retains the smoothed visualization. Its colors reflect relative weighted density and change with point overlap, smoothing, intensity, and sampling. Its legend intentionally has no physical-value ticks or units. Point inspection still reads source values.

## Supported data and limits

- Classic NetCDF: one-dimensional latitude/longitude axes or paired geographic coordinate grids, including curvilinear model grids. Variables must share the spatial dimensions, in latitude/longitude (row/column) order.
- NetCDF4/HDF5: one-dimensional geographic latitude/longitude axes and numeric variables with matching trailing spatial dimensions. Named dimension scales are honored when present; otherwise trailing grid sizes are used. Variables and attributes in groups are listed. Curvilinear NetCDF4 grids and projected x/y coordinates are not supported.
- Extra dimensions use **index 0** consistently. The inspector and point readout identify that slice and show its coordinate value and units when available. Raw time coordinates retain their source units/calendar attributes; they are not converted to calendar dates. Interactive time/level selection is not included.
- `_FillValue`, `missing_value`, and packed-domain `valid_range` / `valid_min` / `valid_max` are masked before `scale_factor` and `add_offset` decoding. Signed 8/16/32-bit variables with `_Unsigned=true` are reinterpreted before masking and scaling. The app does not infer missing-data sentinels absent metadata.
- Nearest-point lookup uses geographic distance over the full retained grid, including missing cells. It is not interpolation or a footprint-containment test; requests outside the domain can return distant samples. Check the reported distance.
- Files are processed client-side, with a 450 MiB input limit. Full-grid decoding and click inspection can still be expensive for large files. No account, data-upload service, or backend is required; basemap tiles load from external map providers.

## Development

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

```bash
npm run build
npm run lint
npm test
```

Tests use small real classic NetCDF and HDF5 fixtures, plus server-rendered component checks. They cover packed-value decoding, missing samples, source statistics independent of sampling, constant zero fields, longitude wrapping, first-slice consistency, and legends that distinguish quantitative values from density.
