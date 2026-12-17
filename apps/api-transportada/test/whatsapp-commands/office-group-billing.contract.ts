/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T4.3 (D4, D6; T3.1 item 4): o `faturar <código> <dias>` do grupo do escritório. A ordem das conferências é fixa —
 * grupo ligado, responsável com `billing.create`, código, quem pediu, oferta viva, responsável igual — e só então o UPDATE
 * condicional `offered -> accepted` grava o vencimento e a fatura corre (uma por tomador, só CT-e autorizado do pedido, em
 * nome do `actorUserId` do pedido). A repetição reexecuta com o vencimento JÁ gravado e converge sem segunda fatura.
 * Resultado tipado (os textos são da fala); o telefone nunca aparece nele nem nos logs.
 */
import { describe, expect, test } from 'bun:test'

import type { CreateBillingInvoiceInput } from '../../src/billing/application/billing.use-case.js'
import type { WhatsAppCommandClassificationEntry } from '../../src/database/whatsapp-command.schema.js'
import { AuthorizationService } from '../../src/identity/application/authorization.service.js'
import type { CompanyPermission } from '../../src/identity/domain/authorization.policy.js'
import type {
  AuthenticatedContext,
  CompanyContext,
} from '../../src/identity/domain/tenant-context.js'
import { ApiError } from '../../src/shared/api.error.js'
import {
  createOfficeGroupBillingUseCase,
  type OfficeGroupBillingDependencies,
  type OfficeGroupBillingInput,
  type OfficeGroupBillingOutcome,
} from '../../src/whatsapp-commands/application/office-group-billing.use-case.js'
import type {
  WhatsAppCommandJournalStep,
  WhatsAppCommandRequest,
} from '../../src/whatsapp-commands/application/whatsapp-command.port.js'
import type { SettlementCteDocument } from '../../src/whatsapp-commands/application/whatsapp-command-settlement.port.js'
import { resolveDueDate } from '../../src/whatsapp-commands/domain/document-selection.policy.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000004301'
const RESPONSIBLE_ID = '00000000-0000-4000-8000-000000004302'
const OTHER_USER_ID = '00000000-0000-4000-8000-000000004303'
const REQUEST_ID = '00000000-0000-4000-8000-000000004304'
const BATCH_ID = '00000000-0000-4000-8000-000000004305'
const GROUP_JID = '120363000000000043@g.us'
const REQUESTER_PHONE = '5511987654321'
const OTHER_PHONE = '5511911110002'
const TAKER_A = '44555666000109'
const TAKER_B = '77888999000105'
const CODE = 'K7P3'
const NOW = new Date('2026-12-11T15:00:00.000Z')
const HOUR_MS = 3_600_000
const ALL: readonly CompanyPermission[] = ['billing.create', 'cte.manage', 'cte.submit']

const documentId = (index: number): string => `00000000-0000-4000-8000-00000000431${index}`
const cteId = (index: number): string => `00000000-0000-4000-8000-00000000432${index}`

const classification = [1, 2, 3].map((index) => ({
  classification: { output: 'cte' },
  documentId: documentId(index),
  profileId: '00000000-0000-4000-8000-000000004306',
  profileName: 'Perfil CT-e',
  takerTaxId: index === 3 ? TAKER_B : TAKER_A,
})) as unknown as readonly WhatsAppCommandClassificationEntry[]

const authorized = (index: number): SettlementCteDocument => ({
  cteDocumentId: cteId(index),
  errorCause: undefined,
  errorCode: undefined,
  invoiceIdempotencyKey: undefined,
  nfeDocumentId: documentId(index),
  nfeNumber: String(1000 + index),
  status: 'authorized',
})

const CTES: readonly SettlementCteDocument[] = [authorized(1), authorized(2), authorized(3)]

function buildActor(permissions: readonly CompanyPermission[]) {
  return {
    identity: {
      channel: 'whatsapp',
      companyIdClaim: COMPANY_ID,
      externalIdentityId: '',
      issuer: 'whatsapp',
      platformAdmin: false,
      serviceAccount: false,
      subject: '',
      userId: RESPONSIBLE_ID,
    },
    scope: {
      companyId: COMPANY_ID,
      kind: 'company',
      membershipId: '00000000-0000-4000-8000-000000004307',
      permissions: new Set(permissions),
      roles: ['operator'],
      userId: RESPONSIBLE_ID,
    },
  } as unknown as AuthenticatedContext<CompanyContext>
}

