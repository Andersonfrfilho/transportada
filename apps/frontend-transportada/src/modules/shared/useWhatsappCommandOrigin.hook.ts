/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useQuery } from '@tanstack/react-query'

import { getWhatsappCommandOriginClient } from './whatsappCommandOriginClient.provider'
import type { WhatsappCommandOriginKind } from './whatsappCommandOriginClient.service'

/** `enabled` é a permissão de leitura do documento: sem ela a API recusaria (403) e a linha nem é pedida. */
export function useWhatsappCommandOriginQuery(
  input: Readonly<{ enabled: boolean; id: string; kind: WhatsappCommandOriginKind }>,
) {
  return useQuery({
    enabled: input.enabled,
    queryFn: () => getWhatsappCommandOriginClient().get({ id: input.id, kind: input.kind }),
    queryKey: ['whatsapp-command-origin', input.kind, input.id],
    retry: false,
  })
}
