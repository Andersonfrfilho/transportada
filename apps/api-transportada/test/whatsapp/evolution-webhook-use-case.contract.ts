/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 281 T6 (RF4): o webhook do Evolution — quem passa pela porta (segredo do cabeçalho, por
 * empresa), o que vira mensagem ou status, e como o webhook é apontado para a API.
 */
import { describe, expect, test } from 'bun:test'
import type { SecretEnvelopeProvider, SecretEnvelopeV1 } from '@adatechnology/secret-envelope'

import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import type { EvolutionConversationInbound } from '../../src/occurrence-conversation/application/evolution-conversation-inbound.service.js'
import type { ApiLogger } from '../../src/shared/api.types.js'
import type { WhatsAppXmlInbound } from '../../src/nfe-xml-receipts/application/receive-whatsapp-xml-document.service.js'
import type { EvolutionGroupInbound } from '../../src/whatsapp/application/evolution-group-inbound.service.js'
import type {
  WhatsAppChatHeldMessage,
  WhatsAppChatTakeoverGuard,
} from '../../src/whatsapp-inbox/application/whatsapp-chat-takeover-guard.service.js'
import { createWhatsAppEvolutionSecretService } from '../../src/whatsapp/application/whatsapp-evolution-secret.service.js'
import type {
  WhatsAppEvolutionWebhookGatewayPort,
  WhatsAppEvolutionWebhookRegistration,
  WhatsAppEvolutionWebhookRepositoryPort,
} from '../../src/whatsapp/application/whatsapp-evolution-webhook.port.js'
import { createWhatsAppEvolutionWebhookSecretService } from '../../src/whatsapp/application/whatsapp-evolution-webhook-secret.service.js'
import {
  createWhatsAppEvolutionWebhookUseCase,
  EVOLUTION_WEBHOOK_TOKEN_HEADER,
  webhookUrl,
} from '../../src/whatsapp/application/whatsapp-evolution-webhook.use-case.js'
import {
  WhatsAppEvolutionDisabledError,
  WhatsAppEvolutionNotConfiguredError,
  WhatsAppEvolutionUnreachableError,
  WhatsAppEvolutionWebhookUrlMissingError,
} from '../../src/whatsapp/domain/whatsapp-evolution.error.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000000001'
const USER_ID = '00000000-0000-4000-8000-000000000009'
const SETTINGS_ID = '00000000-0000-4000-8000-000000000040'
const WEBHOOK_ID = '00000000-0000-4000-8000-0000000000aa'
const CONTEXT = { companyId: COMPANY_ID, userId: USER_ID } as unknown as CompanyContext
const API_KEY = 'chave-secreta-da-instancia'
const TOKEN = 'segredo-do-webhook-da-empresa'
const PHONE = '5516999998888'
const TEXT = 'recebi o boleto, obrigado'
const API_PUBLIC_URL = 'https://api.exemplo.com/'
const TEXT_DECODER = new TextDecoder()
const TEXT_ENCODER = new TextEncoder()

/** Cofre de mentira que respeita o AAD. */
function createFakeProvider(): SecretEnvelopeProvider {
  const vault = new Map<string, { aad: string; plaintext: string }>()
  let sequence = 0
  return {
    async decrypt({ additionalAuthenticatedData, envelope }) {
      const stored = vault.get(envelope.ciphertext)
      if (stored === undefined) throw new Error('unknown ciphertext')
      if (stored.aad !== TEXT_DECODER.decode(additionalAuthenticatedData)) {
        throw new Error('aad mismatch')
      }
      return TEXT_ENCODER.encode(stored.plaintext)
    },
    async encrypt({ additionalAuthenticatedData, plaintext }) {
      sequence += 1
      const ciphertext = `cipher-${sequence}`
      vault.set(ciphertext, {
        aad: TEXT_DECODER.decode(additionalAuthenticatedData),
        plaintext: TEXT_DECODER.decode(plaintext),
      })
      return {
        algorithm: 'A256GCM',
        ciphertext,
        keyId: 'key-1',
        nonce: 'nonce-1',
        version: 1,
      } satisfies SecretEnvelopeV1
    },
  }
}

type LogEntry = { level: string; message: string; fields: unknown }

