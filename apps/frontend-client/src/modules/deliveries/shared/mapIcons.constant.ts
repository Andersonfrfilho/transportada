/* Copyright (c) 2026 Ada Technology. MIT License. */
import { ICON_PATHS } from '@/components/ui/icon'

/** Traçados 24×24 dos ícones do mapa que o conjunto do design system não tem: barracão e empilhadeira. */
export const WAREHOUSE_GLYPH: readonly string[] = [
  'M3 21V9.5L12 4l9 5.5V21',
  'M7 21v-8h10v8',
  'M7 16.5h10',
]

export const FORKLIFT_GLYPH: readonly string[] = [
  'M5 3v14',
  'M2 17h6',
  'M8 17V9h6l3 5v3',
  'M7 20h.01',
  'M16 20h.01',
]

export const RETURN_GLYPH: readonly string[] = ['M9 14 4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3']

export const BOX_GLYPH: readonly string[] = ICON_PATHS.package
export const ALERT_GLYPH: readonly string[] = ICON_PATHS.alert
export const DONE_GLYPH: readonly string[] = ICON_PATHS.check

/** Veículo por categoria (a API devolve só a categoria, nunca a placa); `unknown` cai no caminhão. */
export const VEHICLE_GLYPH = {
  motorcycle: ICON_PATHS['vehicle-motorcycle'],
  semitrailer: ICON_PATHS['vehicle-tractor-unit'],
  truck: ICON_PATHS['vehicle-truck'],
  unknown: ICON_PATHS['vehicle-truck'],
  utility: ICON_PATHS['vehicle-utility'],
  van: ICON_PATHS['vehicle-van'],
} as const satisfies Record<string, readonly string[]>
