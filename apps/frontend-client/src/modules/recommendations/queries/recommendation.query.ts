/* Copyright (c) 2026 Ada Technology. MIT License. */
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import type { DeliveryPeriodQuery } from '@/modules/shared/portal.types'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import type { ServedRecipientsQuery } from '@/modules/shared/recommendation.types'

export const RECOMMENDATIONS_KEY = ['client', 'recommendations'] as const

/** Falha só esconde a aba: sem a leitura das chaves, o portal segue como estava. */
export function usePortalFeatures(client: PortalClient) {
  return useQuery({
    queryFn: () => client.readPortalFeatures(),
    queryKey: ['client', 'portal-features'],
  })
}

export function useServedRecipients(
  client: PortalClient,
  input: { readonly period: DeliveryPeriodQuery | null; readonly query: ServedRecipientsQuery },
) {
  return useQuery({
    enabled: input.period !== null,
    // Trocar página, busca ou ordem mantém a tabela anterior até a nova chegar (sem piscar o esqueleto).
    placeholderData: keepPreviousData,
    queryFn: () => client.listServedRecipients({ period: input.period ?? {}, query: input.query }),
    queryKey: [...RECOMMENDATIONS_KEY, 'recipients', input.period ?? {}, input.query],
  })
}

export function useCoverageCities(client: PortalClient, input: { readonly enabled: boolean }) {
  return useQuery({
    enabled: input.enabled,
    queryFn: () => client.listCoverageCities(),
    queryKey: [...RECOMMENDATIONS_KEY, 'coverage-cities'],
  })
}
