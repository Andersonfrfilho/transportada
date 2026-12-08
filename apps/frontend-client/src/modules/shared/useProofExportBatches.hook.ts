/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useCallback, useEffect, useRef, useState } from 'react'

import { useQueryClient } from '@tanstack/react-query'

import { PROOF_EXPORTS_KEY } from '@/modules/deliveries/queries/portal.query'
import {
  classifyProofExportBatchFailure,
  proofExportErrorMessage,
} from '@/modules/deliveries/shared/proofExport.service'
import type { DeliveryPeriodQuery, ProofExportBatch, ProofExportFilter } from './portal.types'
import type { PortalClient } from './portalClient.service'

export type ProofExportBatchRun = Readonly<{
  /** Título de cada lote para a lista da página (período · Lote N de M · comprovantes a a b). */
  batchTitles: Readonly<Record<number, string>>
  /** Número de cada lote do pedido, na ordem em que serão pedidos (inclui os que ainda não foram pedidos). */
  batchIndexes: readonly number[]
  error: string | null
  /** Ids dos pedidos já aceitos pelo servidor, na ordem dos lotes. */
  requestedIds: readonly string[]
  /** Quais lotes já foram aceitos pelo servidor e com que id de pedido. */
  requestedBatches: readonly Readonly<{ batchIndex: number; id: string }>[]
  status: 'done' | 'idle' | 'running' | 'stopped'
  total: number
  /** Por que espera para pedir o próximo lote: vaga cheia (3 PDFs por vez) ou excesso de pedidos por minuto. */
  waiting: 'rate' | 'slots' | null
}>

const IDLE: ProofExportBatchRun = {
  batchTitles: {},
  batchIndexes: [],
  error: null,
  requestedBatches: [],
  requestedIds: [],
  status: 'idle',
  total: 0,
  waiting: null,
}

type StartInput = Readonly<{
  batchTitles?: Readonly<Record<number, string>>
  batches: readonly ProofExportBatch[]
  filter: ProofExportFilter | undefined
  period: DeliveryPeriodQuery
}>

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

/**
 * Pede os lotes um a um. O servidor aceita 3 PDFs em geração por pessoa e um número de pedidos por minuto: quando
 * recusa por isso o lote espera e é pedido de novo, em vez de falhar; qualquer outro erro para a fila e diz o motivo.
 * Fechar a janela não cancela — só `stop` ou sair da tela.
 */
export function useProofExportBatches(client: PortalClient) {
  const queryClient = useQueryClient()
  const [run, setRun] = useState<ProofExportBatchRun>(IDLE)
  const generation = useRef(0)

  useEffect(
    () => () => {
      generation.current += 1
    },
    [],
  )

  const start = useCallback(
    async (input: StartInput): Promise<void> => {
      generation.current += 1
      const mine = generation.current
      const isCurrent = () => generation.current === mine
      const requestedIds: string[] = []
      const requestedBatches: { batchIndex: number; id: string }[] = []
      setRun({
        ...IDLE,
        batchIndexes: input.batches.map((batch) => batch.index),
        batchTitles: input.batchTitles ?? {},
        status: 'running',
        total: input.batches.length,
      })

      for (const batch of input.batches) {
        let isAccepted = false
        while (!isAccepted && isCurrent()) {
          try {
            const created = await client.requestProofExport(input.period, input.filter, batch)
            requestedIds.push(created.id)
            requestedBatches.push({ batchIndex: batch.index, id: created.id })
            isAccepted = true
            if (isCurrent()) {
              setRun((current) => ({
                ...current,
                requestedBatches: [...requestedBatches],
                requestedIds: [...requestedIds],
                waiting: null,
              }))
            }
            void queryClient.invalidateQueries({ queryKey: PROOF_EXPORTS_KEY })
          } catch (error) {
            const failure = classifyProofExportBatchFailure(error)
            if (failure.kind === 'stop') {
              if (isCurrent()) {
                setRun((current) => ({
                  ...current,
                  error: proofExportErrorMessage(error),
                  status: 'stopped',
                  waiting: null,
                }))
              }
              return
            }
            if (isCurrent()) {
              setRun((current) => ({ ...current, waiting: failure.reason }))
            }
            await sleep(failure.waitMs)
          }
        }
        if (!isCurrent()) return
      }
      setRun((current) => ({ ...current, status: 'done', waiting: null }))
    },
    [client, queryClient],
  )

  /** Para de pedir lotes novos; o que já foi pedido segue em "Meus PDFs". */
  const stop = useCallback(() => {
    generation.current += 1
    setRun((current) =>
      current.status === 'running' ? { ...current, status: 'stopped', waiting: null } : current,
    )
  }, [])

  const reset = useCallback(() => {
    generation.current += 1
    setRun(IDLE)
  }, [])

  return { reset, run, start, stop }
}
