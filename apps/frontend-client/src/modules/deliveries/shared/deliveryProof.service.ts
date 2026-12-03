/* Copyright (c) 2026 Ada Technology. MIT License. */
import type {
  DeliveryPeriodQuery,
  DeliveryProof,
  DeliveryProofKind,
} from '@/modules/shared/portal.types'
import { PortalRequestError } from '@/modules/shared/portalClient.service'
import { formatShortDateTime } from '@/modules/shared/reportFormat.service'

export const PROOF_KIND_LABELS: Readonly<Record<DeliveryProofKind, string>> = {
  cargo: 'Foto da carga',
  photo: 'Canhoto',
  signature: 'Assinatura',
}

const PROOFS_EMPTY_CODE = 'CONTRACTOR_DELIVERY_PROOFS_EMPTY'
const PROOFS_PDF_BUSY_CODE = 'CONTRACTOR_PROOF_PDF_BUSY'
const TOO_MANY_REQUESTS_STATUS = 429

/** "Canhoto" quando é o único do tipo; "Canhoto 2" quando a nota tem mais de um. */
export function proofLabel(proof: DeliveryProof, proofs: readonly DeliveryProof[]): string {
  const sameKind = proofs.filter((candidate) => candidate.kind === proof.kind)
  const label = PROOF_KIND_LABELS[proof.kind]
  if (sameKind.length < 2) return label

  return `${label} ${sameKind.indexOf(proof) + 1}`
}

export function proofCaption(proof: DeliveryProof): string {
  return `Anexado em ${formatShortDateTime(proof.createdAt)}`
}

/** O que dizer quando o PDF não sai: período vazio, limite de pedidos ou falha genérica. */
export function proofsPdfErrorMessage(error: unknown): string {
  if (error instanceof PortalRequestError && error.code === PROOFS_EMPTY_CODE) {
    return 'Nenhum comprovante de entrega neste período.'
  }
  if (error instanceof PortalRequestError && error.code === PROOFS_PDF_BUSY_CODE) {
    return 'O PDF anterior ainda está sendo gerado. Aguarde ele terminar.'
  }
  if (error instanceof PortalRequestError && error.status === TOO_MANY_REQUESTS_STATUS) {
    return 'Muitos pedidos seguidos. Tente de novo em alguns minutos.'
  }

  return 'Não foi possível gerar o PDF agora. Tente de novo.'
}

export function proofsPdfFileName(period: DeliveryPeriodQuery): string {
  const range = [period.from, period.to].filter((part): part is string => part !== undefined)

  return range.length === 0 ? 'comprovantes.pdf' : `comprovantes-${range.join('-a-')}.pdf`
}