async function setup(
  options: {
    apiPublicUrl?: string | undefined
    /** Spec 319 T3: os JIDs de privado assumidos por um atendente; ausente, o webhook não tem a guarda. */
    takenOver?: readonly string[]
    /** Spec 308: os telefones de motorista ativo; ausente, o webhook não tem a entrada direta. */
    directDrivers?: readonly string[]
    /** Spec 308 D2.4: os telefones com envio de XML liberado (`findImportSender`). */
    directImporters?: readonly string[]
    /** Spec 308: o teto por número já estourou. */
    directLimited?: boolean
    /** Os telefones com `expenses.manage` (`findDirectExpenseLauncher`); ausente, o webhook não tem o desvio. */
    expenseLaunchers?: readonly string[]
    /** O assistente de contas do Evolution: quem está no meio de uma conta e como ele responde ao texto. */
    directAssistant?: {
      readonly active?: readonly string[]
      readonly answer?: 'handled' | 'released'
    }
    /** Spec 308: a citação casa numa conversa do painel. */
    quotesPanel?: boolean
    /** Spec 348 T6: os telefones que o bot da contratante atende; ausente, o webhook não tem o desvio. */
    contractorAnswers?: readonly string[]
    gatewayFails?: boolean
    instanceName?: string
    registeredAt?: Date | null
    status?: 'active' | 'disabled'
    withWebhookSecret?: boolean
    withoutXml?: boolean
  } = {},
) {
  const provider = createFakeProvider()
  const scope = { companyId: COMPANY_ID, settingsId: SETTINGS_ID }
  const apiKeySecrets = createWhatsAppEvolutionSecretService({ envelopeProvider: provider })
  let generated = 0
  const webhookSecrets = createWhatsAppEvolutionWebhookSecretService({
    envelopeProvider: provider,
    randomBytes: (length) => {
      generated += 1
      return new Uint8Array(length).fill(generated)
    },
  })
  const apiKeyEnvelope = await apiKeySecrets.encrypt({ ...scope, apiKey: API_KEY })
  let webhookEnvelope: SecretEnvelopeV1 | null =
    options.withWebhookSecret === false
      ? null
      : await webhookSecrets.encrypt({ ...scope, webhookToken: TOKEN })

  const state = {
    deliveries: [] as unknown[],
    held: [] as { chatJid: string; message: WhatsAppChatHeldMessage }[],
    observed: [] as { chatJid: string; message: WhatsAppChatHeldMessage }[],
    limitCalls: 0,
    assistant: [] as { kind: 'handle' | 'start'; phone: string; text: null | string }[],
    contractorQueries: [] as { phone: string; text: string }[],
    direct: [] as Parameters<NonNullable<EvolutionGroupInbound['receiveDirect']>>[0][],
    importerReplies: [] as string[],
    findCalls: 0,
    gatewayCalls: [] as Parameters<WhatsAppEvolutionWebhookGatewayPort['setWebhook']>[0][],
    groupConnections: [] as unknown[],
    groupMessages: [] as Parameters<EvolutionGroupInbound['receive']>[0][],
    logs: [] as LogEntry[],
    marked: [] as unknown[],
    messages: [] as Parameters<EvolutionConversationInbound['receiveMessage']>[0][],
    registeredAt: options.registeredAt ?? null,
    statuses: [] as Parameters<EvolutionConversationInbound['receiveStatus']>[0][],
    stored: [] as SecretEnvelopeV1[],
    xml: [] as Parameters<WhatsAppXmlInbound['receive']>[0][],
  }
  const registration = (): WhatsAppEvolutionWebhookRegistration => ({
    apiKeyEnvelope,
    baseUrl: 'https://evolution.exemplo.com',
    instanceName: options.instanceName ?? 'transportada',
    registeredAt: state.registeredAt,
    settingsId: SETTINGS_ID,
    status: options.status ?? 'active',
    webhookEnvelope,
    webhookId: WEBHOOK_ID,
  })
  const repository: WhatsAppEvolutionWebhookRepositoryPort = {
    async findByWebhookId({ webhookId }) {
      state.findCalls += 1
      if (webhookId !== WEBHOOK_ID) return null
      const current = registration()
      return {
        companyId: COMPANY_ID,
        instanceName: current.instanceName,
        settingsId: SETTINGS_ID,
        status: current.status,
        webhookEnvelope: current.webhookEnvelope,
      }
    },
    async findRegistration({ companyId }) {
      return companyId === COMPANY_ID ? registration() : null
    },
    async markRegistered(input) {
      state.marked.push(input)
      state.registeredAt = new Date('2026-10-27T19:00:00.000Z')
      return state.registeredAt
    },
    async recordDelivery(input) {
      state.deliveries.push(input)
    },
    async storeSecret({ envelope }) {
      state.stored.push(envelope)
      webhookEnvelope = envelope
      state.registeredAt = null
    },
  }
  const logger = {
    error: (message: string, fields: unknown) =>
      state.logs.push({ fields, level: 'error', message }),
    info: (message: string, fields: unknown) => state.logs.push({ fields, level: 'info', message }),
    warn: (message: string, fields: unknown) => state.logs.push({ fields, level: 'warn', message }),
  } as unknown as ApiLogger
  const chatTakeover: WhatsAppChatTakeoverGuard = {
    async holdIfTakenOver({ chatJid, message }) {
      if (options.takenOver?.includes(chatJid) !== true) return false
      state.held.push({ chatJid, message: await message() })
      return true
    },
    async observeInbound({ chatJid, message }) {
      state.observed.push({ chatJid, message: await message() })
    },
    async recordBotMessage() {},
  }
  const useCase = createWhatsAppEvolutionWebhookUseCase({
    apiKeySecrets,
    apiPublicUrl: 'apiPublicUrl' in options ? options.apiPublicUrl : API_PUBLIC_URL,
    ...(options.takenOver === undefined ? {} : { chatTakeover }),
    ...(options.contractorAnswers === undefined
      ? {}
      : {
          contractorQueries: {
            async answer(input: { readonly phone: string; readonly text: string }) {
              state.contractorQueries.push({ phone: input.phone, text: input.text })
              return options.contractorAnswers?.includes(input.phone) === true
                ? ('answered' as const)
                : ('not_handled' as const)
            },
          },
        }),
    ...(options.directAssistant === undefined
      ? {}
      : {
          directAssistant: {
            forCompany: () => ({
              async handle(input: { readonly phone: string; readonly text: string }) {
                state.assistant.push({ kind: 'handle', phone: input.phone, text: input.text })
                return options.directAssistant?.answer ?? 'handled'
              },
              async isActive({ phone }: { readonly phone: string }) {
                return options.directAssistant?.active?.includes(phone) === true
              },
              async start(input: { readonly phone: string }) {
                state.assistant.push({ kind: 'start', phone: input.phone, text: null })
              },
            }),
          },
        }),
    gateway: {
      async setWebhook(input) {
        state.gatewayCalls.push(input)
        if (options.gatewayFails === true) throw new Error('evolution down')
      },
    },
    groupInbound: {
      async receive(input) {
        state.groupMessages.push(input)
        state.groupConnections.push(await input.connection())
        return input.event.text === 'ignorar' ? 'not_addressed' : 'admitted'
      },
      ...(options.directDrivers === undefined
        ? {}
        : {
            async findDirectDriver({ phone }: { readonly phone: string }) {
              return options.directDrivers?.includes(phone) === true
                ? { driverId: `driver-${phone}` }
                : null
            },
            async receiveDirect(
              input: Parameters<NonNullable<EvolutionGroupInbound['receiveDirect']>>[0],
            ) {
              state.direct.push(input)
              return 'admitted' as const
            },
            async findDirectImporter({ phone }: { readonly phone: string }) {
              return options.directImporters?.includes(phone) === true
            },
            ...(options.expenseLaunchers === undefined
              ? {}
              : {
                  async findDirectExpenseLauncher({ phone }: { readonly phone: string }) {
                    return options.expenseLaunchers?.includes(phone) === true
                  },
                }),
            receiveDirectImporter({ event }: { readonly event: { readonly text: null | string } }) {
              state.importerReplies.push(event.text ?? '')
              return 'admitted' as const
            },
          }),
    },
    inbound: {
      consumeDirectLimit: () => {
        state.limitCalls += 1
        return options.directLimited !== true
      },
      async quotesConversation() {
        return options.quotesPanel === true
      },
      async receiveMessage(input) {
        state.messages.push(input)
        return 'conversation'
      },
      async receiveStatus(input) {
        state.statuses.push(input)
      },
    },
    logger,
    repository,
    ...(options.withoutXml === true
      ? {}
      : {
          xmlInbound: {
            async receive(input) {
              state.xml.push(input)
              return 'recorded' as const
            },
          },
        }),
    webhookSecrets,
  })
  return { state, useCase, webhookSecrets }
}

