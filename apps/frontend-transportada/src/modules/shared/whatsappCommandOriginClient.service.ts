/* Copyright (c) 2026 Ada Technology. MIT License. */
import { hasExactKeys } from './objectKeys.service'

export const WHATSAPP_COMMAND_ORIGINS_PATH = '/whatsapp-command-origins'

export type WhatsappCommandOriginKind = 'billing_invoice' | 'cte_batch'

/** Spec 355 T5.2: de onde veio o documento. O telefone é dado pessoal: só vai para a tela, nunca para log. */
export type WhatsappCommandOrigin = Readonly<{
  channel: 'evolution_group'
  groupName: string
  requestedAt: string
  requesterPhone: string
}>

const ORIGIN_KEYS = ['channel', 'groupName', 'requestedAt', 'requesterPhone'] as const

export const WHATSAPP_COMMAND_ORIGIN_ERROR = {
  REQUEST_FAILED: 'WHATSAPP_COMMAND_ORIGIN_REQUEST_FAILED',
  RESPONSE_INVALID: 'WHATSAPP_COMMAND_ORIGIN_RESPONSE_INVALID',
} as const

export class WhatsappCommandOriginRequestError extends Error {
  public readonly code: string

  public constructor(code: string) {
    super(code)
    this.name = 'WhatsappCommandOriginRequestError'
    this.code = code
  }
}

type ClientDependencies = Readonly<{
  apiUrl: string
  fetch: (request: Request, init?: RequestInit) => Promise<Response>
  getAccessToken: () => Promise<string>
}>

export type WhatsappCommandOriginClient = Readonly<{
  /** `null` é "sem origem" (404): documento do painel, da Meta ou de outra empresa. Não é erro. */
  get: (
    input: Readonly<{ id: string; kind: WhatsappCommandOriginKind }>,
  ) => Promise<WhatsappCommandOrigin | null>
}>

export function isWhatsappCommandOrigin(value: unknown): value is WhatsappCommandOrigin {
  return (
    hasExactKeys(value, ORIGIN_KEYS) &&
    value.channel === 'evolution_group' &&
    typeof value.groupName === 'string' &&
    typeof value.requestedAt === 'string' &&
    typeof value.requesterPhone === 'string'
  )
}

export function createWhatsappCommandOriginClient(
  dependencies: ClientDependencies,
): WhatsappCommandOriginClient {
  return {
    async get({ id, kind }) {
      const query = new URLSearchParams({ id, kind })
      let response: Response
      try {
        response = await dependencies.fetch(
          new Request(
            `${dependencies.apiUrl}${WHATSAPP_COMMAND_ORIGINS_PATH}?${query.toString()}`,
            {
              cache: 'no-store',
              headers: { authorization: `Bearer ${await dependencies.getAccessToken()}` },
              method: 'GET',
            },
          ),
        )
      } catch {
        throw new WhatsappCommandOriginRequestError(WHATSAPP_COMMAND_ORIGIN_ERROR.REQUEST_FAILED)
      }
      if (response.status === 404) return null
      if (!response.ok) {
        throw new WhatsappCommandOriginRequestError(WHATSAPP_COMMAND_ORIGIN_ERROR.REQUEST_FAILED)
      }
      const payload: unknown = await response.json().catch(() => null)
      const data =
        typeof payload === 'object' && payload !== null
          ? (payload as { data?: unknown }).data
          : undefined
      if (!isWhatsappCommandOrigin(data)) {
        throw new WhatsappCommandOriginRequestError(WHATSAPP_COMMAND_ORIGIN_ERROR.RESPONSE_INVALID)
      }
      return data
    },
  }
}
