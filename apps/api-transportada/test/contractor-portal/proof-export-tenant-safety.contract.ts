/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: por texto de fonte, porque uma assinatura que aceitasse `taxId`, `contractorId` ou `companyId` do payload
 * compilaria e passaria em todo teste de caminho feliz.
 */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

function readSource(relativePath: string): string {
  return readFileSync(
    new URL(`../../src/contractor-portal/${relativePath}`, import.meta.url),
    'utf8',
  )
}

const ROUTES = readSource('presentation/contractor-proof-export.routes.ts')
const REQUEST = readSource('application/request-contractor-proof-export.use-case.ts')
const LINK = readSource('application/read-contractor-proof-export-link.use-case.ts')
const POLICY = readSource('application/contractor-proof-export-downloadable.policy.ts')
const ARCHIVE = readSource('application/read-contractor-proof-export-archive.use-case.ts')
const REPOSITORY = readSource('infrastructure/drizzle-contractor-proof-export.repository.ts')

describe('pedido de PDF de comprovantes: o recorte nunca vem do payload (spec 354)', () => {
  test('as rotas não leem documento, contratante nem empresa da requisição', () => {
    for (const forbidden of ['taxId', 'contractorId', "get('companyId')", 'body.companyId']) {
      expect(ROUTES).not.toContain(forbidden)
    }
    expect(ROUTES).toContain('context.scope')
  })

  test('o caso de uso pede o recorte a resolveScope, nunca a um parâmetro', () => {
    expect(REQUEST).toContain('portal.resolveScope({ context })')
    expect(REQUEST).not.toMatch(/params\.(scope|taxIds|contractorIds)/u)
    expect(POLICY).toContain('portal.resolveScope({ context })')
    expect(LINK).toContain('readDownloadableProofExport')
    expect(ARCHIVE).toContain('readDownloadableProofExport')
    expect(ARCHIVE).not.toMatch(/params\.(scope|taxIds|contractorIds)/u)
  })

  test('o repositório confere empresa e dono em toda leitura do portal', () => {
    const findForUser = REPOSITORY.slice(
      REPOSITORY.indexOf('public async findForUser'),
      REPOSITORY.indexOf('public async listForUser'),
    )
    const listForUser = REPOSITORY.slice(
      REPOSITORY.indexOf('public async listForUser'),
      REPOSITORY.indexOf('public async listForCompany'),
    )
    for (const method of [findForUser, listForUser]) {
      expect(method).toContain('contractorProofExports.companyId, params.companyId')
      expect(method).toContain('contractorProofExports.requestedByUserId, params.userId')
    }
    const adminList = REPOSITORY.slice(
      REPOSITORY.indexOf('public async listForCompany'),
      REPOSITORY.indexOf('public async retryMany'),
    )
    expect(adminList).toContain('contractorProofExports.companyId, params.companyId')
  })
})