const upsert = (data: unknown, instance = 'transportada') =>
  JSON.stringify({ data, event: 'messages.upsert', instance })

const receiveWith = (overrides: {
  rawBody?: string
  token?: null | string
  webhookId?: string
}) => ({
  correlationId: 'corr-1',
  rawBody: overrides.rawBody ?? upsert({}),
  token: 'token' in overrides ? (overrides.token ?? null) : TOKEN,
  webhookId: overrides.webhookId ?? WEBHOOK_ID,
})

describe('webhook do Evolution: quem passa pela porta', () => {
  test('sem cabeçalho, ou com id que nem é uuid, recusa sem ir ao banco', async () => {
    const { state, useCase } = await setup()

    expect(await useCase.receive(receiveWith({ token: null }))).toEqual({ outcome: 'unauthorized' })
    expect(await useCase.receive(receiveWith({ token: '' }))).toEqual({ outcome: 'unauthorized' })
    expect(await useCase.receive(receiveWith({ webhookId: "1' or '1'='1" }))).toEqual({
      outcome: 'unauthorized',
    })
    expect(state.findCalls).toBe(0)
  })

  test('id desconhecido, empresa sem segredo e segredo errado dão a mesma recusa', async () => {
    const unknown = await setup()
    const withoutSecret = await setup({ withWebhookSecret: false })
    const wrong = await setup()

    const results = await Promise.all([
      unknown.useCase.receive(receiveWith({ webhookId: '00000000-0000-4000-8000-0000000000bb' })),
      withoutSecret.useCase.receive(receiveWith({})),
      wrong.useCase.receive(receiveWith({ token: `${TOKEN}x` })),
    ])

    expect(results).toEqual([
      { outcome: 'unauthorized' },
      { outcome: 'unauthorized' },
      { outcome: 'unauthorized' },
    ])
    expect(wrong.state.messages).toEqual([])
    expect(wrong.state.deliveries).toEqual([])
  })

  test('evento de outra instância é ignorado mesmo com o segredo certo', async () => {
    const { state, useCase } = await setup()

    const receipt = await useCase.receive(
      receiveWith({
        rawBody: upsert(
          {
            key: { id: 'M1', remoteJid: `${PHONE}@s.whatsapp.net` },
            message: { conversation: TEXT },
          },
          'outra-instancia',
        ),
      }),
    )

    expect(receipt).toEqual({ outcome: 'ignored' })
    expect(state.messages).toEqual([])
  })

  test('empresa com o Evolution desligado registra a entrega e não lê nada', async () => {
    const { state, useCase } = await setup({ status: 'disabled' })

    const receipt = await useCase.receive(
      receiveWith({
        rawBody: upsert({
          key: { id: 'M1', remoteJid: `${PHONE}@s.whatsapp.net` },
          message: { conversation: TEXT },
        }),
      }),
    )

    expect(receipt).toEqual({ outcome: 'ignored' })
    expect(state.messages).toEqual([])
    expect(state.deliveries).toEqual([{ companyId: COMPANY_ID }])
  })
})

