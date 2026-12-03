/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 353: o resumo e a lista paginada leem pelo mesmo recorte do portal. Prova por texto de
 * fonte — um degrau sem `companyId` ou um filtro de dono vindo do cliente compila e passa em
 * todo caminho feliz.
 */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8')
}

const SUMMARY = read(
  '../../src/contractor-portal/infrastructure/contractor-delivery-summary.query.ts',
)
const DELIVERY = read('../../src/contractor-portal/infrastructure/contractor-delivery.query.ts')
const OCCURRENCE = read('../../src/contractor-portal/infrastructure/contractor-occurrence.query.ts')
const REPOSITORY = read(
  '../../src/contractor-portal/infrastructure/drizzle-contractor-portal.repository.ts',
)
const USE_CASES = [
  read('../../src/contractor-portal/application/read-contractor-delivery-summary.use-case.ts'),
  read('../../src/contractor-portal/application/read-contractor-delivery-page.use-case.ts'),
]
const ROUTES = read('../../src/contractor-portal/presentation/contractor-delivery.routes.ts')

function joinsOf(source: string): readonly string[] {
  return [...source.split('.innerJoin(').slice(1), ...source.split('.leftJoin(').slice(1)].map(
    (join) => join.slice(0, join.indexOf('),')),
  )
}

describe('resumo e lista paginada do portal: tenant e recorte (spec 353)', () => {
  test('toda junção leva o companyId, e o resumo filtra pela empresa e pelo recorte', () => {
    for (const join of [...joinsOf(SUMMARY), ...joinsOf(DELIVERY)]) {
      // `geocoded_addresses` não tem empresa de propósito (a coordenada de um endereço não é de ninguém).
      if (join.startsWith('geocodedAddresses,')) continue
      expect(join).toInclude('ompanyId')
    }
    expect(SUMMARY).toInclude('eq(nfeDocuments.companyId, input.companyId)')
    expect(SUMMARY).toInclude('input.scope.taxIds')
    expect(SUMMARY).toInclude('buildPeriodCondition(input.period)')
    expect(DELIVERY).toInclude('buildPeriodCondition(input.period)')
  })

  test('a contagem de ocorrência abertas usa a fronteira de visibilidade da 164', () => {
    const count = OCCURRENCE.slice(
      OCCURRENCE.indexOf('export async function countContractorOpenOccurrences('),
      OCCURRENCE.indexOf('export async function listContractorOccurrences('),
    )

    expect(count).toInclude('CONTRACTOR_VISIBLE_CASE_STATUSES')
    expect(count).toInclude('buildScopeCondition(database, input.scope, OCCURRENCE_DOCUMENT)')
    expect(count).toInclude('eq(tripDocumentOccurrences.companyId, input.companyId)')
    for (const join of joinsOf(count)) expect(join).toInclude('ompanyId')
  })

  test('o escopo sai de resolveScope e nenhuma assinatura aceita documento do cliente', () => {
    for (const useCase of USE_CASES) {
      expect(useCase).toInclude('repository.resolveScope({ context })')
      expect(useCase).not.toMatch(/taxId|contractorId/u)
    }
    expect(REPOSITORY).not.toMatch(/summarizeDeliveries\(input: \{[^}]*taxId/u)
    expect(ROUTES).not.toMatch(/searchParams\.get\('(taxId|contractorId|document)'\)/u)
    expect(ROUTES).toInclude("query.get('cursor')")
  })
})
