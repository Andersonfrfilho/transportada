/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { getBillingClient } from '@/modules/billing/hooks/useBillingWorkspace.hook'
import {
  collectBillableCtesForBatches,
  groupEligibleCtesByCustomer,
  type BillingBatchCteGroup,
} from '@/modules/billing/shared/billingBatchSelection.service'
import type { BillingPreviewGroup } from '@/modules/billing/shared/billingClient.service'
import {
  createBillingDocumentWindowDownload,
  resolveBillingDocumentActionState,
} from '@/modules/billing/shared/billingDocumentDownload.service'
import {
  invalidateMutationEffect,
  MUTATION_EFFECT,
} from '@/modules/shared/mutationInvalidation.service'
import {
  BILLING_DUE_DATE_ERROR,
  BILLING_UNKNOWN_ERROR_CODE,
  resolveBillingProgress,
  resolveDisplayedBillingGroups,
  submitBillingGroups,
  validateBillingDueDate,
  type BillingDueDateError,
  type BillingGroupOutcome,
} from '@/modules/billing/shared/billingFromSelection.service'

import type { BillableCte } from '../shared/cteBatchBilling.service'

const CTE_BILLING_PREVIEW_QUERY_KEY = 'cte-billing-preview'
const CTE_BILLING_BATCH_QUERY_KEY = 'cte-billing-batch'

export type CteBillingGroup = BillingBatchCteGroup | BillingPreviewGroup

export type CteBillingDialogController = ReturnType<typeof useCteBillingDialog>

type UseCteBillingDialogInput = Readonly<{
  batchIds: null | readonly string[]
  onClose: () => void
  request: null | readonly BillableCte[]
}>

function readErrorCode(error: unknown): null | string {
  return error instanceof Error && error.message !== '' ? error.message : null
}

const documentDownload = createBillingDocumentWindowDownload()