describe('webhook do Evolution: o que a entrega vira', () => {
  test('a mensagem de uma pessoa vai para a conversa com o id citado; a própria, grupo e status não', async () => {
    const { state, useCase } = await setup()

    const receipt = await useCase.receive(
      receiveWith({
        rawBody: upsert([
          {
            key: { fromMe: false, id: 'M1', remoteJid: `${PHONE}@s.whatsapp.net` },
            message: { extendedTextMessage: { contextInfo: { stanzaId: 'SENT-1' }, text: TEXT } },
          },
          { key: { fromMe: true, id: 'M2', remoteJid: `${PHONE}@s.whatsapp.net` } },
          { key: { id: 'M3', remoteJid: '120363000000000000@g.us' } },
          { key: { id: 'M4', remoteJid: 'status@broadcast' } },
        ]),
      }),
    )

    expect(receipt).toEqual({ outcome: 'accepted' })
    expect(state.messages).toEqual([
      {
        companyId: COMPANY_ID,
        message: {
          from: PHONE,
          providerMessageId: 'M1',
          replyToProviderMessageId: 'SENT-1',
          text: TEXT,
        },
      },
    ])
    expect(state.deliveries).toEqual([{ companyId: COMPANY_ID }])
  })

  test('spec 292 T3: a mensagem de grupo vai à porta do grupo, com o @lid de quem escreveu e a chave da instância', async () => {
    const { state, useCase } = await setup()
    const group = '120363000000000000@g.us'

    await useCase.receive(
      receiveWith({
        rawBody: upsert([
          {
            key: { fromMe: false, id: 'G1', participant: '98765432101234@lid', remoteJid: group },
            message: { conversation: 'texto do grupo secreto' },
          },
          {
            key: {
              fromMe: false,
              id: 'G2',
              participant: `${PHONE}@s.whatsapp.net`,
              remoteJid: group,
            },
            message: { conversation: 'ignorar' },
          },
        ]),
      }),
    )

    expect(state.messages).toEqual([])
    expect(
      state.groupMessages.map((item) => ({
        companyId: item.companyId,
        groupJid: item.event.groupJid,
        id: item.event.externalMessageId,
        senderLid: item.senderLid,
      })),
    ).toEqual([
      { companyId: COMPANY_ID, groupJid: group, id: 'G1', senderLid: '98765432101234' },
      { companyId: COMPANY_ID, groupJid: group, id: 'G2', senderLid: null },
    ])
    expect(state.groupConnections[0]).toEqual({
      apiKey: API_KEY,
      baseUrl: 'https://evolution.exemplo.com',
      instanceName: 'transportada',
    })
    const received = state.logs.find((entry) => entry.message.endsWith('.received'))
    expect(received?.fields).toMatchObject({ group: 1, groupIgnored: { not_addressed: 1 } })
    const serialized = JSON.stringify(state.logs)
    for (const forbidden of [group, PHONE, '98765432101234', API_KEY, 'texto do grupo secreto']) {
      expect(serialized).not.toContain(forbidden)
    }
  })

  test('spec 301: o documento .xml/.zip vai ao recebimento de notas e não ao fluxo do motorista nem da conversa', async () => {
    const { state, useCase } = await setup()
    const group = '120363000000000000@g.us'
    const document = {
      documentMessage: {
        contextInfo: { mentionedJid: ['5516900000001@s.whatsapp.net'] },
        fileLength: '10',
        fileName: 'notas.zip',
        mimetype: 'application/zip',
      },
    }

    await useCase.receive(
      receiveWith({
        rawBody: upsert([
          {
            key: {
              fromMe: false,
              id: 'X1',
              participant: `${PHONE}@s.whatsapp.net`,
              remoteJid: group,
            },
            message: document,
          },
          {
            key: { fromMe: false, id: 'X2', remoteJid: `${PHONE}@s.whatsapp.net` },
            message: document,
          },
          {
            key: {
              fromMe: false,
              id: 'P1',
              participant: `${PHONE}@s.whatsapp.net`,
              remoteJid: group,
            },
            message: {
              documentMessage: { fileName: 'boleto.pdf', mimetype: 'application/pdf' },
            },
          },
        ]),
      }),
    )

    expect(state.xml.map((item) => item.event.externalMessageId)).toEqual(['X1', 'X2'])
    expect(state.xml[0]?.document.fileName).toBe('notas.zip')
    // O PDF continua com o fluxo de antes; o XML não passa por ele.
    expect(state.groupMessages.map((item) => item.event.externalMessageId)).toEqual(['P1'])
    expect(state.messages).toEqual([])
    const received = state.logs.find((entry) => entry.message.endsWith('.received'))
    expect(received?.fields).toMatchObject({ xml: 2 })
  })

  test('spec 301: sem o recebimento de notas ligado, o documento segue o caminho de antes', async () => {
    const { state, useCase } = await setup({ withoutXml: true })
    await useCase.receive(
      receiveWith({
        rawBody: upsert({
          key: { fromMe: false, id: 'X1', remoteJid: `${PHONE}@s.whatsapp.net` },
          message: { documentMessage: { fileName: 'notas.zip', mimetype: 'application/zip' } },
        }),
      }),
    )
    expect(state.xml).toEqual([])
    expect(state.messages).toHaveLength(1)
  })

  test('as confirmações viram o status da mensagem, na empresa do webhook', async () => {
    const { state, useCase } = await setup()

    for (const status of ['SERVER_ACK', 'DELIVERY_ACK', 'READ', 'ERROR']) {
      await useCase.receive(
        receiveWith({
          rawBody: JSON.stringify({
            data: { keyId: 'SENT-1', status },
            event: 'messages.update',
            instance: 'transportada',
          }),
        }),
      )
    }

    expect(state.statuses).toEqual(
      (['sent', 'delivered', 'read', 'failed'] as const).map((status) => ({
        companyId: COMPANY_ID,
        providerMessageId: 'SENT-1',
        status,
      })),
    )
  })

  test('a mudança de conexão vira o último estado da instância', async () => {
    const { state, useCase } = await setup()

    await useCase.receive(
      receiveWith({
        rawBody: JSON.stringify({
          data: { state: 'close' },
          event: 'CONNECTION_UPDATE',
          instance: 'transportada',
        }),
      }),
    )

    expect(state.deliveries).toEqual([{ companyId: COMPANY_ID, connectionState: 'close' }])
  })

  test('corpo que não é JSON é ignorado sem erro', async () => {
    const { state, useCase } = await setup()

    expect(await useCase.receive(receiveWith({ rawBody: 'lixo' }))).toEqual({ outcome: 'ignored' })
    expect(state.messages).toEqual([])
  })

  test('nenhum log leva segredo, número ou texto', async () => {
    const { state, useCase } = await setup()

    await useCase.receive(receiveWith({ token: 'errado' }))
    await useCase.receive(
      receiveWith({
        rawBody: upsert({
          key: { id: 'M1', remoteJid: `${PHONE}@s.whatsapp.net` },
          message: { conversation: TEXT },
        }),
      }),
    )
    await useCase.register({ context: CONTEXT, correlationId: 'corr-2' })

    const serialized = JSON.stringify(state.logs)
    expect(state.logs.length).toBeGreaterThan(0)
    for (const forbidden of [TOKEN, 'errado', PHONE, TEXT, API_KEY, WEBHOOK_ID]) {
      expect(serialized).not.toContain(forbidden)
    }
  })
})

