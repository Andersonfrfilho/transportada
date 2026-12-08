/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { createHash } from 'node:crypto'

import type { ContractorProofExportFilter } from '../application/contractor-proof-export.types.js'

const DAY_LENGTH = 10

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

/** O recorte vira uma assinatura: vínculo que muda deixa de casar com o pedido antigo. */
export function buildContractorProofExportScopeSignature(taxIds: readonly string[]): string {
  return sha256([...new Set(taxIds)].sort().join(','))
}

/**
 * Empresa + usuário + recorte + filtro normalizado. O período entra por dia: o padrão ("últimos 30 dias até
 * agora") muda a cada milissegundo e nunca casaria com o pedido anterior.
 */
export function buildContractorProofExportIdempotencyKey(params: {
  readonly companyId: string
  readonly filter: ContractorProofExportFilter
  readonly scopeSignature: string
  readonly userId: string
}): string {
  const { filter } = params
  return sha256(
    JSON.stringify([
      params.companyId,
      params.userId,
      params.scopeSignature,
      filter.from.slice(0, DAY_LENGTH),
      filter.until.slice(0, DAY_LENGTH),
      filter.status ?? '',
      (filter.search ?? '').trim().toLowerCase(),
      // Sem lote a chave é a de antes (o pedido do filtro inteiro continua casando com o que já existe).
      // Sem faixa de número a chave é a de antes.
      ...(filter.numberFrom === undefined && filter.numberTo === undefined
        ? []
        : ['n', filter.numberFrom ?? '', filter.numberTo ?? '']),
      ...(filter.advanced === undefined ? [] : ['a', JSON.stringify(filter.advanced)]),
      ...(filter.batch === undefined ? [] : [filter.batch, filter.batchSize ?? '']),
    ]),
  )
}
