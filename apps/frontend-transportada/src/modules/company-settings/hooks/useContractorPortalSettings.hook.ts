/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { getContractorPortalSettingsClient } from '../shared/contractorPortalSettingsClient.provider'
import type {
  ContractorPortalSettings,
  ContractorPortalSettingsBody,
} from '../shared/contractorPortalSettings.validation'

export const CONTRACTOR_PORTAL_SETTINGS_QUERY_KEY = [
  'company-settings',
  'contractor-portal',
] as const

/** `enabled` é `settings.manage`: sem a permissão a API recusaria a leitura. */
export function useContractorPortalSettingsQuery(input: Readonly<{ enabled: boolean }>) {
  return useQuery<ContractorPortalSettings>({
    enabled: input.enabled,
    queryFn: () => getContractorPortalSettingsClient().get(),
    queryKey: CONTRACTOR_PORTAL_SETTINGS_QUERY_KEY,
    retry: false,
  })
}

export function useSaveContractorPortalSettingsMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: ContractorPortalSettingsBody) =>
      getContractorPortalSettingsClient().save(body),
    onSuccess: (saved) => {
      queryClient.setQueryData(CONTRACTOR_PORTAL_SETTINGS_QUERY_KEY, saved)
    },
  })
}