export function useCteBillingDialog(input: UseCteBillingDialogInput) {
  const queryClient = useQueryClient()
  const [dueDate, setDueDate] = useState('')
  const [dueDateError, setDueDateError] = useState<BillingDueDateError | null>(null)
  const [outcomes, setOutcomes] = useState<readonly BillingGroupOutcome[]>([])
  const [completed, setCompleted] = useState(0)
  const [documentErrorCode, setDocumentErrorCode] = useState<null | string>(null)
  const [pendingInvoiceId, setPendingInvoiceId] = useState<null | string>(null)
  // Foto dos grupos no instante do envio. Depois da emissão os CT-es deixam de ser elegíveis e a
  // revalidação devolve lista vazia: sem a foto, o total virava 0 ("274 de 0", 0%) e o aviso de
  // "nenhum CT-e pode ser faturado" aparecia ao lado da fatura recém-emitida.
  const [submittedGroups, setSubmittedGroups] = useState<null | readonly CteBillingGroup[]>(null)

  const cteIds = (input.request ?? []).map((billable) => billable.fiscalDocumentId)
  const batchIds = input.batchIds ?? []
  const client = getBillingClient()

  const previewQuery = useQuery({
    enabled: cteIds.length > 0,
    queryFn: () => client.previewInvoice({ cteIds }),
    queryKey: [CTE_BILLING_PREVIEW_QUERY_KEY, ...cteIds],
  })

  // O lote inteiro é resolvido pela listagem de elegíveis, que pagina por cursor, e agrupado por
  // tomador aqui mesmo — um grupo por tomador, que é uma fatura por tomador.
  const batchQuery = useQuery({
    enabled: batchIds.length > 0,
    queryFn: async () => {
      const collection = await collectBillableCtesForBatches({
        batchIds,
        listPage: (query) => client.listBillableCtesForBatches(query),
      })
      return {
        groups: groupEligibleCtesByCustomer(collection.items),
        truncated: collection.truncated,
      }
    },
    queryKey: [CTE_BILLING_BATCH_QUERY_KEY, ...batchIds],
  })

  const liveGroups: readonly CteBillingGroup[] =
    input.batchIds === null ? (previewQuery.data?.groups ?? []) : (batchQuery.data?.groups ?? [])
  const groups: readonly CteBillingGroup[] = resolveDisplayedBillingGroups({
    live: liveGroups,
    submitted: submittedGroups,
  })
  const blocked =
    input.batchIds === null && submittedGroups === null ? (previewQuery.data?.blocked ?? []) : []

  const submitMutation = useMutation({
    mutationFn: () =>
      submitBillingGroups({
        client,
        dueDate: dueDate.trim(),
        groups: liveGroups,
        onProgress: (event) => {
          setCompleted(event.completed)
          setOutcomes((current) => [...current, event.outcome])
        },
      }),
    /**
     * A revalidação não segura o botão. `isPending` só cai quando a promise daqui resolve, e
     * `billingInvoiceItem` invalida seis raízes — entre elas as listas de CT-e do lote. Esperar as
     * seis refazerem o fetch deixava "Gerando..." travado depois do 100%, com as faturas já
     * emitidas: o operador lia trabalho pendente onde havia só cache esfriando, e clicava de novo.
     */
    onSuccess: (results) => {
      setOutcomes(results)
      void invalidateMutationEffect({ effect: MUTATION_EFFECT.billingInvoiceItem, queryClient })
    },
  })

  /** O PDF é gerado sob demanda: um por vez, para a fila de faturas recém-emitidas não virar rajada. */
  const documentMutation = useMutation({
    mutationFn: (invoiceId: string) => client.generateDocument({ invoiceId }),
    onError: (error: unknown) =>
      setDocumentErrorCode(readErrorCode(error) ?? BILLING_UNKNOWN_ERROR_CODE),
    onSettled: () => setPendingInvoiceId(null),
    onSuccess: (document) => documentDownload.openDocument(document),
  })

  function close(): void {
    setDueDate('')
    setDueDateError(null)
    setOutcomes([])
    setCompleted(0)
    setSubmittedGroups(null)
    setDocumentErrorCode(null)
    setPendingInvoiceId(null)
    input.onClose()
  }

  function downloadInvoice(invoiceId: string): void {
    if (pendingInvoiceId !== null) return
    setDocumentErrorCode(null)
    setPendingInvoiceId(invoiceId)
    documentMutation.mutate(invoiceId)
  }

  function confirm(): void {
    const error = validateBillingDueDate(dueDate)
    setDueDateError(error)
    if (error !== null || submittedGroups !== null || liveGroups.length === 0) return
    setOutcomes([])
    setCompleted(0)
    setSubmittedGroups(liveGroups)
    submitMutation.mutate()
  }

  return {
    blocked,
    close,
    confirm,
    documentErrorCode,
    downloadInvoice,
    dueDate,
    dueDateError,
    groups,
    isLoading: previewQuery.isLoading || batchQuery.isLoading,
    isOpen: input.request !== null || input.batchIds !== null,
    isSubmitting: submitMutation.isPending,
    loadErrorCode: readErrorCode(previewQuery.error ?? batchQuery.error),
    outcomes,
    progress: resolveBillingProgress({
      completed,
      outcomes,
      total: groups.length,
      totalCteCount: groups.reduce((sum, group) => sum + group.cteCount, 0),
    }),
    // Quem chegou até aqui acabou de emitir a fatura: a permissão de gerar o documento é a mesma.
    resolveInvoiceDocumentState: (invoiceId: string) =>
      resolveBillingDocumentActionState({ canGenerate: true, invoiceId, pendingInvoiceId }),
    setDueDate: (value: string) => {
      setDueDate(value)
      setDueDateError(null)
    },
    truncated: batchQuery.data?.truncated ?? false,
  }
}

export { BILLING_DUE_DATE_ERROR }