describe('webhook do Evolution: apontar para a API', () => {
  test('a rota do dono troca o segredo e aponta a URL da empresa com ele no cabeçalho', async () => {
    const { state, useCase, webhookSecrets } = await setup()

    const result = await useCase.register({ context: CONTEXT, correlationId: 'corr-2' })

    expect(result).toEqual({ registeredAt: '2026-10-27T19:00:00.000Z' })
    expect(state.stored).toHaveLength(1)
    const [call] = state.gatewayCalls
    expect(call?.url).toBe(`https://api.exemplo.com/public/whatsapp-evolution/${WEBHOOK_ID}`)
    expect(call?.apiKey).toBe(API_KEY)
    const sent = call?.headers[EVOLUTION_WEBHOOK_TOKEN_HEADER]
    const stored = await webhookSecrets.decrypt({
      companyId: COMPANY_ID,
      envelope: state.stored[0] as SecretEnvelopeV1,
      settingsId: SETTINGS_ID,
    })
    expect(sent).toBe(stored.webhookToken)
    expect(sent).not.toBe(TOKEN)
    expect(state.marked).toEqual([
      {
        audit: {
          action: 'whatsapp-evolution.webhook.registered',
          actorUserId: USER_ID,
          correlationId: 'corr-2',
        },
        companyId: COMPANY_ID,
        rotated: true,
        settingsId: SETTINGS_ID,
      },
    ])

    // O segredo novo é o que passa a abrir a porta; o antigo deixa de abrir.
    expect(await useCase.receive(receiveWith({ token: sent ?? null }))).toEqual({
      outcome: 'accepted',
    })
    expect(await useCase.receive(receiveWith({ token: TOKEN }))).toEqual({
      outcome: 'unauthorized',
    })
  })

  test('sem configuração, desligado, sem endereço público ou com o Evolution fora dá erro tipado', async () => {
    const disabled = await setup({ status: 'disabled' })
    const withoutUrl = await setup({ apiPublicUrl: undefined })
    const down = await setup({ gatewayFails: true })
    const other = { companyId: '00000000-0000-4000-8000-000000000002', userId: USER_ID }

    await expect(
      disabled.useCase.register({
        context: other as unknown as CompanyContext,
        correlationId: 'c',
      }),
    ).rejects.toBeInstanceOf(WhatsAppEvolutionNotConfiguredError)
    await expect(
      disabled.useCase.register({ context: CONTEXT, correlationId: 'c' }),
    ).rejects.toBeInstanceOf(WhatsAppEvolutionDisabledError)
    await expect(
      withoutUrl.useCase.register({ context: CONTEXT, correlationId: 'c' }),
    ).rejects.toBeInstanceOf(WhatsAppEvolutionWebhookUrlMissingError)
    await expect(
      down.useCase.register({ context: CONTEXT, correlationId: 'c' }),
    ).rejects.toBeInstanceOf(WhatsAppEvolutionUnreachableError)
    expect(down.state.marked).toEqual([])
  })

  test('o QR aponta uma vez, mantendo o segredo, e não aponta de novo nem falha por isso', async () => {
    const first = await setup()
    await first.useCase.ensureRegistered({
      actorUserId: USER_ID,
      companyId: COMPANY_ID,
      correlationId: 'c',
    })
    await first.useCase.ensureRegistered({
      actorUserId: USER_ID,
      companyId: COMPANY_ID,
      correlationId: 'c',
    })
    expect(first.state.gatewayCalls).toHaveLength(1)
    expect(first.state.gatewayCalls[0]?.headers[EVOLUTION_WEBHOOK_TOKEN_HEADER]).toBe(TOKEN)
    expect(first.state.stored).toEqual([])

    const fresh = await setup({ withWebhookSecret: false })
    await fresh.useCase.ensureRegistered({
      actorUserId: USER_ID,
      companyId: COMPANY_ID,
      correlationId: 'c',
    })
    expect(fresh.state.stored).toHaveLength(1)

    const down = await setup({ gatewayFails: true })
    await down.useCase.ensureRegistered({
      actorUserId: USER_ID,
      companyId: COMPANY_ID,
      correlationId: 'c',
    })
    expect(down.state.logs.map((entry) => entry.message)).toEqual([
      'whatsapp_evolution.webhook.register_failed',
    ])

    const withoutUrl = await setup({ apiPublicUrl: undefined })
    await withoutUrl.useCase.ensureRegistered({
      actorUserId: USER_ID,
      companyId: COMPANY_ID,
      correlationId: 'c',
    })
    expect(withoutUrl.state.gatewayCalls).toEqual([])
  })

  test('a URL junta o endereço público e o id, sem barra dobrada', () => {
    expect(webhookUrl('https://api.exemplo.com//', WEBHOOK_ID)).toBe(
      `https://api.exemplo.com/public/whatsapp-evolution/${WEBHOOK_ID}`,
    )
  })
})

