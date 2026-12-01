/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useQuery } from '@tanstack/react-query'

import { getNfeXmlRuntime } from '../shared/nfeXmlInstance.service'

export const nfeXmlStateQueryKey = (documentId: string) => ['nfe-xml-delivery', documentId] as const

/**
 * Spec 349 T5 (RF5/RF7): lê quem recebe por padrão e o que já saiu da nota. Falha de rede ou recusa não derruba a nota:
 * sem leitura a linha não mostra o estado, mas o motorista ainda pode digitar um e-mail e enfileirar o envio.
 */
export function useNfeXmlState(input: {
  readonly documentId: string
  readonly isEnabled: boolean
}) {
  return useQuery({
    enabled: input.isEnabled,
    queryFn: () => getNfeXmlRuntime().api.read(input.documentId),
    queryKey: nfeXmlStateQueryKey(input.documentId),
    retry: false,
    staleTime: 60_000,
  })
}
