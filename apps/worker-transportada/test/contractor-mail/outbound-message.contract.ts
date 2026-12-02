/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import {
  type ContractorMailOutboundAttachmentRecord,
  sendContractorMailOutboundMessage,
  type SendContractorMailOutboundMessageDependencies,
} from '../../src/contractor-mail/application/send-contractor-mail-outbound-message.use-case.js'
import {
  ResendInvalidRecipientsError,
  ResendProviderUnauthorizedError,
  ResendProviderUnreachableError,
} from '../../src/contractor-mail/domain/resend-provider.error.js'
import { CONTRACTOR_MAIL_MAX_RECIPIENTS } from '../../src/contractor-mail/domain/contractor-mail.constant.js'
import { CONTRACTOR_MAIL_OUTBOUND_EVENT_TYPE } from '../../src/messaging/contractor-mail-outbound-envelope.schema.js'
import type { ContractorMailOutboundEnvelopeV1 } from '../../src/messaging/contractor-mail-outbound-envelope.schema.js'
import type {
  ContractorReplyForwardRecord,
  ContractorMailOutboundMessageRecord,
  ContractorMailOutboundSettingsRecord,
} from '../../src/contractor-mail/infrastructure/drizzle-contractor-mail-outbound-worker.repository.js'

const COMPANY_ID = crypto.randomUUID()
const MESSAGE_ID = crypto.randomUUID()
const THREAD_ID = crypto.randomUUID()
const SETTINGS_ID = crypto.randomUUID()
const REPLY_TOKEN_SECRET = 'a'.repeat(64)

const MESSAGE: ContractorMailOutboundMessageRecord = {
  bodyHtml: null,
  ccAddresses: [],
  direction: 'outbound',
  fromDisplayName: null,
  hasInlineLogo: false,
  bodyText: 'Este é um e-mail de teste.',
  fromAddress: 'ocorrencias@fernandes-transportadora.com.br',
  subject: 'Teste de configuração de e-mail com contratantes',
  threadId: THREAD_ID,
  toAddresses: ['admin@fernandes-transportadora.com.br'],
  transport: 'resend',
}

const SETTINGS: ContractorMailOutboundSettingsRecord = {
  id: SETTINGS_ID,
  replyDomain: 'resposta.fernandes-transportadora.com.br',
  secretEnvelope: { algorithm: 'A256GCM', ciphertext: 'x', keyId: 'k', nonce: 'n', version: 1 },
  senderAddress: 'ocorrencias@fernandes-transportadora.com.br',
  senderName: 'Fernandes Transportadora',
}

function buildEnvelope(): ContractorMailOutboundEnvelopeV1 {
  return {
    companyId: COMPANY_ID,
    correlationId: 'contractor-mail-outbound-message-0001',
    eventId: crypto.randomUUID(),
    occurredAt: new Date(0).toISOString(),
    payload: { messageId: MESSAGE_ID },
    type: CONTRACTOR_MAIL_OUTBOUND_EVENT_TYPE.MESSAGE_SEND_REQUESTED,
    version: 1,
  }
}

