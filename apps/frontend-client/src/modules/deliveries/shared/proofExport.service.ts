/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { ProofExport, ProofExportStatus } from '@/modules/shared/portal.types'

export const PROOF_EXPORT_POLL_MS = 3_000

export const PROOF_EXPORT_STATUS_LABELS: Readonly<Record<ProofExportStatus, string>> = {
  expired: 'Expirado',
  failed: 'Falhou',
  generating: 'Gerando',
  pending: 'Na fila',
  ready: 'Pronto',
}

const FAILURE_MESSAGES: Readonly<Record<string, string>> = {
  GENERATION_ABANDONED: 'A geração foi interrompida. Gere de novo.',
  GENERATION_FAILED: 'Não foi possível gerar o PDF. Gere de novo.',
  NO_PROOFS: 'Nenhum comprovante de entrega neste período.',
  PDF_TOO_LARGE: 'O PDF ficou grande demais. Escolha um período menor.',
}

const FAILURE_FALLBACK = 'Não foi possível gerar o PDF. Gere de novo.'

/** Enquanto há pedido na fila ou sendo gerado, a lista se atualiza sozinha. */
export function hasProofExportInProgress(exports: readonly ProofExport[]): boolean {
  return exports.some((item) => item.status === 'pending' || item.status === 'generating')
}

export function proofExportFailureMessage(failureCode: string | null): string {
  return (failureCode !== null ? FAILURE_MESSAGES[failureCode] : undefined) ?? FAILURE_FALLBACK
}

export function canDownloadProofExport(item: ProofExport): boolean {
  return item.status === 'ready'
}

export function canRetryProofExport(item: ProofExport): boolean {
  return item.status === 'failed' || item.status === 'expired'
}

function formatDay(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-')
  return year === undefined || month === undefined || day === undefined
    ? value
    : `${day}/${month}/${year}`
}

/** "01/11/2026 a 30/11/2026"; sem datas, o pedido cobriu todo o período. */
export function proofExportPeriodLabel(item: ProofExport): string {
  const { from, until } = item.filter
  if (from === null && until === null) return 'Todo o período'
  if (from !== null && until !== null) return `${formatDay(from)} a ${formatDay(until)}`
  return from !== null ? `A partir de ${formatDay(from)}` : `Até ${formatDay(until ?? '')}`
}

export function proofExportRequestedMessage(): string {
  return 'Pedido recebido. Acompanhe em "Meus PDFs".'
}

export function proofExportErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null
  if (code === 'CONTRACTOR_DELIVERY_PROOFS_EMPTY') {
    return 'Nenhum comprovante de entrega neste período.'
  }
  if (code === 'CONTRACTOR_PROOF_EXPORT_TOO_LARGE') {
    return 'Há comprovantes demais neste filtro. Escolha um período menor.'
  }
  if (code === 'CONTRACTOR_PROOF_EXPORT_TOO_MANY_IN_FLIGHT') {
    return 'Você já tem 3 PDFs sendo gerados. Aguarde um terminar em "Meus PDFs".'
  }
  const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : 0
  if (status === 429) return 'Muitos pedidos seguidos. Tente de novo em alguns minutos.'

  return 'Não foi possível pedir o PDF agora. Tente de novo.'
}
