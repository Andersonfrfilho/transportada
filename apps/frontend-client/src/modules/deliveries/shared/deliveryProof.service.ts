/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { DeliveryProof, DeliveryProofKind } from '@/modules/shared/portal.types'
import { formatShortDateTime } from '@/modules/shared/reportFormat.service'

export const PROOF_KIND_LABELS: Readonly<Record<DeliveryProofKind, string>> = {
  cargo: 'Foto da carga',
  photo: 'Canhoto',
  signature: 'Assinatura',
}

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
