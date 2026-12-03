/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { getContractorPortalAccessClient } from '../shared/contractorPortalAccessClient.service'
import type { PortalAccessInvite } from '../shared/contractorPortalAccess.types'

const PORTAL_ACCESS_QUERY_KEY = 'contractor-portal-access'
/** A lista da aba Contratantes carrega `portalConversationEnabled` e `showPickupsInPortal`: as chaves mudam lá também. */
const CONTRACTOR_DIRECTORY_QUERY_KEY = 'contractor-directory'

/** Spec 348 T9 (D25): a lista de contas do portal da contratante e as quatro ações sobre ela. */
export function useContractorPortalAccess(contractorId: string) {
  const queryClient = useQueryClient()
  const client = getContractorPortalAccessClient()
  const accountsKey = [PORTAL_ACCESS_QUERY_KEY, contractorId] as const

  const accountsQuery = useQuery({
    queryFn: () => client.list(contractorId),
    queryKey: accountsKey,
  })

  function invalidateAccounts(): void {
    void queryClient.invalidateQueries({ queryKey: accountsKey })
  }

  const inviteMutation = useMutation({
    mutationFn: (body: PortalAccessInvite) => client.invite({ body, contractorId }),
    onSuccess: invalidateAccounts,
  })

  const resendMutation = useMutation({
    mutationFn: (userId: string) => client.resendInvitation(userId),
    onSuccess: invalidateAccounts,
  })

  const removeMutation = useMutation({
    mutationFn: (membershipId: string) => client.remove({ contractorId, membershipId }),
    onSuccess: invalidateAccounts,
  })

  const accountConversationMutation = useMutation({
    mutationFn: (input: Readonly<{ enabled: boolean; membershipId: string }>) =>
      client.setAccountConversation({ contractorId, ...input }),
    onSuccess: invalidateAccounts,
  })

  const contractorConversationMutation = useMutation({
    mutationFn: (enabled: boolean) => client.setContractorConversation({ contractorId, enabled }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [CONTRACTOR_DIRECTORY_QUERY_KEY] })
    },
  })

  const contractorPickupsMutation = useMutation({
    mutationFn: (enabled: boolean) => client.setContractorPickups({ contractorId, enabled }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [CONTRACTOR_DIRECTORY_QUERY_KEY] })
    },
  })

  return {
    accountConversationMutation,
    accountsQuery,
    contractorConversationMutation,
    contractorPickupsMutation,
    inviteMutation,
    removeMutation,
    resendMutation,
  }
}