describe('spec 308: o chat direto do motorista vai ao bot', () => {
  const MENU_QUOTE = 'BOT-MENU-1'
  const directBody = (overrides: { replyTo?: string; text?: string } = {}) =>
    upsert({
      key: { fromMe: false, id: 'D1', remoteJid: `${PHONE}@s.whatsapp.net` },
      message:
        overrides.replyTo === undefined
          ? { conversation: overrides.text ?? 'oi' }
          : {
              extendedTextMessage: {
                contextInfo: { stanzaId: overrides.replyTo },
                text: overrides.text ?? 'oi',
              },
            },
    })

  test('motorista ativo pelo telefone entra no fluxo do grupo, não no painel', async () => {
    const { state, useCase } = await setup({ directDrivers: [PHONE] })

    await useCase.receive(receiveWith({ rawBody: directBody() }))

    expect(state.messages).toEqual([])
    expect(state.direct.map(({ driverId, event }) => ({ driverId, text: event.text }))).toEqual([
      { driverId: `driver-${PHONE}`, text: 'oi' },
    ])
    const received = state.logs.find((log) => log.message === 'whatsapp_evolution.webhook.received')
    expect(received?.fields).toMatchObject({ conversation: 0, direct: 1 })
    expect(JSON.stringify(state.logs)).not.toContain(PHONE)
  })

  test('conversa 1:1 que chega só com @lid não é reconhecida, mas é contada no log (risco da T1)', async () => {
    const { state, useCase } = await setup({ directDrivers: [PHONE] })

    await useCase.receive(
      receiveWith({
        rawBody: upsert({
          key: { fromMe: false, id: 'L1', remoteJid: '98765432101234@lid' },
          message: { conversation: 'oi' },
        }),
      }),
    )

    expect(state.direct).toEqual([])
    expect(state.messages).toEqual([])
    const received = state.logs.find((log) => log.message === 'whatsapp_evolution.webhook.received')
    expect(received?.fields).toMatchObject({ direct: 0, lidOnly: 1 })
    expect(JSON.stringify(state.logs)).not.toContain('98765432101234')
  })

  test('número que não é motorista continua no painel, como hoje', async () => {
    const { state, useCase } = await setup({ directDrivers: ['5516911112222'] })

    await useCase.receive(receiveWith({ rawBody: directBody() }))

    expect(state.direct).toEqual([])
    expect(state.messages.map(({ message }) => message.from)).toEqual([PHONE])
  })

  test('o motorista que cita a conversa da ocorrência fica no painel; citando o menu do bot, vai ao bot', async () => {
    const panel = await setup({ directDrivers: [PHONE], quotesPanel: true })
    await panel.useCase.receive(receiveWith({ rawBody: directBody({ replyTo: 'SENT-1' }) }))
    expect(panel.state.direct).toEqual([])
    expect(panel.state.messages).toHaveLength(1)

    const bot = await setup({ directDrivers: [PHONE] })
    await bot.useCase.receive(receiveWith({ rawBody: directBody({ replyTo: MENU_QUOTE }) }))
    expect(bot.state.messages).toEqual([])
    expect(bot.state.direct).toHaveLength(1)
  })

  test('acima do teto por número, nem o bot nem o painel', async () => {
    const { state, useCase } = await setup({ directDrivers: [PHONE], directLimited: true })

    await useCase.receive(receiveWith({ rawBody: directBody() }))

    expect(state.direct).toEqual([])
    expect(state.messages).toEqual([])
    expect(
      state.logs.find((log) => log.message === 'whatsapp_evolution.direct_message')?.fields,
    ).toMatchObject({ outcome: 'rate_limited' })
  })

  test('T3: a localização e o áudio do 1:1 chegam ao bot lidos do corpo cru, como no grupo', async () => {
    const { state, useCase } = await setup({ directDrivers: [PHONE] })
    const key = (id: string) => ({ fromMe: false, id, remoteJid: `${PHONE}@s.whatsapp.net` })

    await useCase.receive(
      receiveWith({
        rawBody: upsert({
          key: key('LOC-1'),
          message: { locationMessage: { degreesLatitude: -21.17, degreesLongitude: -47.81 } },
        }),
      }),
    )
    await useCase.receive(
      receiveWith({
        rawBody: upsert({
          key: key('PTT-1'),
          message: { audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true, seconds: 4 } },
        }),
      }),
    )

    expect(state.messages).toEqual([])
    expect(
      state.direct.map(({ audio, event, media }) => ({
        audio: audio === null || audio === undefined ? null : audio.seconds,
        id: event.externalMessageId,
        media: media ?? null,
        text: event.text,
      })),
    ).toEqual([
      {
        audio: null,
        id: 'LOC-1',
        media: { kind: 'location', latitude: -21.17, longitude: -47.81 },
        text: null,
      },
      { audio: 4, id: 'PTT-1', media: null, text: null },
    ])
    expect(JSON.stringify(state.logs)).not.toContain('-21.17')
  })

  test('T4: quem importa XML e não é motorista é orientado no 1:1, sem ir ao painel', async () => {
    const { state, useCase } = await setup({ directDrivers: [], directImporters: [PHONE] })

    await useCase.receive(receiveWith({ rawBody: directBody({ text: 'oi' }) }))

    expect(state.importerReplies).toEqual(['oi'])
    expect(state.direct).toEqual([])
    expect(state.messages).toEqual([])
  })

  test('T4: o motorista com XML liberado leva a permissão ao fluxo; sem XML, não leva', async () => {
    const importer = await setup({ directDrivers: [PHONE], directImporters: [PHONE] })
    await importer.useCase.receive(receiveWith({ rawBody: directBody() }))
    expect(importer.state.direct.map(({ canImportXml }) => canImportXml)).toEqual([true])
    expect(importer.state.importerReplies).toEqual([])

    const plain = await setup({ directDrivers: [PHONE] })
    await plain.useCase.receive(receiveWith({ rawBody: directBody() }))
    expect(plain.state.direct.map(({ canImportXml }) => canImportXml)).toEqual([undefined])
  })

  test('T4: o importador que cita a conversa da ocorrência continua no painel', async () => {
    const { state, useCase } = await setup({
      directDrivers: [],
      directImporters: [PHONE],
      quotesPanel: true,
    })

    await useCase.receive(receiveWith({ rawBody: directBody({ replyTo: 'SENT-1' }) }))

    expect(state.importerReplies).toEqual([])
    expect(state.messages).toHaveLength(1)
  })

  test('T4: número sem motorista nem XML liberado continua no painel', async () => {
    const { state, useCase } = await setup({
      directDrivers: [],
      directImporters: ['5516911112222'],
    })

    await useCase.receive(receiveWith({ rawBody: directBody() }))

    expect(state.importerReplies).toEqual([])
    expect(state.messages).toHaveLength(1)
  })
})

