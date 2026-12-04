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
const SCOPE = read(
  '../../src/contractor-portal/infrastructure/contractor-delivery-scope.support.ts',
)
const BREAKDOWN = read(
  '../../src/contractor-portal/infrastructure/contractor-delivery-breakdown.query.ts',
)
const OCCURRENCE_STAGE = read(
  '../../src/contractor-portal/infrastructure/contractor-occurrence-stage.query.ts',
)
const RECIPIENT_DWELL = read(
  '../../src/contractor-portal/infrastructure/contractor-recipient-dwell.query.ts',
)
const TIMING_ROUTES = read(
  '../../src/contractor-portal/presentation/contractor-delivery-timing.routes.ts',
)
const DELIVERY = read('../../src/contractor-portal/infrastructure/contractor-delivery.query.ts')
const ROUTE_QUERY = read(
  '../../src/contractor-portal/infrastructure/contractor-delivery-route.query.ts',
)
const OCCURRENCE = read('../../src/contractor-portal/infrastructure/contractor-occurrence.query.ts')
const REPOSITORY = read(
  '../../src/contractor-portal/infrastructure/drizzle-contractor-portal.repository.ts',
)
const USE_CASES = [
  read('../../src/contractor-portal/application/read-contractor-delivery-summary.use-case.ts'),
  read('../../src/contractor-portal/application/read-contractor-delivery-breakdowns.use-case.ts'),
  read('../../src/contractor-portal/application/read-contractor-delivery-page.use-case.ts'),
  read('../../src/contractor-portal/application/read-contractor-delivery-timing.use-case.ts'),
]
const ROUTES = read('../../src/contractor-portal/presentation/contractor-delivery.routes.ts')
const BREAKDOWN_ROUTES = read(
  '../../src/contractor-portal/presentation/contractor-delivery-breakdown.routes.ts',
)
const PROOFS = read(
  '../../src/contractor-portal/infrastructure/drizzle-contractor-delivery-proof.repository.ts',
)
const PROOF_USE_CASES = [
  read('../../src/contractor-portal/application/read-contractor-delivery-proofs.use-case.ts'),
  read('../../src/contractor-portal/application/export-contractor-proof-pdf.use-case.ts'),
]
const PROOF_ROUTES = read(
  '../../src/contractor-portal/presentation/contractor-delivery-proof.routes.ts',
)

function joinsOf(source: string): readonly string[] {
  return [...source.split('.innerJoin(').slice(1), ...source.split('.leftJoin(').slice(1)].map(
    (join) => join.slice(0, join.indexOf('),')),
  )
}

describe('resumo e lista paginada do portal: tenant e recorte (spec 353)', () => {
  test('toda junção leva o companyId, e o resumo filtra pela empresa e pelo recorte', () => {
    for (const join of [
      ...joinsOf(SUMMARY),
      ...joinsOf(SCOPE),
      ...joinsOf(BREAKDOWN),
      ...joinsOf(DELIVERY),
      ...joinsOf(ROUTE_QUERY),
      ...joinsOf(OCCURRENCE_STAGE),
      ...joinsOf(RECIPIENT_DWELL),
    ]) {
      // `geocoded_addresses` não tem empresa de propósito (a coordenada de um endereço não é de ninguém).
      if (join.startsWith('geocodedAddresses,')) continue
      expect(join).toInclude('ompanyId')
    }
    // O recorte mora num lugar só (a base do resumo e dos recortes do relatório); as consultas passam por ele.
    expect(SCOPE).toInclude('eq(nfeDocuments.companyId, input.companyId)')
    expect(SCOPE).toInclude('input.scope.taxIds')
    expect(SCOPE).toInclude('buildPeriodCondition(input.period)')
    expect(SUMMARY).toInclude('withContractorScope(')
    expect(SUMMARY).not.toInclude('.where(')
    expect(BREAKDOWN).not.toInclude('.where(')
    expect(BREAKDOWN).not.toInclude('exists(')
    expect(DELIVERY).toInclude('buildPeriodCondition(input.period)')
    // Os tempos (spec 354 T6.7/T6.8): o dwell passa pela base única e a etapa da ocorrência filtra empresa, período e escopo.
    expect(RECIPIENT_DWELL).toInclude('withContractorScope(')
    expect(RECIPIENT_DWELL).not.toInclude('.where(sql')
    expect(OCCURRENCE_STAGE).toInclude('eq(tripDocumentOccurrences.companyId, input.companyId)')
    expect(OCCURRENCE_STAGE).toInclude(
      'buildScopeCondition(database, input.scope, OCCURRENCE_DOCUMENT)',
    )
    expect(OCCURRENCE_STAGE).toInclude('lt(OCCURRENCE_OPENED_AT, input.period.until)')
  })

  test('a contagem de ocorrência abertas usa a fronteira de visibilidade da 164', () => {
    const count = OCCURRENCE.slice(
      OCCURRENCE.indexOf('export async function countContractorOpenOccurrences('),
      OCCURRENCE.indexOf('export async function listContractorOccurrences('),
    )

    // A fronteira vem do helper compartilhado (sem tratativa ou tratativa visível), que cita as fases visíveis.
    expect(count).toInclude('VISIBLE_OR_WITHOUT_CASE')
    expect(OCCURRENCE).toMatch(/VISIBLE_OR_WITHOUT_CASE = [^\n]*CONTRACTOR_VISIBLE_CASE_STATUSES/u)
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
    expect(BREAKDOWN_ROUTES).not.toMatch(/searchParams\.get\('(taxId|contractorId|document)'\)/u)
    expect(BREAKDOWN_ROUTES).toInclude('parseContractorPeriod(')
    expect(TIMING_ROUTES).toInclude('parseContractorPeriod(')
    expect(TIMING_ROUTES).not.toMatch(/searchParams\.get\('(taxId|contractorId|document)'\)/u)
    expect(REPOSITORY).not.toMatch(/summarizeBreakdowns\([\s\S]{0,200}taxId/u)
    expect(ROUTES).toInclude("query.get('cursor')")
  })

  /** Comprovantes no portal: o mesmo recorte, por texto de fonte, e o canhoto recusado nunca sai. */
  test('os comprovantes leem pela empresa e pelo recorte, nunca por documento do cliente', () => {
    for (const join of joinsOf(PROOFS)) expect(join).toInclude('ompanyId')
    expect(PROOFS).toInclude('eq(nfeDocuments.companyId, input.companyId)')
    expect(PROOFS).toInclude('eq(tripDeliveryProofs.companyId, input.companyId)')
    expect(PROOFS).toInclude('scope.taxIds')
    expect(PROOFS).toInclude('CONTRACTOR_ROLES')
    expect(PROOFS).toInclude('buildPeriodCondition(input.period)')
    expect(PROOFS).toInclude('TRIP_DELIVERY_PROOF_CANHOTO_REJECTED_REVIEW')
    for (const useCase of PROOF_USE_CASES) {
      expect(useCase).toInclude('repository.resolveScope({ context })')
      expect(useCase).not.toMatch(/taxId|contractorId/u)
    }
    expect(PROOF_ROUTES).not.toMatch(/searchParams\.get\('(taxId|contractorId|document)'\)/u)
    // Nenhuma rota do portal recebe id interno: a imagem é a chave da nota mais a posição.
    expect(PROOF_ROUTES).not.toMatch(/:id\b|:proofId|canonicalUuid/u)
  })
})
