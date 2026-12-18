import React from 'react'
import '../index.css'

// DataOrbit uses the dark theme even when the browser prefers light.
export function RenderRoot({ children }) {
  return <div className="dark">{children}</div>
}