function buildRequest(overrides: Partial<WhatsAppCommandRequest> = {}): WhatsAppCommandRequest {
  return {
    actorUserId: RESPONSIBLE_ID,
    billingOfferExpiresAt: new Date(NOW.getTime() + 23 * HOUR_MS),
    billingOfferStatus: 'offered',
    channel: 'evolution_group',
    classification,
    companyId: COMPANY_ID,
    confirmedAt: new Date(NOW.getTime() - HOUR_MS),
    dueDate: undefined,
    expiresAt: new Date(NOW.getTime() - HOUR_MS),
    groupingMode: undefined,
    groupJid: GROUP_JID,
    id: REQUEST_ID,
    kind: 'document_issuance',
    lastErrorCode: undefined,
    membershipId: 'membership',
    period: undefined,
    previewSha256: 'a'.repeat(64),
    requesterPhone: REQUESTER_PHONE,
    selection: classification.map((entry) => entry.documentId),
    settledAt: new Date(NOW.getTime() - HOUR_MS),
    settlementAttempts: 0,
    settlementOutcome: 'completed',
    shortCode: CODE,
    status: 'settled',
    ...overrides,
  } as WhatsAppCommandRequest
}

type Options = {
  readonly actor?: 'active' | 'no_billing' | 'suspended'
  readonly billingFails?: readonly string[]
  /** Os tomadores cuja fatura volta com `totalAmount` fora do padrão. */
  readonly badAmount?: readonly string[]
  readonly billingThrows?: boolean
  readonly group?: { enabled: boolean; responsibleUserId: string } | null
  readonly raceLost?: boolean
  readonly request?: Partial<WhatsAppCommandRequest> | null
}

function buildHarness(options: Options = {}) {
  const order: string[] = []
  const logs: unknown[] = []
  const billed: CreateBillingInvoiceInput[] = []
  const accepts: unknown[] = []
  const invoicesByKey = new Map<string, Record<string, unknown>>()
  const journal: Record<string, unknown>[] = []
  const group =
    'group' in options ? options.group : { enabled: true, responsibleUserId: RESPONSIBLE_ID }
  let request: WhatsAppCommandRequest | undefined =
    options.request === null ? undefined : buildRequest(options.request)

  const deps: OfficeGroupBillingDependencies = {
    authorization: new AuthorizationService(),
    billing: {
      async create(input) {
        billed.push(input)
        const existing = invoicesByKey.get(input.idempotencyKey)
        if (existing !== undefined) return existing
        const taker = input.idempotencyKey.split(':billing:')[1] ?? ''
        if (options.billingThrows === true) throw new Error('banco caiu 5511987654321')
        if (options.billingFails?.includes(taker) === true) {
          throw new ApiError({ code: 'BILLING_CTE_ALREADY_INVOICED', message: 'x', status: 409 })
        }
        const invoice = {
          customerName: `Cliente ${taker.slice(0, 4)}`,
          id: `invoice-${invoicesByKey.size + 1}`,
          invoiceNumber: BigInt(2000 + invoicesByKey.size),
          totalAmount:
            options.badAmount?.includes(taker) === true
              ? 'R$ 617,25'
              : `${input.cteDocumentIds.length * 617}.25`,
        }
        invoicesByKey.set(input.idempotencyKey, invoice)
        return invoice
      },
    },
    commands: {
      async acceptBillingOffer(input) {
        order.push('acceptBillingOffer')
        accepts.push(input)
        if (options.raceLost === true || request === undefined) return false
        const open =
          request.billingOfferStatus === 'offered' &&
          request.billingOfferExpiresAt !== undefined &&
          request.billingOfferExpiresAt.getTime() > input.now.getTime() &&
          request.dueDate === undefined &&
          request.groupJid === input.groupJid &&
          request.requesterPhone === input.phone
        if (!open) return false
        request = { ...request, billingOfferStatus: 'accepted', dueDate: input.dueDate }
        return true
      },
      async findById() {
        return request
      },
      async findByShortCode(input) {
        order.push('findByShortCode')
        return request?.groupJid === input.groupJid && request.shortCode === input.code
          ? request
          : undefined
      },
      async listJournal() {
        const steps: WhatsAppCommandJournalStep[] = [
          {
            documentId: BATCH_ID,
            documentKind: 'cte_batch',
            groupKey: 'g',
            id: crypto.randomUUID(),
            idempotencyKey: `whatsapp:${REQUEST_ID}:cte:g`,
            lastErrorCode: undefined,
            requestId: REQUEST_ID,
            status: 'issued',
          },
        ]
        return steps
      },
      async recordJournalStep(input) {
        journal.push(input)
      },
    },
    documents: {
      async readCteDocuments() {
        return CTES
      },
      async readNfseInvoices() {
        return []
      },
    },
    async findGroup() {
      order.push('findGroup')
      return group ?? null
    },
    logger: {
      error: (...args: unknown[]) => logs.push(args),
      info: (...args: unknown[]) => logs.push(args),
      warn: (...args: unknown[]) => logs.push(args),
    },
    async resolveActor() {
      order.push('resolveActor')
      if (options.actor === 'suspended') return null
      return buildActor(
        options.actor === 'no_billing' ? ALL.filter((p) => p !== 'billing.create') : ALL,
      )
    },
  }
  const useCase = createOfficeGroupBillingUseCase(deps)
  const bill = (overrides: Partial<OfficeGroupBillingInput> = {}) =>
    useCase({
      code: CODE,
      companyId: COMPANY_ID,
      dueDays: 15,
      groupJid: GROUP_JID,
      now: NOW,
      requesterPhone: REQUESTER_PHONE,
      ...overrides,
    })
  return {
    accepts,
    bill,
    billed,
    current: () => request,
    journal,
    logs,
    order,
  }
}

