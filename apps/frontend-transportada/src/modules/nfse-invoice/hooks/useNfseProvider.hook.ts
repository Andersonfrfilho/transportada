/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { getIdentityEnvironment } from '@/modules/identity/shared/identityEnvironment.config'
import { getKeycloakAuthProvider } from '@/modules/identity/shared/KeycloakAuthProvider.provider'

import type { NfseProvider, NfseProviderSettings } from '../shared/nfseProvider.service'
import { createNfseProviderClient } from '../shared/nfseProviderClient.service'

export const NFSE_PROVIDER_QUERY_KEY = ['nfse-invoice', 'provider'] as const

function createClient() {
  return createNfseProviderClient({
    apiUrl: getIdentityEnvironment().apiBaseUrl,
    fetch: (request) => fetch(request),
    getAccessToken: () => getKeycloakAuthProvider().getAccessToken(),
  })
}

/** `enabled` é `settings.manage`: sem a permissão a API recusaria a leitura. */
export function useNfseProviderQuery(input: Readonly<{ enabled: boolean }>) {
  return useQuery<NfseProviderSettings>({
    enabled: input.enabled,
    queryFn: () => createClient().get(),
    queryKey: NFSE_PROVIDER_QUERY_KEY,
    retry: false,
  })
}

/** Sem otimismo: trocar de provedor é decisão fiscal, a tela só muda com a resposta da API. */
export function useSaveNfseProviderMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (provider: NfseProvider) => createClient().save(provider),
    onSuccess: (settings) => {
      queryClient.setQueryData(NFSE_PROVIDER_QUERY_KEY, settings)
    },
  })
}