function buildDependencies(input: {
  /** Spec 183 T702e: os anexos da mensagem da conversa e os bytes de cada chave no bucket. */
  readonly attachments?: readonly ContractorMailOutboundAttachmentRecord[]
  /** Spec 248 T4.7: a mensagem é o boleto levado a um terceiro (a entrega aponta para ela). */
  readonly forward?: ContractorReplyForwardRecord | undefined
  readonly objects?: ReadonlyMap<string, Uint8Array>
  readonly message?: ContractorMailOutboundMessageRecord
  readonly referenceIds?: readonly string[]
  readonly sendEmail: SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
  readonly settings?: ContractorMailOutboundSettingsRecord
}): {
  readonly dependencies: SendContractorMailOutboundMessageDependencies
  readonly failedCalls: {
    readonly companyId: string
    readonly messageId: string
    readonly reason?: string
  }[]
  readonly sendCalls: Parameters<
    SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
  >[0][]
  readonly sentCalls: {
    readonly companyId: string
    readonly messageId: string
    readonly providerEmailId: string
  }[]
} {
  const sentCalls: { companyId: string; messageId: string; providerEmailId: string }[] = []
  const failedCalls: { companyId: string; messageId: string; reason?: string }[] = []
  const sendCalls: Parameters<
    SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
  >[0][] = []
  const message = input.message ?? MESSAGE
  const settings = input.settings ?? SETTINGS

  const dependencies: SendContractorMailOutboundMessageDependencies = {
    attachments: {
      list: async (query) =>
        query.companyId === COMPANY_ID && query.messageId === MESSAGE_ID
          ? (input.attachments ?? [])
          : [],
      read: async ({ key }) => input.objects?.get(key),
    },
    mailGateway: {
      downloadRawEmail: async () => Buffer.alloc(0),
      fetchReceivedEmail: async () => {
        throw new Error('not used by this contract')
      },
      sendEmail: async (request) => {
        sendCalls.push(request)
        return input.sendEmail(request)
      },
    },
    repository: {
      async findContractorReplyForward() {
        return input.forward
      },
      async listThreadReferenceIds() {
        return input.referenceIds ?? []
      },
      async findMessageById({ companyId, messageId }) {
        return companyId === COMPANY_ID && messageId === MESSAGE_ID ? message : undefined
      },
      async findSettingsByCompanyId({ companyId }) {
        return companyId === COMPANY_ID ? settings : undefined
      },
      async markMessageFailed(callInput) {
        failedCalls.push(callInput)
      },
      async markMessageSent(callInput) {
        sentCalls.push(callInput)
      },
    },
    secretService: {
      async decrypt() {
        return {
          apiKey: 're_test_key',
          replyTokenSecret: REPLY_TOKEN_SECRET,
          webhookSigningSecret: 'whsec_test',
        }
      },
    },
  }

  return { dependencies, failedCalls, sendCalls, sentCalls }
}

