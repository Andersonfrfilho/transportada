/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { z } from 'zod'

export const CONTRACTOR_PROOF_EXPORT_EVENT_TYPE = {
  REQUESTED: 'transportada.contractor-proof-export.requested',
} as const

/**
 * Spec 354 D1: o pedido carrega **referência** — empresa e pedido —, nunca filtro, recorte nem dado
 * pessoal (`security.md` §6); o worker lê tudo do banco no momento de gerar.
 */
export const contractorProofExportEnvelopeV1Schema = z.strictObject({
  companyId: z.uuid(),
  correlationId: z.string().trim().min(1).max(128),
  eventId: z.uuid(),
  occurredAt: z.iso.datetime(),
  payload: z.strictObject({ exportId: z.uuid() }),
  type: z.literal(CONTRACTOR_PROOF_EXPORT_EVENT_TYPE.REQUESTED),
  version: z.literal(1),
})

export type ContractorProofExportEnvelopeV1 = z.infer<typeof contractorProofExportEnvelopeV1Schema>
