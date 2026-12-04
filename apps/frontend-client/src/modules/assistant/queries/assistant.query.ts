/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { PortalClient } from '@/modules/shared/portalClient.service'

import type { AssistantQuestionInput } from '../assistant.types'

export const ASSISTANT_QUESTIONS_KEY = ['client', 'assistant-questions'] as const
const QUESTIONS_REFRESH_MS = 60_000

/** O selo de "nova resposta" precisa chegar sem o cliente abrir o assistente: confere a cada minuto. */
export function useAssistantQuestions(client: PortalClient, input: { readonly enabled: boolean }) {
  return useQuery({
    enabled: input.enabled,
    queryFn: () => client.listAssistantQuestions(),
    queryKey: ASSISTANT_QUESTIONS_KEY,
    refetchInterval: QUESTIONS_REFRESH_MS,
  })
}

export function useAskAssistant(client: PortalClient) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: AssistantQuestionInput) => client.askAssistant(input),
    onSuccess: (reply) => {
      if (reply.outcome === 'unanswered') {
        return queryClient.invalidateQueries({ queryKey: ASSISTANT_QUESTIONS_KEY })
      }
      return undefined
    },
  })
}

export function useMarkAssistantAnswerRead(client: PortalClient) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (questionId: string) => client.markAssistantAnswerRead(questionId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ASSISTANT_QUESTIONS_KEY }),
  })
}
