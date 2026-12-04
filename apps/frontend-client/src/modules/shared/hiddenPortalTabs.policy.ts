/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { PortalTab } from '@/components/PortalHeader.component'
import type { PortalFeatures } from '@/modules/shared/recommendation.types'

/**
 * Spec 354 RF-B6: as abas Recomendações e Coletas dependem de chaves que a transportadora liga (empresa e
 * contratante). Enquanto a leitura das chaves não chega, ou se falhar, as duas ficam ocultas; Repasses some só
 * quando a lista já chegou vazia.
 */
export function computeHiddenPortalTabs(input: {
  readonly chargeBatchCount: number | undefined
  readonly features: PortalFeatures | undefined
}): ReadonlySet<PortalTab> {
  const hidden = new Set<PortalTab>()
  if (input.features?.recommendationsEnabled !== true) hidden.add('recommendations')
  if (input.features?.pickupsEnabled !== true) hidden.add('pickups')
  if (input.chargeBatchCount === 0) hidden.add('charges')

  return hidden
}
