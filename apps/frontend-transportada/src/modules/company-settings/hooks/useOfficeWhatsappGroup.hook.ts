/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { getOfficeWhatsappGroupClient } from '../shared/officeWhatsappGroupClient.provider'
import type {
  OfficeWhatsappGroupCreateBody,
  OfficeWhatsappGroupPatch,
} from '../shared/officeWhatsappGroupClient.service'

export const OFFICE_WHATSAPP_GROUPS_QUERY_KEY = [
  'company-settings',
  'office-whatsapp-groups',
] as const
const AVAILABLE_QUERY_KEY = [...OFFICE_WHATSAPP_GROUPS_QUERY_KEY, 'available'] as const
const CANDIDATES_QUERY_KEY = [...OFFICE_WHATSAPP_GROUPS_QUERY_KEY, 'candidates'] as const

/** `enabled` é `settings.manage`: sem a permissão a API recusaria a leitura. */
export function useOfficeWhatsappGroupsQuery(input: Readonly<{ enabled: boolean }>) {
  return useQuery({
    enabled: input.enabled,
    queryFn: () => getOfficeWhatsappGroupClient().list(),
    queryKey: OFFICE_WHATSAPP_GROUPS_QUERY_KEY,
    retry: false,
  })
}

/** A lista de grupos vai ao WhatsApp e pode demorar: não fica em cache entre aberturas da aba. */
export function useAvailableOfficeGroupsQuery(input: Readonly<{ enabled: boolean }>) {
  return useQuery({
    enabled: input.enabled,
    gcTime: 0,
    queryFn: () => getOfficeWhatsappGroupClient().listAvailable(),
    queryKey: AVAILABLE_QUERY_KEY,
    retry: false,
  })
}

export function useOfficeGroupCandidatesQuery(input: Readonly<{ enabled: boolean }>) {
  return useQuery({
    enabled: input.enabled,
    queryFn: () => getOfficeWhatsappGroupClient().listCandidates(),
    queryKey: CANDIDATES_QUERY_KEY,
    retry: false,
  })
}

export function useOfficeWhatsappGroupMutations() {
  const queryClient = useQueryClient()
  function refresh(): void {
    void queryClient.invalidateQueries({ queryKey: OFFICE_WHATSAPP_GROUPS_QUERY_KEY })
  }
  return {
    create: useMutation({
      mutationFn: (body: OfficeWhatsappGroupCreateBody) =>
        getOfficeWhatsappGroupClient().create(body),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => getOfficeWhatsappGroupClient().remove(id),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: (input: Readonly<{ id: string; patch: OfficeWhatsappGroupPatch }>) =>
        getOfficeWhatsappGroupClient().update(input.id, input.patch),
      onSuccess: refresh,
    }),
  }
}