describe('send contractor mail outbound message (spec 143, T009 — correção pós-entrega)', () => {
  test('sends the mail with the sender from settings, the derived reply-to and the Idempotency-Key equal to the messageId', async () => {
    const requests: Parameters<
      SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
    >[0][] = []
    const { dependencies, sentCalls } = buildDependencies({
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id-1' }
      },
    })

    const result = await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(result).toEqual({ outcome: 'sent', threadId: THREAD_ID })
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({
      apiKey: 're_test_key',
      from: 'Fernandes Transportadora <ocorrencias@fernandes-transportadora.com.br>',
      headers: {},
      idempotencyKey: MESSAGE_ID,
      subject: 'Teste de configuração de e-mail com contratantes',
      text: 'Este é um e-mail de teste.',
      to: ['admin@fernandes-transportadora.com.br'],
    })
    expect(requests[0]?.replyTo?.endsWith(`@${SETTINGS.replyDomain}`)).toBe(true)
    expect(sentCalls).toEqual([
      { companyId: COMPANY_ID, messageId: MESSAGE_ID, providerEmailId: 'resend-email-id-1' },
    ])
  })

  /** RF7: a mesma conversa produz sempre o mesmo Reply-To — nunca lido do banco nem da fila. */
  test('derives the exact same reply-to for two sends of the same conversation', async () => {
    const requests: Parameters<
      SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
    >[0][] = []
    const { dependencies } = buildDependencies({
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id' }
      },
    })

    await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)
    await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(requests).toHaveLength(2)
    expect(requests[0]?.replyTo).toBe(requests[1]?.replyTo)
  })

  test('derives a different reply-to for a different conversation (thread) of the same company', async () => {
    const requests: Parameters<
      SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
    >[0][] = []
    const otherThreadId = crypto.randomUUID()
    const { dependencies } = buildDependencies({
      message: { ...MESSAGE, threadId: otherThreadId },
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id' }
      },
    })

    await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    const { dependencies: firstDependencies } = buildDependencies({
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id' }
      },
    })
    await sendContractorMailOutboundMessage(buildEnvelope(), firstDependencies)

    expect(requests[0]?.replyTo).not.toBe(requests[1]?.replyTo)
  })

  test('uses the subject from the message row', async () => {
    const requests: Parameters<
      SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
    >[0][] = []
    const { dependencies } = buildDependencies({
      message: {
        ...MESSAGE,
        subject: 'Assunto gravado na mensagem',
        toAddresses: ['destinatario@example.com'],
      },
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id' }
      },
    })

    await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(requests[0]).toMatchObject({
      subject: 'Assunto gravado na mensagem',
      to: ['destinatario@example.com'],
    })
  })

  /** Spec 150 T302: um e-mail só, para todos os contatos, com o HTML e o texto gravados pela API. */
  test('sends one mail to every recorded recipient, in order, with the recorded html and text', async () => {
    const requests: Parameters<
      SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
    >[0][] = []
    const { dependencies } = buildDependencies({
      message: {
        ...MESSAGE,
        bodyHtml: '<p>Endereço a corrigir</p>',
        bodyText: 'Endereço a corrigir',
        toAddresses: ['primeiro@example.com', 'segundo@example.com', 'terceiro@example.com'],
      },
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id' }
      },
    })

    await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(requests).toHaveLength(1)
    expect(requests[0]?.to).toEqual([
      'primeiro@example.com',
      'segundo@example.com',
      'terceiro@example.com',
    ])
    expect(requests[0]?.html).toBe('<p>Endereço a corrigir</p>')
    expect(requests[0]?.text).toBe('Endereço a corrigir')
  })

  test('a message without html sends text only, without the html key', async () => {
    const requests: Parameters<
      SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
    >[0][] = []
    const { dependencies } = buildDependencies({
      message: { ...MESSAGE, bodyHtml: null },
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id' }
      },
    })

    await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(requests).toHaveLength(1)
    expect(requests[0] !== undefined && 'html' in requests[0]).toBe(false)
  })

  test('a recipient repeated with different case is sent only once, lowercased, in first-seen order', async () => {
    const requests: Parameters<
      SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
    >[0][] = []
    const { dependencies } = buildDependencies({
      message: {
        ...MESSAGE,
        toAddresses: ['Contato@Example.com', 'outro@example.com', 'contato@example.com'],
      },
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id' }
      },
    })

    await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(requests[0]?.to).toEqual(['contato@example.com', 'outro@example.com'])
  })

  /** RF7: resposta (e aqui, qualquer envio numa conversa com histórico) carrega In-Reply-To/References. */
  test('adds In-Reply-To and References when the thread has a previous inbound message', async () => {
    const requests: Parameters<
      SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
    >[0][] = []
    const { dependencies } = buildDependencies({
      referenceIds: ['<abc123@mail.example.com>'],
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id-2' }
      },
    })

    await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(requests[0]?.headers).toEqual({
      'In-Reply-To': '<abc123@mail.example.com>',
      References: '<abc123@mail.example.com>',
    })
  })

  /** Spec 274 D7: a linha leva entrada e saída; `References` em ordem, `In-Reply-To` o mais novo. */
  test('chains inbound and outbound ids into References and uses the latest as In-Reply-To', async () => {
    const requests: Parameters<
      SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
    >[0][] = []
    const { dependencies } = buildDependencies({
      referenceIds: ['<in1@x>', 'out1@resend.dev', '<in2@x>'],
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id-chain' }
      },
    })

    await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(requests[0]?.headers).toEqual({
      'In-Reply-To': '<in2@x>',
      References: '<in1@x> <out1@resend.dev> <in2@x>',
    })
  })

  /** Erro permanente: a chave foi recusada, retentar não conserta nada — vira failed, sem relançar. */
  test('a permanent provider error marks the message failed and does not throw', async () => {
    const { dependencies, failedCalls, sentCalls } = buildDependencies({
      sendEmail: async () => {
        throw new ResendProviderUnauthorizedError()
      },
    })

    const result = await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(result).toEqual({
      outcome: 'failed',
      reason: 'provider_unauthorized',
      threadId: THREAD_ID,
    })
    expect(failedCalls).toEqual([
      { companyId: COMPANY_ID, messageId: MESSAGE_ID, reason: 'provider_unauthorized' },
    ])
    expect(sentCalls).toEqual([])
  })

  /** Spec 150 T302: destinatário que o gateway recusa não se conserta retentando — vira failed. */
  test('a recipient list refused by the gateway marks the message failed and does not throw', async () => {
    const { dependencies, failedCalls, sentCalls } = buildDependencies({
      sendEmail: async () => {
        throw new ResendInvalidRecipientsError()
      },
    })

    const result = await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(result).toEqual({ outcome: 'failed', reason: 'invalid_recipients', threadId: THREAD_ID })
    expect(failedCalls).toEqual([
      { companyId: COMPANY_ID, messageId: MESSAGE_ID, reason: 'invalid_recipients' },
    ])
    expect(sentCalls).toEqual([])
  })

  /** Erro transitório: relança para o consumidor decidir o retry — a mensagem segue queued. */
  test('a transient provider error propagates instead of marking the message failed', async () => {
    const { dependencies, failedCalls, sentCalls } = buildDependencies({
      sendEmail: async () => {
        throw new ResendProviderUnreachableError(new Error('ECONNRESET'))
      },
    })

    await expect(
      sendContractorMailOutboundMessage(buildEnvelope(), dependencies),
    ).rejects.toBeInstanceOf(ResendProviderUnreachableError)
    expect(failedCalls).toEqual([])
    expect(sentCalls).toEqual([])
  })
})

