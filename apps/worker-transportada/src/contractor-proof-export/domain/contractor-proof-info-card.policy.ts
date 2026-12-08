/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * O cartão de cada comprovante do PDF do portal (mais dados da nota, em blocos rotulados). Só o que é da nota do
 * contratante: nunca id de viagem, motorista, placa, valor de frete nem dados de quem recebeu.
 */
import { formatProofDateTime } from './contractor-proof-export-lines.policy.js'
import {
  PROOF_CARD_TEXT,
  PROOF_KIND_LABELS,
  PROOF_PDF_TEXT,
} from './contractor-proof-export-text.constant.js'
import type { ProofInfoCard, ProofInfoCell, PeriodProof } from './contractor-proof-export.types.js'

const EMPTY_VALUE = '—'
const ACCESS_KEY_PATTERN = /^[0-9]{44}$/u

function present(value: string | null | undefined): string | undefined {
  const text = value?.trim()
  return text === undefined || text === '' ? undefined : text
}

/** "1234567.5" vira "R$ 1.234.567,50": só texto, sem passar por número de ponto flutuante. */
export function formatProofMoney(value: string | null | undefined): string | undefined {
  const text = present(value)
  if (text === undefined || !/^[0-9]+(\.[0-9]+)?$/u.test(text)) return undefined
  const [integer = '0', fraction = ''] = text.split('.')
  const grouped = integer.replace(/\B(?=([0-9]{3})+(?![0-9]))/gu, '.')
  const cents = fraction.padEnd(2, '0').slice(0, 2)
  return `R$ ${grouped},${cents}`
}

export function formatProofAccessKey(value: string | null | undefined): string | undefined {
  const key = present(value)
  if (key === undefined || !ACCESS_KEY_PATTERN.test(key)) return undefined
  return key.replace(/([0-9]{4})(?=[0-9])/gu, '$1 ')
}

function cell(label: string, value: string | undefined, span: 1 | 2 | 3 = 1): ProofInfoCell {
  return { label, span, value: value ?? EMPTY_VALUE }
}

export function buildProofInfoCard(input: {
  readonly index: number
  readonly proof: PeriodProof
  readonly total: number
}): ProofInfoCard {
  const { note } = input.proof
  const kind = PROOF_KIND_LABELS[input.proof.kind]
  const place = [present(note.recipientCity), present(note.recipientState)]
    .filter((part): part is string => part !== undefined)
    .join(' / ')
  const closing =
    note.returnedAt !== null && note.returnedAt !== undefined
      ? cell(PROOF_CARD_TEXT.returnedAt, formatProofDateTime(note.returnedAt))
      : cell(
          PROOF_CARD_TEXT.deliveredAt,
          note.deliveredAt === null ? undefined : formatProofDateTime(note.deliveredAt),
        )
  return {
    accessKey: formatProofAccessKey(note.accessKey),
    badge: input.total > 1 ? `${kind} ${input.index} ${PROOF_PDF_TEXT.of} ${input.total}` : kind,
    rows: [
      [
        cell(PROOF_CARD_TEXT.recipient, present(note.recipientName), 2),
        cell(PROOF_CARD_TEXT.destination, place === '' ? undefined : place),
      ],
      [cell(PROOF_CARD_TEXT.address, present(note.recipientAddress), 3)],
      [
        cell(PROOF_CARD_TEXT.emitter, present(note.emitterName), 2),
        cell(PROOF_CARD_TEXT.amount, formatProofMoney(note.totalValue)),
      ],
      [
        cell(
          PROOF_CARD_TEXT.issuedAt,
          note.issuedAt === null || note.issuedAt === undefined
            ? undefined
            : formatProofDateTime(note.issuedAt).slice(0, 10),
        ),
        cell(PROOF_CARD_TEXT.attachedAt, formatProofDateTime(input.proof.createdAt)),
        closing,
      ],
    ],
    title: `${PROOF_PDF_TEXT.documentTitle} ${note.number} · ${PROOF_PDF_TEXT.documentSeries} ${note.series}`,
  }
}
