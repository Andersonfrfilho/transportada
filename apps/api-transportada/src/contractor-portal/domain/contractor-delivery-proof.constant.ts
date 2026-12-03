/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Comprovantes de entrega no portal do contratante. O PDF reusa o desenho do relatório de canhotos
 * do painel (spec 253); só as linhas de cada bloco são do portal, sem viagem, motorista nem frete.
 */
import type { TripDeliveryProofKind } from '../../database/trip.schema.js'

/** O mesmo teto do PDF do painel: o PDF é montado em memória, uma imagem de cada vez. */
export const CONTRACTOR_PROOF_PDF_MAX_PROOFS = 200

export const CONTRACTOR_PROOF_PDF_FILENAME_PREFIX = 'comprovantes'

/** Só imagem sai pela rota de bytes: o objeto é servido com o tipo gravado e `nosniff`. */
export const CONTRACTOR_PROOF_IMAGE_MIME_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
])

export const CONTRACTOR_PROOF_KIND_LABELS: Readonly<Record<TripDeliveryProofKind, string>> = {
  cargo: 'Foto da carga',
  photo: 'Canhoto',
  signature: 'Assinatura',
}

export const CONTRACTOR_PROOF_PDF_TEXT = {
  attachedAt: 'Anexado em',
  deliveredAt: 'Entregue em',
  documentSeries: 'Série',
  documentTitle: 'NF-e',
  of: 'de',
  returnedAt: 'Devolvida em',
  truncated: `Este PDF traz os ${CONTRACTOR_PROOF_PDF_MAX_PROOFS} primeiros comprovantes do período. Escolha um período menor para ver os demais.`,
} as const
