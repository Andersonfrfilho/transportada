/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { PortalClient } from '@/modules/shared/portalClient.service'

export const PROFILE_KEY = ['client', 'profile'] as const
export const PICTURE_KEY = ['client', 'profile-picture'] as const
export const WHATSAPP_KEY = ['client', 'whatsapp-phone'] as const
const WHATSAPP_PENDING_REFRESH_MS = 5_000

export function useProfile(client: PortalClient) {
  return useQuery({ queryFn: () => client.readProfile(), queryKey: PROFILE_KEY })
}

export function useProfilePicture(client: PortalClient) {
  return useQuery({ queryFn: () => client.readPicture(), queryKey: PICTURE_KEY })
}

export function useReplacePicture(client: PortalClient) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (file: Blob) => client.replacePicture(file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PICTURE_KEY }),
  })
}

export function useRemovePicture(client: PortalClient) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => client.removePicture(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PICTURE_KEY }),
  })
}

/** Enquanto o código está pendente, a tela confere de 5 em 5 s se a mensagem chegou ao número. */
export function useWhatsAppPhone(client: PortalClient) {
  return useQuery({
    queryFn: () => client.readWhatsAppPhone(),
    queryKey: WHATSAPP_KEY,
    refetchInterval: (query) =>
      query.state.data?.status === 'pending' ? WHATSAPP_PENDING_REFRESH_MS : false,
  })
}

export function useRequestWhatsAppVerification(client: PortalClient) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (phone: string) => client.requestWhatsAppVerification({ phone }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: WHATSAPP_KEY }),
  })
}

export function useUnbindWhatsAppPhone(client: PortalClient) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => client.unbindWhatsAppPhone(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: WHATSAPP_KEY }),
  })
}
