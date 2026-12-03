/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * As linhas de cada bloco do PDF do portal. Nunca id de viagem, motorista, placa, valor de frete nem
 * dados de quem recebeu: só a nota do cliente, o tipo do comprovante e as datas.
 */
import { formatTripProofDateTime } from '../../trips/domain/trip-proof-block-info.policy.js'
import { TRIP_PROOF_REPORT_FIELD_SEPARATOR } from '../../trips/domain/trip-proof-report.constant.js'
import type { ContractorPeriodProof } from '../application/contractor-delivery-proof.types.js'
import {
  CONTRACTOR_PROOF_KIND_LABELS,
  CONTRACTOR_PROOF_PDF_TEXT,
} from './contractor-delivery-proof.constant.js'

export function buildContractorProofInfoLines(input: {
  readonly index: number
  readonly proof: ContractorPeriodProof
  readonly total: number
}): readonly string[] {
  const { note } = input.proof
  const kind = CONTRACTOR_PROOF_KIND_LABELS[input.proof.kind]
  return [
    join([
      `${CONTRACTOR_PROOF_PDF_TEXT.documentTitle} ${note.number}`,
      `${CONTRACTOR_PROOF_PDF_TEXT.documentSeries} ${note.series}`,
      input.total > 1
        ? `${kind} ${input.index} ${CONTRACTOR_PROOF_PDF_TEXT.of} ${input.total}`
        : kind,
    ]),
    note.recipientName ?? '',
    join([
      `${CONTRACTOR_PROOF_PDF_TEXT.attachedAt} ${formatTripProofDateTime(input.proof.createdAt.toISOString())}`,
      note.deliveredAt === null
        ? undefined
        : `${CONTRACTOR_PROOF_PDF_TEXT.deliveredAt} ${formatTripProofDateTime(note.deliveredAt.toISOString())}`,
      note.returnedAt === null
        ? undefined
        : `${CONTRACTOR_PROOF_PDF_TEXT.returnedAt} ${formatTripProofDateTime(note.returnedAt.toISOString())}`,
    ]),
  ]
}

function join(fields: readonly (string | undefined)[]): string {
  return fields
    .filter((field): field is string => field !== undefined && field !== '')
    .join(TRIP_PROOF_REPORT_FIELD_SEPARATOR)
}
