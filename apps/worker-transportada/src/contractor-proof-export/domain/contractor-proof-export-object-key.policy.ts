/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * A chave do PDF de uma tentativa; a mesma regra serve ao envio, à limpeza da falha e à varredura de órfãos.
 */
import { CONTRACTOR_PROOF_EXPORT_OBJECT_PREFIX } from '../../shared/contractor-proof-export.constant.js'

export function buildProofExportObjectKey(params: {
  readonly attempt: number
  readonly companyId: string
  readonly exportId: string
}): string {
  return `${CONTRACTOR_PROOF_EXPORT_OBJECT_PREFIX}/${params.companyId}/${params.exportId}/${params.attempt}.pdf`
}

/** Todas as tentativas já feitas (1..attempt): o que o pedido pode ter deixado no bucket. */
export function listProofExportAttemptKeys(params: {
  readonly attempt: number
  readonly companyId: string
  readonly exportId: string
}): readonly string[] {
  return Array.from({ length: params.attempt }, (_, index) =>
    buildProofExportObjectKey({ ...params, attempt: index + 1 }),
  )
}