describe('spec 319 T3: o privado do motorista assumido por um atendente', () => {
  const DIRECT_JID = `${PHONE}@s.whatsapp.net`
  const body = (overrides: { replyTo?: string; text?: string } = {}) =>
    upsert({
      key: { fromMe: false, id: 'D1', remoteJid: DIRECT_JID },
      message:
        overrides.replyTo === undefined
          ? { conversation: overrides.text ?? '2' }
          : {
              extendedTextMessage: {
                contextInfo: { stanzaId: overrides.replyTo },
                text: overrides.text ?? '2',
              },
            },
    })

  test('assumido: o bot não recebe, a mensagem é gravada antes do teto e contada à parte', async () => {
    const { state, useCase } = await setup({ directDrivers: [PHONE], takenOver: [DIRECT_JID] })

    await useCase.receive(receiveWith({ rawBody: body() }))

    expect(state.direct).toEqual([])
    expect(state.messages).toEqual([])
    expect(state.limitCalls).toBe(0)
    expect(state.held).toEqual([
      {
        chatJid: DIRECT_JID,
        message: {
          author: 'driver',
          bodyText: '2',
          contentKind: 'text',
          occurredAt: undefined,
          providerMessageId: 'D1',
          senderPhone: PHONE,
        },
      },
    ])
    expect(
      state.logs.find((log) => log.message === 'whatsapp_evolution.direct_message')?.fields,
    ).toMatchObject({ outcome: 'taken_over' })
    const received = state.logs.find((log) => log.message === 'whatsapp_evolution.webhook.received')
    expect(received?.fields).toMatchObject({ direct: 0, ignored: 0, takenOver: 1 })
    expect(JSON.stringify(state.logs)).not.toContain(PHONE)
  })

  test('sem assumir, o motorista segue no bot como antes e a recebida entra no histórico (T4)', async () => {
    const { state, useCase } = await setup({ directDrivers: [PHONE], takenOver: [] })

    await useCase.receive(receiveWith({ rawBody: body() }))

    expect(state.held).toEqual([])
    expect(state.direct).toHaveLength(1)
    expect(state.observed).toEqual([
      {
        chatJid: DIRECT_JID,
        message: expect.objectContaining({
          author: 'driver',
          bodyText: '2',
          providerMessageId: 'D1',
        }),
      },
    ])
  })

  test('assumido, a recebida é gravada pela guarda e não duas vezes (T4)', async () => {
    const { state, useCase } = await setup({ directDrivers: [PHONE], takenOver: [DIRECT_JID] })

    await useCase.receive(receiveWith({ rawBody: body() }))

    expect(state.held).toHaveLength(1)
    expect(state.observed).toEqual([])
  })

  test('quem não é motorista não entra no histórico (T4)', async () => {
    const { state, useCase } = await setup({ directDrivers: ['5516911112222'], takenOver: [] })

    await useCase.receive(receiveWith({ rawBody: body() }))

    expect(state.observed).toEqual([])
  })

  test('a citação da conversa da ocorrência continua no painel, mesmo assumido (RF8)', async () => {
    const { state, useCase } = await setup({
      directDrivers: [PHONE],
      quotesPanel: true,
      takenOver: [DIRECT_JID],
    })

    await useCase.receive(receiveWith({ rawBody: body({ replyTo: 'SENT-1' }) }))

    expect(state.held).toEqual([])
    expect(state.messages).toHaveLength(1)
  })

  test('quem não é motorista não tem chat na caixa: segue no painel', async () => {
    const { state, useCase } = await setup({
      directDrivers: ['5516911112222'],
      takenOver: [DIRECT_JID],
    })

    await useCase.receive(receiveWith({ rawBody: body() }))

    expect(state.held).toEqual([])
    expect(state.messages.map(({ message }) => message.from)).toEqual([PHONE])
  })
})

