/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { classifyDeliveryFailure } from '@/modules/conversation/shared/conversationOutboxFailure.service'
import { DriverConversationRequestError } from '@/modules/conversation/shared/driverConversationsHttp.service'

import type { NfeXmlOutcomeResponse, NfeXmlRecipientRef } from '../shared/nfeXml.types'
import { getNfeXmlRuntime } from '../shared/nfeXmlInstance.service'
import { nfeXmlStateQueryKey } from './useNfeXmlState.hook'

export type NfeXmlSendErrorKey = 'failed' | 'invalid' | 'unavailable'

export type NfeXmlSendStatus =
  | Readonly<{ errorKey: NfeXmlSendErrorKey; kind: 'error' }>
  | Readonly<{ kind: 'idle' }>
  | Readonly<{ kind: 'queued' }>
  | Readonly<{ kind: 'sending' }>
  | Readonly<{ kind: 'sent'; outcome: NfeXmlOutcomeResponse }>

/** A recusa da API vira uma frase; o código exato não importa ao motorista. */
export function resolveSendErrorKey(error: unknown): NfeXmlSendErrorKey {
  if (!(error instanceof DriverConversationRequestError)) return 'failed'
  if (error.status === 409 || error.status === 403 || error.status === 404) return 'unavailable'
  if (error.status === 400 || error.status === 422) return 'invalid'
  return 'failed'
}

/**
 * O envio do motorista (D10): só acontece no toque em "Enviar" da folha. Tenta já; sem sinal (ou com a rede caindo no
 * meio) o pedido vai para a fila com a MESMA `idempotencyKey` — a drenagem repete a chave, então o XML não sai duas vezes.
 */
export function useNfeXmlSend(input: { readonly documentId: string; readonly isOnline: boolean }) {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<NfeXmlSendStatus>({ kind: 'idle' })

  async function send(choice: {
    readonly recipients: readonly NfeXmlRecipientRef[]
    readonly resend: boolean
  }): Promise<void> {
    const { api, outbox } = getNfeXmlRuntime()
    const request = {
      documentId: input.documentId,
      idempotencyKey: crypto.randomUUID(),
      recipients: choice.recipients,
      resend: choice.resend,
    }
    setStatus({ kind: 'sending' })
    if (!input.isOnline) {
      await outbox.enqueue(request)
      setStatus({ kind: 'queued' })
      return
    }
    try {
      const outcome = await api.send(request)
      setStatus({ kind: 'sent', outcome })
      await queryClient.invalidateQueries({ queryKey: nfeXmlStateQueryKey(input.documentId) })
    } catch (error) {
      if (classifyDeliveryFailure(error) === 'retry') {
        await outbox.enqueue(request)
        setStatus({ kind: 'queued' })
        return
      }
      setStatus({ errorKey: resolveSendErrorKey(error), kind: 'error' })
    }
  }

  return { reset: () => setStatus({ kind: 'idle' }), send, status }
}
