/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Comprovantes de entrega no portal do contratante. O PDF reusa o desenho do relatório de canhotos
 * do painel (spec 253); só as linhas de cada bloco são do portal, sem viagem, motorista nem frete.
 */
import type { TripDeliveryProofKind } from '../../database/trip.schema.js'

/**
 * O PDF é montado em memória com a foto original: 200 levaram até 42 s em produção (03/12/2026) e o
 * cliente desistiu. Com 60 fica em poucos segundos; o resto sai filtrando período ou situação.
 */
export const CONTRACTOR_PROOF_PDF_MAX_PROOFS = 60

/** Fotos lidas do bucket ao mesmo tempo por PDF: rápido sem abrir dezenas de conexões. */
export const CONTRACTOR_PROOF_PDF_READ_CONCURRENCY = 6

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
  truncated: `Este PDF traz os ${CONTRACTOR_PROOF_PDF_MAX_PROOFS} primeiros comprovantes. Escolha um período menor ou filtre as notas para ver os demais.`,
} as const
