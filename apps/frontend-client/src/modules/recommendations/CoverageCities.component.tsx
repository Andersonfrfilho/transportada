/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Badge } from '@/components/ui/badge'
import type { CoverageCity } from '@/modules/shared/recommendation.types'
import { COVERAGE_FREQUENCY_LABEL } from './recommendation.service'

type CoverageCitiesProps = Readonly<{
  cities: readonly CoverageCity[]
  hasError: boolean
  isLoading: boolean
}>

/** Spec 354 B2: onde a transportada já passa e o contratante ainda não tem cliente — cidade e faixa, nada mais. */
export function CoverageCities({ cities, hasError, isLoading }: CoverageCitiesProps) {
  return (
    <section aria-label="Cidades sugeridas" className="panel">
      <h2 className="panel__title">Cidades sugeridas</h2>
      <p className="map-panel__legend">
        Cidades em que a transportadora entrega com frequência e você ainda não tem clientes.
      </p>
      {isLoading && <p aria-busy="true">Carregando as cidades…</p>}
      {hasError && (
        <p className="map-panel__empty">Não foi possível carregar as cidades sugeridas agora.</p>
      )}
      {!isLoading && !hasError && cities.length === 0 && (
        <p className="map-panel__empty">Nenhuma cidade sugerida por enquanto.</p>
      )}
      {cities.length > 0 && (
        <ul aria-label="Cidades sugeridas" className="map-panel__list">
          {cities.map((city) => (
            <li key={city.cityCode}>
              <strong>
                {city.city}/{city.state}
              </strong>{' '}
              <Badge variant={city.frequency === 'weekly' ? 'success' : 'info'}>
                {COVERAGE_FREQUENCY_LABEL[city.frequency]}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