describe('o e-mail da conversa sai com os anexos (spec 183 T702e)', () => {
  const PDF = new TextEncoder().encode('%PDF-1.7 nota de devolução')
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const sha256 = (bytes: Uint8Array) => new Bun.CryptoHasher('sha256').update(bytes).digest('hex')
  const record = (
    key: string,
    bytes: Uint8Array,
    contentType: string,
    fileName: string,
  ): ContractorMailOutboundAttachmentRecord => ({
    available: true,
    bucket: 'bucket-privado',
    contentType,
    fileName,
    key,
    sha256: sha256(bytes),
    sizeBytes: bytes.byteLength,
  })

  test('cada anexo vai em base64, com nome e tipo, na ordem gravada', async () => {
    const requests: Parameters<
      SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
    >[0][] = []
    const { dependencies, sentCalls } = buildDependencies({
      attachments: [
        record('occurrence-conversations/a', PDF, 'application/pdf', 'nota.pdf'),
        record('occurrence-conversations/b', PNG, 'image/png', 'caixa.png'),
      ],
      objects: new Map([
        ['occurrence-conversations/a', PDF],
        ['occurrence-conversations/b', PNG],
      ]),
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id-1' }
      },
    })

    await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(requests[0]?.attachments).toEqual([
      {
        content: Buffer.from(PDF).toString('base64'),
        contentType: 'application/pdf',
        fileName: 'nota.pdf',
      },
      {
        content: Buffer.from(PNG).toString('base64'),
        contentType: 'image/png',
        fileName: 'caixa.png',
      },
    ])
    expect(sentCalls).toHaveLength(1)
  })

  test('sem anexo, o pedido nem leva a chave', async () => {
    const requests: Parameters<
      SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
    >[0][] = []
    const { dependencies } = buildDependencies({
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id-1' }
      },
    })

    await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(requests[0]).not.toHaveProperty('attachments')
  })

  test('objeto sumido ou com bytes trocados: falha permanente, sem enviar', async () => {
    for (const objects of [
      new Map<string, Uint8Array>(),
      new Map([['occurrence-conversations/a', PNG]]),
    ]) {
      let sends = 0
      const { dependencies, failedCalls, sentCalls } = buildDependencies({
        attachments: [record('occurrence-conversations/a', PDF, 'application/pdf', 'nota.pdf')],
        objects,
        sendEmail: async () => {
          sends += 1
          return { id: 'nunca' }
        },
      })

      const result = await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

      expect(result).toEqual({
        outcome: 'failed',
        reason: 'attachment_unavailable',
        threadId: THREAD_ID,
      })
      expect(sends).toBe(0)
      expect(sentCalls).toEqual([])
      expect(failedCalls).toEqual([
        { companyId: COMPANY_ID, messageId: MESSAGE_ID, reason: 'attachment_unavailable' },
      ])
    }
  })

  test('T903 (F1): anexo cujo objeto foi apagado falha o envio, nunca sai sem ele', async () => {
    let sends = 0
    const { dependencies, failedCalls } = buildDependencies({
      attachments: [
        {
          ...record('occurrence-conversations/a', PDF, 'application/pdf', 'nota.pdf'),
          available: false,
        },
      ],
      objects: new Map([['occurrence-conversations/a', PDF]]),
      sendEmail: async () => {
        sends += 1
        return { id: 'nunca' }
      },
    })

    expect(await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)).toMatchObject({
      outcome: 'failed',
      reason: 'attachment_unavailable',
    })
    expect(sends).toBe(0)
    expect(failedCalls).toHaveLength(1)
  })

  test('falha de leitura do bucket é transitória: propaga, sem marcar falha', async () => {
    const { dependencies, failedCalls } = buildDependencies({
      attachments: [record('occurrence-conversations/a', PDF, 'application/pdf', 'nota.pdf')],
      sendEmail: async () => ({ id: 'nunca' }),
    })
    const failing = {
      ...dependencies,
      attachments: {
        ...dependencies.attachments,
        read: async () => {
          throw new Error('storage unreachable')
        },
      },
    }

    await expect(sendContractorMailOutboundMessage(buildEnvelope(), failing)).rejects.toThrow(
      'storage unreachable',
    )
    expect(failedCalls).toEqual([])
  })
})

