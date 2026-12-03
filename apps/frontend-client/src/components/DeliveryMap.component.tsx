/* Copyright (c) 2026 Ada Technology. MIT License. */
import { DeliveriesMap } from '@/components/DeliveriesMap.component'
import type { DeliveryLocation } from '@/modules/shared/portal.types'
import {
  MAP_VIEWBOX_SIZE,
  formatCoordinate,
  projectPoint,
  toPoint,
} from '@/modules/deliveries/shared/mapProjection.service'

const GRID_STEPS = 4

type DeliveryMapProps = Readonly<{
  /** Spec 340 D5: a parada de destino, quando cabe na janela do mapa. */
  destination?: Readonly<{ latitude: string; longitude: string }> | null
  location: DeliveryLocation
}>

/**
 * ADR-0050 §5 (atualizada na spec 348): o mapa de ruas é o **nosso** PMTiles, o mesmo do painel; o que
 * está abaixo é a grade de fallback. Nada de tile de terceiro — a CSP declara `frame-src
 * 'none'` e `img-src 'self'`, então nem `iframe` nem imagem remota renderizam aqui, e a coordenada da
 * carga não sai para servidor de mapa nenhum. Mandar a posição a um provedor de mapas para *ver* a
 * posição entregaria a rota do caminhão a um terceiro que não tem contrato conosco.
 *
 * ⚠️ **Não há contorno de município.** A ADR previa a malha do IBGE, como no mapa de zonas do painel,
 * mas o payload mínimo do portal (§4) não carrega cidade nem UF — e alargá-lo só para desenhar um
 * contorno trocaria privacidade por enfeite. O que fica é um localizador com grade e escala: dá a
 * posição e a noção de distância, que é o que a pergunta "onde está minha carga" pede.
 */
export function DeliveryMap({ destination = null, location }: DeliveryMapProps) {
  const point = toPoint(location)
  if (point === null) return null

  return (
    <DeliveriesMap
      ariaLabel={`Posição da carga em ${formatCoordinate(point.latitude)}, ${formatCoordinate(point.longitude)}`}
      caption={`Última posição em ${new Date(location.recordedAt).toLocaleString('pt-BR')}`}
      fallback={<DeliveryGridMap destination={destination} location={location} />}
      markers={[
        {
          destination: destination === null ? null : toPoint(destination),
          id: 'delivery',
          label: 'Posição da carga',
          point,
          status: 'transit',
        },
      ]}
      selectedId="delivery"
    />
  )
}

/** A grade de ~13 km de antes: continua sendo o que se vê quando o mapa de ruas não carrega (D3). */
function DeliveryGridMap({ destination = null, location }: DeliveryMapProps) {
  const point = toPoint(location)
  if (point === null) return null

  const marker = projectPoint({ center: point, point })
  const destinationPoint = destination === null ? null : toPoint(destination)
  const target =
    destinationPoint === null ? null : projectPoint({ center: point, point: destinationPoint })
  const gridStep = MAP_VIEWBOX_SIZE / GRID_STEPS

  return (
    <figure className="panel" style={{ margin: 0 }}>
      <svg
        aria-label={`Posição da carga em ${formatCoordinate(point.latitude)}, ${formatCoordinate(point.longitude)}`}
        className="map"
        role="img"
        viewBox={`0 0 ${MAP_VIEWBOX_SIZE} ${MAP_VIEWBOX_SIZE}`}
      >
        {Array.from({ length: GRID_STEPS - 1 }, (_, index) => (index + 1) * gridStep).map(
          (offset) => (
            <g key={offset} opacity={0.25} stroke="currentColor" strokeWidth={0.3}>
              <line x1={0} x2={MAP_VIEWBOX_SIZE} y1={offset} y2={offset} />
              <line x1={offset} x2={offset} y1={0} y2={MAP_VIEWBOX_SIZE} />
            </g>
          ),
        )}
        {target !== null && (
          <g aria-label="Destino">
            <rect
              fill="var(--color-ready)"
              height={5}
              width={5}
              x={target.x - 2.5}
              y={target.y - 2.5}
            />
          </g>
        )}
        <circle cx={marker.x} cy={marker.y} fill="var(--color-copper)" r={3} />
        <circle
          cx={marker.x}
          cy={marker.y}
          fill="none"
          opacity={0.6}
          r={8}
          stroke="var(--color-copper)"
          strokeWidth={0.6}
        />
      </svg>
      <p className="panel__label">
        {formatCoordinate(point.latitude)}, {formatCoordinate(point.longitude)} · grade de ~13 km
        {target !== null && ' · quadrado verde: destino'}
      </p>
      <figcaption className="panel__label">
        Última posição em {new Date(location.recordedAt).toLocaleString('pt-BR')}
      </figcaption>
    </figure>
  )
}
