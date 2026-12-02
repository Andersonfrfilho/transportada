/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349: fora de produção todo e-mail da contratante sai com "[Teste]" no assunto e no remetente e a faixa de
 * homologação no corpo (`APP_ENV`); em produção nada disso, nos dois transportes.
 */
import { describe, expect, test } from 'bun:test'

import {
  sendContractorMailOutboundMessage,
  type SendContractorMailOutboundMessageDependencies,
} from '../../src/contractor-mail/application/send-contractor-mail-outbound-message.use-case.js'
import { HOMOLOGATION_BANNER_TEXT } from '../../src/contractor-mail/domain/homologation-mail-marks.policy.js'
import type { ContractorMailOutboundMessageRecord } from '../../src/contractor-mail/infrastructure/drizzle-contractor-mail-outbound-worker.repository.js'
import { createResendMailGateway } from '../../src/contractor-mail/infrastructure/resend-mail.gateway.js'
import {
  createSandboxSmtpMailGateway,
  type SandboxSmtpTransport,
} from '../../src/contractor-mail/infrastructure/sandbox-smtp-mail.gateway.js'
import { CONTRACTOR_MAIL_OUTBOUND_EVENT_TYPE } from '../../src/messaging/contractor-mail-outbound-envelope.schema.js'

const COMPANY_ID = crypto.randomUUID()
const MESSAGE_ID = crypto.randomUUID()
const THREAD_ID = crypto.randomUUID()

const BASE: ContractorMailOutboundMessageRecord = {
  bodyHtml: '<p>corpo</p>',
  bodyText: 'texto',
  ccAddresses: [],
  direction: 'outbound',
  fromAddress: 'no-reply@staging.example.test',
  fromDisplayName: 'Ana Lima — Tapete Mágico',
  hasInlineLogo: false,
  subject: 'NF-e 349002',
  threadId: THREAD_ID,
  toAddresses: ['compras@alfa.example.test'],
  transport: 'resend',
}

function envelope() {
  return {
    companyId: COMPANY_ID,
    correlationId: 'sender-and-logo-0001',
    eventId: crypto.randomUUID(),
    occurredAt: new Date(0).toISOString(),
    payload: { messageId: MESSAGE_ID },
    type: CONTRACTOR_MAIL_OUTBOUND_EVENT_TYPE.MESSAGE_SEND_REQUESTED,
    version: 1,
  } as const
}

type Harness = ReturnType<typeof build>

function build(input: {
  readonly homologationMarks?: boolean
  readonly message: ContractorMailOutboundMessageRecord
}) {
  const resendBodies: Record<string, unknown>[] = []
  const nodemailerMessages: Record<string, unknown>[] = []
  const transport: SandboxSmtpTransport = {
    async sendMail(message) {
      nodemailerMessages.push({ ...message })
      return { accepted: ['x'], messageId: 'sandbox-id', rejected: [] }
    },
  }
  const dependencies: SendContractorMailOutboundMessageDependencies = {
    attachments: { list: async () => [], read: async () => undefined },
    ...(input.homologationMarks === true ? { homologationMarks: true } : {}),
    mailGateway: createResendMailGateway({
      fetch: async (_target, init) => {
        resendBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>)
        return new Response(JSON.stringify({ id: 'resend-id' }), { status: 200 })
      },
    }),
    repository: {
      findContractorReplyForward: async () => undefined,
      listThreadReferenceIds: async () => [],
      findMessageById: async () => input.message,
      findSettingsByCompanyId: async () => ({
        id: crypto.randomUUID(),
        replyDomain: 'resposta.example.test',
        secretEnvelope: {},
        senderAddress: 'ocorrencias@tapete.example.test',
        senderName: 'Nome da configuração',
      }),
      markMessageFailed: async () => undefined,
      markMessageSent: async () => undefined,
    },
    sandboxMailGateway: createSandboxSmtpMailGateway({ transport }),
    secretService: {
      decrypt: async () => ({ apiKey: 're_key', replyTokenSecret: 'a'.repeat(64) }),
    },
  } as unknown as SendContractorMailOutboundMessageDependencies
  return { dependencies, nodemailerMessages, resendBodies }
}

async function run(harness: Harness) {
  return sendContractorMailOutboundMessage(envelope(), harness.dependencies)
}

describe('spec 349: e-mail de homologação se anuncia (generic-products §7)', () => {
  test('produção: assunto, remetente e corpo intactos', async () => {
    const harness = build({ message: BASE })
    await run(harness)
    const body = harness.resendBodies[0]
    expect(body?.subject).toBe('NF-e 349002')
    expect(body?.from).toBe('"Ana Lima — Tapete Mágico" <ocorrencias@tapete.example.test>')
    expect(body?.html).toBe('<p>corpo</p>')
    expect(body?.text).toBe('texto')
  })

  test('staging: [Teste] no assunto e no remetente, faixa no HTML e no texto', async () => {
    const harness = build({ homologationMarks: true, message: BASE })
    await run(harness)
    const body = harness.resendBodies[0]
    expect(body?.subject).toBe('[Teste] NF-e 349002')
    expect(body?.from).toBe('"[Teste] Ana Lima — Tapete Mágico" <ocorrencias@tapete.example.test>')
    expect(String(body?.html)).toContain(HOMOLOGATION_BANNER_TEXT)
    expect(String(body?.html)).toEndWith('<p>corpo</p>')
    expect(body?.text).toBe(`${HOMOLOGATION_BANNER_TEXT}\n\ntexto`)
  })

  test('staging sem nome de exibição: usa o nome da configuração com o prefixo', async () => {
    const harness = build({ homologationMarks: true, message: { ...BASE, fromDisplayName: null } })
    await run(harness)
    expect(harness.resendBodies[0]?.from).toBe(
      '"[Teste] Nome da configuração" <ocorrencias@tapete.example.test>',
    )
  })

  test('staging: a faixa entra depois de <body> quando o HTML é documento', async () => {
    const harness = build({
      homologationMarks: true,
      message: { ...BASE, bodyHtml: '<html><body class="x"><p>corpo</p></body></html>' },
    })
    await run(harness)
    expect(String(harness.resendBodies[0]?.html)).toMatch(
      /^<html><body class="x"><div[^>]*>🚧 Ambiente de homologação — dados de teste<\/div><p>corpo<\/p>/u,
    )
  })

  test('sandbox SMTP: mesmas marcas', async () => {
    const harness = build({
      homologationMarks: true,
      message: { ...BASE, transport: 'sandbox_smtp' },
    })
    await run(harness)
    const sent = harness.nodemailerMessages[0]
    expect(sent?.subject).toBe('[Teste] NF-e 349002')
    expect(String(sent?.html)).toContain(HOMOLOGATION_BANNER_TEXT)
    expect(JSON.stringify(sent?.from)).toContain('[Teste] Ana Lima')
  })
})