describe('o boleto levado a um terceiro sai sem thread de conversa (spec 248 T4.7)', () => {
  const REFERENCE = '<contratante@mail.example>'

  async function sendAs(forward: ContractorReplyForwardRecord | undefined) {
    const requests: Parameters<
      SendContractorMailOutboundMessageDependencies['mailGateway']['sendEmail']
    >[0][] = []
    const { dependencies, sentCalls } = buildDependencies({
      forward,
      referenceIds: [REFERENCE],
      sendEmail: async (request) => {
        requests.push(request)
        return { id: 'resend-email-id' }
      },
    })
    await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)
    return { request: requests[0], sentCalls }
  }

  test('sem token de resposta e sem In-Reply-To, com o contato da empresa como Reply-To', async () => {
    const { request, sentCalls } = await sendAs({ replyToAddress: 'contato@fernandes.com.br' })
    expect(request?.replyTo).toBe('contato@fernandes.com.br')
    expect(request?.headers).toEqual({})
    expect(request?.replyTo?.endsWith(`@${SETTINGS.replyDomain}`)).toBe(false)
    expect(sentCalls).toHaveLength(1)
  })

  test('empresa sem e-mail de contato: nenhum Reply-To, nunca o endereço com token', async () => {
    const { request } = await sendAs({ replyToAddress: null })
    expect(request).toBeDefined()
    expect(request && 'replyTo' in request).toBe(false)
    expect(request?.headers).toEqual({})
  })

  test('a mensagem comum da conversa continua com o Reply-To derivado e o In-Reply-To', async () => {
    const { request } = await sendAs(undefined)
    expect(request?.replyTo?.endsWith(`@${SETTINGS.replyDomain}`)).toBe(true)
    expect(request?.headers).toEqual({
      'In-Reply-To': REFERENCE,
      References: REFERENCE,
    })
  })

  /** Spec 267: a cópia sai no `cc`, deduplicada, e nunca repete quem já está no `to`. */
  test('sends the stored copy as cc, deduplicated, and omits cc when there is none', async () => {
    const withCopy = buildDependencies({
      message: {
        ...MESSAGE,
        ccAddresses: ['Ana@Empresa.test', 'ana@empresa.test', 'bruno@empresa.test'],
      },
      sendEmail: async () => ({ id: 'email-cc' }),
    })
    await sendContractorMailOutboundMessage(buildEnvelope(), withCopy.dependencies)
    expect(withCopy.sendCalls[0]?.cc).toEqual(['ana@empresa.test', 'bruno@empresa.test'])

    const without = buildDependencies({ sendEmail: async () => ({ id: 'email-no-cc' }) })
    await sendContractorMailOutboundMessage(buildEnvelope(), without.dependencies)
    expect('cc' in (without.sendCalls[0] ?? {})).toBe(false)
  })

  /** Spec 267: o teto vale para To + Cc, conferido antes de escolher o transporte. */
  test('refuses to + cc above the limit before sending, as a permanent failure', async () => {
    const addresses = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, index) => `${prefix}${index}@exemplo.com.br`)
    const { dependencies, failedCalls, sendCalls, sentCalls } = buildDependencies({
      message: {
        ...MESSAGE,
        ccAddresses: addresses('cc', 1),
        toAddresses: addresses('to', CONTRACTOR_MAIL_MAX_RECIPIENTS),
      },
      sendEmail: async () => ({ id: 'never' }),
    })

    const result = await sendContractorMailOutboundMessage(buildEnvelope(), dependencies)

    expect(result).toEqual({ outcome: 'failed', reason: 'invalid_recipients', threadId: THREAD_ID })
    expect(failedCalls).toEqual([
      { companyId: COMPANY_ID, messageId: MESSAGE_ID, reason: 'invalid_recipients' },
    ])
    expect(sendCalls).toEqual([])
    expect(sentCalls).toEqual([])
  })
})