describe('o assistente de contas no 1:1 do Evolution', () => {
  const directBodyOf = (text: string, id = 'D1') =>
    upsert({
      key: { fromMe: false, id, remoteJid: `${PHONE}@s.whatsapp.net` },
      message: { conversation: text },
    })

  test('sem assistente, quem lança conta e é motorista segue no fluxo do motorista e nunca fica sem resposta', async () => {
    const { state, useCase } = await setup({ directDrivers: [PHONE], expenseLaunchers: [PHONE] })

    await useCase.receive(receiveWith({ rawBody: directBodyOf('oi') }))
    await useCase.receive(receiveWith({ rawBody: directBodyOf('contas', 'D2') }))

    expect(state.direct.map(({ event }) => event.text)).toEqual(['oi', 'contas'])
    expect(state.direct.map(({ canLaunchExpenses }) => canLaunchExpenses)).toEqual([
      undefined,
      undefined,
    ])
    expect(state.messages).toEqual([])
  })

  test('o motorista que lança conta: "oi" é do motorista (com a opção Lançar conta no menu), "lançar conta" é do assistente', async () => {
    const { state, useCase } = await setup({
      directAssistant: {},
      directDrivers: [PHONE],
      expenseLaunchers: [PHONE],
    })

    await useCase.receive(receiveWith({ rawBody: directBodyOf('oi') }))
    await useCase.receive(receiveWith({ rawBody: directBodyOf('quero lançar conta', 'D2') }))
    await useCase.receive(receiveWith({ rawBody: directBodyOf('cheguei', 'D3') }))

    expect(state.direct.map(({ event }) => event.text)).toEqual(['oi', 'cheguei'])
    expect(state.direct.map(({ canLaunchExpenses }) => canLaunchExpenses)).toEqual([true, true])
    expect(state.assistant).toEqual([{ kind: 'start', phone: PHONE, text: null }])
    expect(state.messages).toEqual([])
  })

  test('boleto sozinho é a ocorrência do motorista, não a conta', async () => {
    const { state, useCase } = await setup({
      directAssistant: {},
      directDrivers: [PHONE],
      expenseLaunchers: [PHONE],
    })

    await useCase.receive(receiveWith({ rawBody: directBodyOf('preciso do boleto da nota 123') }))

    expect(state.assistant).toEqual([])
    expect(state.direct).toHaveLength(1)
  })

  test('com uma conta aberta, o texto solto ("1", um valor) é do assistente', async () => {
    const { state, useCase } = await setup({
      directAssistant: { active: [PHONE] },
      directDrivers: [PHONE],
      expenseLaunchers: [PHONE],
    })

    await useCase.receive(receiveWith({ rawBody: directBodyOf('1') }))

    expect(state.assistant).toEqual([{ kind: 'handle', phone: PHONE, text: '1' }])
    expect(state.direct).toEqual([])
  })

  test('"menu" com a conta aberta devolve a conversa ao fluxo do motorista', async () => {
    const { state, useCase } = await setup({
      directAssistant: { active: [PHONE], answer: 'released' },
      directDrivers: [PHONE],
      expenseLaunchers: [PHONE],
    })

    await useCase.receive(receiveWith({ rawBody: directBodyOf('menu') }))

    expect(state.assistant).toHaveLength(1)
    expect(state.direct.map(({ event }) => event.text)).toEqual(['menu'])
  })

  test('quem lança conta e não é motorista fala com o assistente já no "oi"', async () => {
    const { state, useCase } = await setup({
      directAssistant: {},
      directDrivers: [],
      expenseLaunchers: [PHONE],
    })

    await useCase.receive(receiveWith({ rawBody: directBodyOf('oi') }))

    expect(state.assistant).toEqual([{ kind: 'start', phone: PHONE, text: null }])
    expect(state.messages).toEqual([])
  })

  test('sem `expenses.manage` o assistente nunca é chamado e o menu não oferece contas', async () => {
    const { state, useCase } = await setup({
      directAssistant: { active: [PHONE] },
      directDrivers: [PHONE],
      expenseLaunchers: [],
    })

    await useCase.receive(receiveWith({ rawBody: directBodyOf('lançar conta') }))

    expect(state.assistant).toEqual([])
    expect(state.direct.map(({ canLaunchExpenses }) => canLaunchExpenses)).toEqual([undefined])
  })
})

describe('spec 348 T6: a contratante pergunta da nota no 1:1', () => {
  const directBody = (overrides: { remoteJid?: string; replyTo?: string; text?: string } = {}) =>
    upsert({
      key: { fromMe: false, id: 'C1', remoteJid: overrides.remoteJid ?? `${PHONE}@s.whatsapp.net` },
      message:
        overrides.replyTo === undefined
          ? { conversation: overrides.text ?? 'cadê a nota 48213?' }
          : {
              extendedTextMessage: {
                contextInfo: { stanzaId: overrides.replyTo },
                text: overrides.text ?? 'cadê a nota 48213?',
              },
            },
    })

  test('o bot respondeu: a mensagem não vai à caixa do escritório', async () => {
    const { state, useCase } = await setup({ contractorAnswers: [PHONE], directDrivers: [] })

    await useCase.receive(receiveWith({ rawBody: directBody() }))

    expect(state.contractorQueries).toEqual([{ phone: PHONE, text: 'cadê a nota 48213?' }])
    expect(state.messages).toEqual([])
    expect(
      state.logs.find((log) => log.message === 'whatsapp_evolution.direct_message')?.fields,
    ).toMatchObject({ outcome: 'contractor_query' })
    expect(JSON.stringify(state.logs)).not.toContain(PHONE)
  })

  test('o bot não respondeu (não é pergunta, não é contratante verificada): segue para a caixa como antes', async () => {
    const { state, useCase } = await setup({ contractorAnswers: [], directDrivers: [] })

    await useCase.receive(receiveWith({ rawBody: directBody({ text: 'obrigado' }) }))

    expect(state.contractorQueries).toHaveLength(1)
    expect(state.messages.map(({ message }) => message.text)).toEqual(['obrigado'])
  })

  test('a resposta que cita a conversa da ocorrência é da conversa, nunca do bot', async () => {
    const { state, useCase } = await setup({
      contractorAnswers: [PHONE],
      directDrivers: [],
      quotesPanel: true,
    })

    await useCase.receive(receiveWith({ rawBody: directBody({ replyTo: 'SENT-1' }) }))

    expect(state.contractorQueries).toEqual([])
    expect(state.messages).toHaveLength(1)
  })

  test('motorista ativo segue no fluxo dele, sem passar pelo bot da contratante', async () => {
    const { state, useCase } = await setup({ contractorAnswers: [PHONE], directDrivers: [PHONE] })

    await useCase.receive(receiveWith({ rawBody: directBody() }))

    expect(state.contractorQueries).toEqual([])
    expect(state.direct).toHaveLength(1)
  })

  test('nunca em grupo (D9): a mensagem de grupo não chega ao bot da contratante', async () => {
    const { state, useCase } = await setup({ contractorAnswers: [PHONE] })

    await useCase.receive(
      receiveWith({
        rawBody: upsert({
          key: {
            fromMe: false,
            id: 'G1',
            participant: `${PHONE}@s.whatsapp.net`,
            remoteJid: '120363000000000000@g.us',
          },
          message: { conversation: 'cadê a nota 48213?' },
        }),
      }),
    )

    expect(state.contractorQueries).toEqual([])
    expect(state.groupMessages).toHaveLength(1)
  })

  test('sem o fluxo do motorista (rota do dono), o bot da contratante ainda atende o 1:1', async () => {
    const { state, useCase } = await setup({ contractorAnswers: [PHONE] })

    await useCase.receive(receiveWith({ rawBody: directBody() }))

    expect(state.contractorQueries).toHaveLength(1)
    expect(state.messages).toEqual([])
  })
})
