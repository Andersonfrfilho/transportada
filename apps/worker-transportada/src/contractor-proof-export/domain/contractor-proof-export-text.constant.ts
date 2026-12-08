/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Textos pt-BR do PDF do portal: cópia por valor das constantes da API (`contractor-delivery-proof.constant.ts`
 * e `trip-proof-report.constant.ts`), cobrada pelo golden `proof-pdf-lines.golden.json`.
 */
import { CONTRACTOR_PROOF_EXPORT_MAX_PROOFS } from '../../shared/contractor-proof-export.constant.js'
import type { ProofKind } from './contractor-proof-export.types.js'

export const PROOF_REPORT_TIME_ZONE = 'America/Sao_Paulo'
export const PROOF_REPORT_FIELD_SEPARATOR = ' · '
export const PROOF_REPORT_DRAWABLE_MIME_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
])

export const PROOF_REPORT_TEXT = {
  exportedBy: 'Exportado por',
  generatedAt: 'Gerado em',
  imageUnavailable: 'Imagem indisponível',
  pageLabel: 'Página',
  pageOf: 'de',
  unknownCarrier: 'Transportadora',
  unknownExporter: 'Usuário não identificado',
} as const

export const PROOF_KIND_LABELS: Readonly<Record<ProofKind, string>> = {
  cargo: 'Foto da carga',
  photo: 'Canhoto',
  signature: 'Assinatura',
}

export const PROOF_PDF_TEXT = {
  attachedAt: 'Anexado em',
  deliveredAt: 'Entregue em',
  documentSeries: 'Série',
  documentTitle: 'NF-e',
  of: 'de',
  returnedAt: 'Devolvida em',
  truncated: `Este PDF traz os ${CONTRACTOR_PROOF_EXPORT_MAX_PROOFS} primeiros comprovantes. Escolha um período menor ou filtre as notas para ver os demais.`,
} as const

/** Rótulos do cartão de informações de cada comprovante. */
export const PROOF_CARD_TEXT = {
  accessKey: 'Chave de acesso',
  address: 'Endereço de entrega',
  amount: 'Valor da nota',
  attachedAt: 'Anexado em',
  deliveredAt: 'Entregue em',
  destination: 'Destino',
  emitter: 'Emitente',
  issuedAt: 'Emitida em',
  recipient: 'Destinatário',
  returnedAt: 'Devolvida em',
} as const

/** Rodapé do PDF: marca e direitos da AdaTechnology, dona do sistema (a transportada fica só no topo). */
export const PROOF_FOOTER_TEXT = {
  owner: 'AdaTechnology',
  rights: 'Todos os direitos reservados.',
  system: 'Transportada · Sistema de gestão de transporte',
} as const
