/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { getProofExportClient } from '../shared/proofExportClient.provider'
import type { ProofExportListQuery } from '../shared/proofExportClient.service'
import { hasProofExportInProgress } from '../shared/proofExportPanel.service'
import type { ProofExportPage } from '../shared/proofExport.validation'

export const PROOF_EXPORTS_QUERY_KEY = ['company-settings', 'proof-exports'] as const
const REFRESH_WHILE_IN_PROGRESS_MS = 5_000

/** `enabled` é `settings.manage`: sem a permissão a API recusaria a leitura. */
export function useProofExportsQuery(
  input: Readonly<{ enabled: boolean; query: ProofExportListQuery }>,
) {
  return useQuery<ProofExportPage>({
    enabled: input.enabled,
    queryFn: () => getProofExportClient().list(input.query),
    queryKey: [...PROOF_EXPORTS_QUERY_KEY, input.query],
    refetchInterval: (query) =>
      hasProofExportInProgress(query.state.data?.rows ?? []) ? REFRESH_WHILE_IN_PROGRESS_MS : false,
    retry: false,
  })
}

export function useRetryProofExportsMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (ids: readonly string[]) => getProofExportClient().retry(ids),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PROOF_EXPORTS_QUERY_KEY })
    },
  })
}
