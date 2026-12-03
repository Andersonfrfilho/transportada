/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { MapStatus } from './mapStatus.service'
import { MAP_VIEWBOX_SIZE, type Point, type ProjectedPoint } from './mapProjection.service'

export type MapMarker = Readonly<{
  /** Destino da carga, quando a parada tem coordenada; desenhado só no marcador selecionado. */
  destination: Point | null
  id: string
  /** `destination`: a nota ainda não tem posição e aparece no endereço de entrega. */
  kind?: 'destination' | 'position'
  /** Título e texto de acessibilidade do marcador ("NF 48213 · A caminho · cliente") — nunca endereço nem motorista. */
  label: string
  point: Point
  /** A próxima parada da rota: ganha destaque e o veículo por cima. */
  isNextStop?: boolean
  /** Notas reunidas num pino de grupo (mesmo ponto ou ~100 m): o contador abre a lista delas. */
  members?: readonly MapMarker[]
  /** Parada numerada da rota (ordem relativa entre as paradas do contratante): o pino mostra o número. */
  routeOrder?: number
  /** Define a cor e o glifo do alfinete. */
  status: MapStatus
  /** Categoria do veículo da viagem: escolhe o ícone de "a caminho". Nunca placa. */
  vehicleCategory?: string | null | undefined
}>

const FALLBACK_MARGIN = 12
/** Um ponto só (ou todos no mesmo lugar) não tem extensão: a janela mínima é ~5 km de lado. */
const MIN_SPAN_DEGREES = 0.05

export type MapBounds = Readonly<{ east: number; north: number; south: number; west: number }>

/** Caixa que contém todos os pontos (e os destinos). Vazia, devolve `null`. */
export function computeBounds(points: readonly Point[]): MapBounds | null {
  if (points.length === 0) return null
  const latitudes = points.map((point) => point.latitude)
  const longitudes = points.map((point) => point.longitude)

  return {
    east: Math.max(...longitudes),
    north: Math.max(...latitudes),
    south: Math.min(...latitudes),
    west: Math.min(...longitudes),
  }
}

/** Todo ponto que o mapa precisa enquadrar: posições e o destino do selecionado. */
export function framedPoints(markers: readonly MapMarker[], selectedId: string | null): Point[] {
  return markers.flatMap((marker) =>
    marker.id === selectedId && marker.destination !== null
      ? [marker.point, marker.destination]
      : [marker.point],
  )
}

/**
 * Projeção da grade de fallback para **vários** pontos: a janela se ajusta aos pontos (a do cartão
 * único é fixa em meio grau). Equirretangular com a longitude corrigida pelo cosseno do centro, e o
 * lado maior da caixa ocupa o desenho inteiro menos a margem — mesma geometria quadrada do SVG atual.
 */
export function projectToBounds(input: {
  readonly bounds: MapBounds
  readonly point: Point
}): ProjectedPoint {
  const { bounds, point } = input
  const centerLatitude = (bounds.north + bounds.south) / 2
  const centerLongitude = (bounds.east + bounds.west) / 2
  const scale = Math.max(Math.cos((centerLatitude * Math.PI) / 180), 0.01)
  const height = Math.max(bounds.north - bounds.south, MIN_SPAN_DEGREES)
  const width = Math.max((bounds.east - bounds.west) * scale, MIN_SPAN_DEGREES)
  const unitsPerDegree = (MAP_VIEWBOX_SIZE - FALLBACK_MARGIN * 2) / Math.max(height, width)
  const half = MAP_VIEWBOX_SIZE / 2

  return {
    x: half + (point.longitude - centerLongitude) * scale * unitsPerDegree,
    y: half - (point.latitude - centerLatitude) * unitsPerDegree,
  }
}
