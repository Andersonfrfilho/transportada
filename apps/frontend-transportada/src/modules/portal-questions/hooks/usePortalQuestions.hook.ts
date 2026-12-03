/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { getPortalQuestionsClient } from '../shared/portalQuestionsClient.provider'
import type { PortalQuestionsListQuery } from '../shared/portalQuestionsClient.service'
import type {
  PortalQuestionBulkItem,
  PortalQuestionGroup,
  PortalQuestionPage,
  PortalQuestionRow,
  PortalQuestionView,
} from '../shared/portalQuestions.types'
import {
  answerManyPortalQuestions,
  chunkPortalQuestionIds,
} from '../shared/portalQuestionsPanel.service'

export const PORTAL_QUESTIONS_QUERY_KEY = ['portal-questions'] as const

/** `enabled` é `portal-questions.answer`: sem a permissão a API recusaria a leitura. */
export function usePortalQuestionsQuery(
  input: Readonly<{
    enabled: boolean
    query: PortalQuestionsListQuery
    view: PortalQuestionView
  }>,
) {
  return useQuery<PortalQuestionPage<PortalQuestionGroup | PortalQuestionRow>>({
    enabled: input.enabled,
    queryFn: () =>
      input.view === 'groups'
        ? getPortalQuestionsClient().listGroups(input.query)
        : getPortalQuestionsClient().listQuestions(input.query),
    queryKey: [...PORTAL_QUESTIONS_QUERY_KEY, input.view, input.query],
    retry: false,
  })
}

export function usePortalQuestionsActions() {
  const queryClient = useQueryClient()
  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: PORTAL_QUESTIONS_QUERY_KEY })
  }
  const answer = useMutation<
    readonly PortalQuestionBulkItem[],
    Error,
    Readonly<{ answer: string; ids: readonly string[] }>
  >({
    mutationFn: ({ answer: text, ids }) =>
      answerManyPortalQuestions({
        answer: text,
        answerOne: (params) => getPortalQuestionsClient().answer(params),
        ids,
      }),
    onSuccess: refresh,
  })
  const automate = useMutation({
    mutationFn: async (input: Readonly<{ ids: readonly string[]; note: string }>) =>
      (
        await Promise.all(
          chunkPortalQuestionIds(input.ids).map((ids) =>
            getPortalQuestionsClient().automate({ ids, note: input.note }),
          ),
        )
      ).flat(),
    onSuccess: refresh,
  })
  const dismiss = useMutation({
    mutationFn: async (ids: readonly string[]) =>
      (
        await Promise.all(
          chunkPortalQuestionIds(ids).map((chunk) => getPortalQuestionsClient().dismiss(chunk)),
        )
      ).flat(),
    onSuccess: refresh,
  })

  return { answer, automate, dismiss }
}
