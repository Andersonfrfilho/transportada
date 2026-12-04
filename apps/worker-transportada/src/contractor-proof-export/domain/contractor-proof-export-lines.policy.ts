/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Cópia por valor de `buildContractorProofInfoLines` da API. Nunca id de viagem, motorista, placa,
 * valor de frete nem dados de quem recebeu: só a nota do cliente, o tipo do comprovante e as datas.
 */
import {
  PROOF_KIND_LABELS,
  PROOF_PDF_TEXT,
  PROOF_REPORT_FIELD_SEPARATOR,
  PROOF_REPORT_TIME_ZONE,
} from './contractor-proof-export-text.constant.js'
import type { PeriodProof } from './contractor-proof-export.types.js'

const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  hour: '2-digit',
  hour12: false,
  minute: '2-digit',
  month: '2-digit',
  timeZone: PROOF_REPORT_TIME_ZONE,
  year: 'numeric',
})

export function formatProofDateTime(instant: Date): string {
  const parts = Object.fromEntries(
    dateTimeFormatter.formatToParts(instant).map((part) => [part.type, part.value]),
  )
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`
}

function join(fields: readonly (string | undefined)[]): string {
  return fields
    .filter((field): field is string => field !== undefined && field !== '')
    .join(PROOF_REPORT_FIELD_SEPARATOR)
}

export function buildProofInfoLines(input: {
  readonly index: number
  readonly proof: PeriodProof
  readonly total: number
}): readonly string[] {
  const { note } = input.proof
  const kind = PROOF_KIND_LABELS[input.proof.kind]
  return [
    join([
      `${PROOF_PDF_TEXT.documentTitle} ${note.number}`,
      `${PROOF_PDF_TEXT.documentSeries} ${note.series}`,
      input.total > 1 ? `${kind} ${input.index} ${PROOF_PDF_TEXT.of} ${input.total}` : kind,
    ]),
    note.recipientName ?? '',
    join([
      `${PROOF_PDF_TEXT.attachedAt} ${formatProofDateTime(input.proof.createdAt)}`,
      note.deliveredAt === null
        ? undefined
        : `${PROOF_PDF_TEXT.deliveredAt} ${formatProofDateTime(note.deliveredAt)}`,
      note.returnedAt === null
        ? undefined
        : `${PROOF_PDF_TEXT.returnedAt} ${formatProofDateTime(note.returnedAt)}`,
    ]),
  ]
}
