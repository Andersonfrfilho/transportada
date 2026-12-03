/* Copyright (c) 2026 Ada Technology. MIT License. */
import '@/styles/streetMap.css'

import { MAP_STATUS_GLYPH } from '@/modules/deliveries/shared/mapStatus.service'
import type { MapStatus } from '@/modules/deliveries/shared/mapStatus.service'

/** Alfinete estático da legenda: mesma cor e glifo do alfinete do mapa. */
export function MapStatusPin({ status }: Readonly<{ status: MapStatus }>) {
  return (
    <span
      aria-hidden="true"
      className="street-map__pin street-map__pin--legend"
      data-status={status}
    >
      <svg className="street-map__pin-glyph" viewBox="0 0 24 24">
        {MAP_STATUS_GLYPH[status].map((path) => (
          <path d={path} key={path} />
        ))}
      </svg>
    </span>
  )
}