const expectKind = <K extends OfficeGroupBillingOutcome['kind']>(
  outcome: OfficeGroupBillingOutcome,
  kind: K,
): Extract<OfficeGroupBillingOutcome, { kind: K }> => {
  expect(outcome.kind).toBe(kind)
  return outcome as Extract<OfficeGroupBillingOutcome, { kind: K }>
}

describe('Spec 355 T4.3 — faturar <código> <dias> pelo grupo do escritório', () => {
  test('fatura UMA por tomador, só os autorizados do pedido, no vencimento escolhido e em nome do ator do pedido', async () => {
    const harness = buildHarness()

    const outcome = expectKind(await harness.bill({ dueDays: 15 }), 'billed')

    const dueDate = resolveDueDate({ days: 15, now: NOW })
    expect(dueDate).toBe('2026-12-26')
    expect(harness.billed).toEqual([
      {
        context: { companyId: COMPANY_ID, userId: RESPONSIBLE_ID },
        correlationId: expect.any(String),
        cteDocumentIds: [cteId(1), cteId(2)],
        dueDate,
        idempotencyKey: `whatsapp:${REQUEST_ID}:billing:${TAKER_A}`,
      },
      {
        context: { companyId: COMPANY_ID, userId: RESPONSIBLE_ID },
        correlationId: expect.any(String),
        cteDocumentIds: [cteId(3)],
        dueDate,
        idempotencyKey: `whatsapp:${REQUEST_ID}:billing:${TAKER_B}`,
      },
    ])
    expect(outcome.invoices).toEqual([
      { amountCents: 123425n, dueDate, number: '2000', takerName: 'Cliente 4455' },
      { amountCents: 61725n, dueDate, number: '2001', takerName: 'Cliente 7788' },
    ])
    expect(harness.accepts).toEqual([
      {
        companyId: COMPANY_ID,
        dueDate,
        groupJid: GROUP_JID,
        id: REQUEST_ID,
        now: NOW,
        phone: REQUESTER_PHONE,
      },
    ])
    expect(harness.current()).toMatchObject({ billingOfferStatus: 'accepted', dueDate })
  })

  test('a ordem: grupo, responsável com billing.create, código, quem pediu, oferta, responsável igual, UPDATE', async () => {
    const harness = buildHarness()

    await harness.bill()

    expect(harness.order).toEqual([
      'findGroup',
      'resolveActor',
      'findByShortCode',
      'acceptBillingOffer',
    ])
  })

  test('repetição: reexecuta com o vencimento JÁ gravado, ignora os dias novos, não duplica e responde "já faturado"', async () => {
    const harness = buildHarness()
    const first = expectKind(await harness.bill({ dueDays: 15 }), 'billed')
    const billedBefore = harness.billed.length

    const again = expectKind(await harness.bill({ dueDays: 30 }), 'already_billed')

    expect(harness.accepts).toHaveLength(1)
    expect(harness.billed.slice(billedBefore).map((call) => call.dueDate)).toEqual([
      '2026-12-26',
      '2026-12-26',
    ])
    expect(harness.billed.slice(billedBefore).map((call) => call.idempotencyKey)).toEqual(
      harness.billed.slice(0, billedBefore).map((call) => call.idempotencyKey),
    )
    expect(again.invoices).toEqual(first.invoices)
  })

  test('converge se o processo caiu entre gravar o vencimento e faturar: o pedido já está accepted', async () => {
    const harness = buildHarness({
      request: { billingOfferStatus: 'accepted', dueDate: '2026-12-26' },
    })

    const outcome = expectKind(await harness.bill({ dueDays: 7 }), 'already_billed')

    expect(harness.accepts).toEqual([])
    expect(outcome.invoices.map((invoice) => invoice.dueDate)).toEqual(['2026-12-26', '2026-12-26'])
    expect(harness.billed).toHaveLength(2)
  })

  test('outra pessoa não fatura: not_requester, a oferta e o pedido ficam intocados', async () => {
    const harness = buildHarness()

    expectKind(await harness.bill({ requesterPhone: OTHER_PHONE }), 'not_requester')

    expect(harness.accepts).toEqual([])
    expect(harness.billed).toEqual([])
    expect(harness.current()).toMatchObject({ billingOfferStatus: 'offered', dueDate: undefined })
  })

  test('oferta ausente, vencida, expirada ou recusada: offer_expired, sem faturar', async () => {
    const cases: Partial<WhatsAppCommandRequest>[] = [
      { billingOfferExpiresAt: undefined, billingOfferStatus: undefined },
      { billingOfferExpiresAt: new Date(NOW.getTime() - 1) },
      { billingOfferExpiresAt: NOW },
      { billingOfferStatus: 'expired' },
      { billingOfferStatus: 'declined' },
    ]
    for (const request of cases) {
      const harness = buildHarness({ request })
      expectKind(await harness.bill(), 'offer_expired')
      expect(harness.billed).toEqual([])
    }
  })

  test('responsável sem billing.create ou suspenso: no_billing_permission, nada é gravado', async () => {
    for (const actor of ['no_billing', 'suspended'] as const) {
      const harness = buildHarness({ actor })
      expectKind(await harness.bill(), 'no_billing_permission')
      expect(harness.order).toEqual(['findGroup', 'resolveActor'])
      expect(harness.billed).toEqual([])
      expect(harness.current()?.billingOfferStatus).toBe('offered')
    }
  })

  test('grupo ausente ou desligado: group_disabled antes de qualquer outra conferência', async () => {
    for (const group of [null, { enabled: false, responsibleUserId: RESPONSIBLE_ID }]) {
      const harness = buildHarness({ group })
      expectKind(await harness.bill(), 'group_disabled')
      expect(harness.order).toEqual(['findGroup'])
    }
  })

  test('código que não existe no grupo: code_not_found', async () => {
    const harness = buildHarness()

    expectKind(await harness.bill({ code: 'ZZZ9' }), 'code_not_found')
    expectKind(await buildHarness({ request: null }).bill(), 'code_not_found')
    expect(harness.billed).toEqual([])
  })

  test('responsável trocado desde o pedido: responsible_changed, sem gravar nada', async () => {
    const harness = buildHarness({ request: { actorUserId: OTHER_USER_ID } })

    expectKind(await harness.bill(), 'responsible_changed')

    expect(harness.accepts).toEqual([])
    expect(harness.billed).toEqual([])
  })

  test('precedência: sem permissão vence código; outra pessoa vence oferta vencida; oferta vence responsável trocado', async () => {
    expectKind(
      await buildHarness({ actor: 'no_billing' }).bill({ code: 'ZZZ9' }),
      'no_billing_permission',
    )
    expectKind(
      await buildHarness({ request: { billingOfferStatus: 'expired' } }).bill({
        requesterPhone: OTHER_PHONE,
      }),
      'not_requester',
    )
    expectKind(
      await buildHarness({
        request: { actorUserId: OTHER_USER_ID, billingOfferStatus: 'expired' },
      }).bill(),
      'offer_expired',
    )
  })

  test('perdeu a corrida do UPDATE: oferta ainda viva em outro estado vira offer_expired; já aceita pelo outro converge', async () => {
    const lost = buildHarness({ raceLost: true })
    expectKind(await lost.bill(), 'offer_expired')
    expect(lost.billed).toEqual([])

    // O vencedor aceitou entre a leitura e o UPDATE: o perdedor relê e segue como repetição, com o vencimento gravado.
    const winner = buildHarness()
    const results = await Promise.all([winner.bill({ dueDays: 7 }), winner.bill({ dueDays: 30 })])
    expect(results.map((result) => result.kind).toSorted()).toEqual(['already_billed', 'billed'])
    expect(new Set(winner.billed.map((call) => call.dueDate)).size).toBe(1)
  })

  test('um tomador falha, o outro fatura: partial, com o que saiu e quantos não', async () => {
    const harness = buildHarness({ billingFails: [TAKER_A] })

    const outcome = expectKind(await harness.bill(), 'partial')

    expect(outcome.failed).toBe(1)
    expect(outcome.invoices).toHaveLength(1)
    expect(outcome.invoices[0]?.amountCents).toBe(61725n)
    expect(harness.journal.map((step) => step['status']).toSorted()).toEqual(['created', 'failed'])
  })

  test('totalAmount fora do padrão (a fatura já gravada): não lança e vira failed tipado', async () => {
    const harness = buildHarness({ badAmount: [TAKER_A, TAKER_B] })

    const outcome = expectKind(await harness.bill(), 'failed')

    expect(outcome.failed).toBe(2)
  })

  test('um tomador com totalAmount ruim e o outro bom: partial com o que saiu e o ruim contado em failed', async () => {
    const harness = buildHarness({ badAmount: [TAKER_A] })

    const outcome = expectKind(await harness.bill(), 'partial')

    expect(outcome.failed).toBe(1)
    expect(outcome.invoices).toHaveLength(1)
  })

  test('todos falham: failed; repetir faturar tenta de novo com o mesmo vencimento', async () => {
    const harness = buildHarness({ billingFails: [TAKER_A, TAKER_B] })

    const outcome = expectKind(await harness.bill({ dueDays: 7 }), 'failed')
    expect(outcome.failed).toBe(2)

    const again = expectKind(await harness.bill({ dueDays: 30 }), 'failed')
    expect(again.failed).toBe(2)
    expect(harness.accepts).toHaveLength(1)
    expect(new Set(harness.billed.map((call) => call.dueDate))).toEqual(
      new Set([resolveDueDate({ days: 7, now: NOW })]),
    )
  })

  test('erro inesperado sobe (o despachante só loga o nome); o telefone não vai a nenhum log do caso de uso', async () => {
    const harness = buildHarness({ billingThrows: true })

    await expect(harness.bill()).rejects.toThrow()

    expect(JSON.stringify(harness.logs)).not.toContain(REQUESTER_PHONE)
    expect(JSON.stringify(harness.logs)).not.toContain(GROUP_JID)
  })

  test('o resultado e os logs nunca levam telefone, jid ou documento do tomador', async () => {
    const harness = buildHarness()

    const outcome = await harness.bill()

    const everything = JSON.stringify(outcome, (_key, value) =>
      typeof value === 'bigint' ? value.toString() : value,
    )
    for (const forbidden of [REQUESTER_PHONE, GROUP_JID, TAKER_A, TAKER_B]) {
      expect(everything).not.toContain(forbidden)
    }
    expect(JSON.stringify(harness.logs)).not.toContain(REQUESTER_PHONE)
    expect(JSON.stringify(harness.logs)).not.toContain(TAKER_A)
  })

  test('companyId vem do chamador já resolvido pelo grupo: todas as consultas usam o mesmo', async () => {
    const harness = buildHarness()

    await harness.bill()

    expect(harness.billed.every((call) => call.context.companyId === COMPANY_ID)).toBe(true)
    expect(harness.accepts).toEqual([expect.objectContaining({ companyId: COMPANY_ID })])
  })
})
