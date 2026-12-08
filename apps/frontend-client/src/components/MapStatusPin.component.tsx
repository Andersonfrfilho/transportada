/* Copyright (c) 2026 Ada Technology. MIT License. */
import '@/styles/streetMap.css'

import { mapStatusGlyph } from '@/modules/deliveries/shared/mapStatus.service'
import type { MapStatus } from '@/modules/deliveries/shared/mapStatus.service'

/** Pino estático da legenda: mesma cor e ícone do pino do mapa (veículo genérico em "a caminho"). */
export function MapStatusPin({
  status,
  vehicleCategory,
}: Readonly<{ status: MapStatus; vehicleCategory?: string }>) {
  return (
    <span
      aria-hidden="true"
      className="street-map__pin street-map__pin--legend"
      data-status={status}
    >
      <svg className="street-map__pin-glyph" viewBox="0 0 24 24">
        <g className={status === 'transit' ? 'street-map__vehicle' : undefined}>
          {mapStatusGlyph({ status, vehicleCategory }).map((path) => (
            <path d={path} key={path} />
          ))}
        </g>
      </svg>
    </span>
  )
}
