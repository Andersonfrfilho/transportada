/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T4.1 — a liquidação do pedido do grupo do escritório (D6, T3.1 item 4): nunca fatura, posta o resumo no grupo
 * e só oferece a fatura (24 h) com CT-e autorizado, grupo ativo e responsável com `billing.create`. O pedido `meta_direct`
 * segue exatamente como na 144. Fakes em tudo o que é banco; a integração prova o mesmo contra Postgres.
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
import { createConfirmDocumentSelectionUseCase } from '../../src/whatsapp-commands/application/confirm-document-selection.use-case.js'
import {
  billAuthorizedCtes,
  createSettleWhatsAppCommandUseCase,
  readSnapshot,
  type SettleWhatsAppCommandDependencies,
} from '../../src/whatsapp-commands/application/settle-whatsapp-command.use-case.js'
import type {
  WhatsAppCommandJournalStep,
  WhatsAppCommandRequest,
} from '../../src/whatsapp-commands/application/whatsapp-command.port.js'
import type { SettlementCteDocument } from '../../src/whatsapp-commands/application/whatsapp-command-settlement.port.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000003551'
const REQUEST_ID = '00000000-0000-4000-8000-000000003552'
const ACTOR_ID = '00000000-0000-4000-8000-000000003553'
const MEMBERSHIP_ID = '00000000-0000-4000-8000-000000003554'
const BATCH_ID = '00000000-0000-4000-8000-000000003555'
const PROFILE_ID = '00000000-0000-4000-8000-000000003556'
const GROUP_JID = '120363000000000355@g.us'
const PHONE = '5511911113550'
const TAKER = '44555666000109'
const SHORT_CODE = 'K7P3'
const DUE_DATE = '2026-09-27'
const NOW = new Date('2026-12-11T12:00:00.000Z')
const MINUTE_MS = 60_000
const HOUR_MS = 3_600_000
const ALL_PERMISSIONS: readonly CompanyPermission[] = ['billing.create', 'cte.manage', 'cte.submit']

const documentId = (index: number): string => `00000000-0000-4000-8000-00000000356${index}`
const cteId = (index: number): string => `00000000-0000-4000-8000-00000000357${index}`

const classification: readonly WhatsAppCommandClassificationEntry[] = [1, 2, 3].map((index) => ({
  classification: { output: 'cte' } as WhatsAppCommandClassificationEntry['classification'],
  documentId: documentId(index),
  profileId: PROFILE_ID,
  profileName: 'Perfil CT-e',
  takerTaxId: TAKER,
}))

const cte = (
  index: number,
  status: string,
  overrides: Partial<SettlementCteDocument> = {},
): SettlementCteDocument => ({
  cteDocumentId: status === 'authorized' ? cteId(index) : undefined,
  errorCause: undefined,
  errorCode: undefined,
  invoiceIdempotencyKey: undefined,
  nfeDocumentId: documentId(index),
  nfeNumber: String(1000 + index),
  status,
  ...overrides,
})

const AUTHORIZED_AND_REJECTED: readonly SettlementCteDocument[] = [
  cte(1, 'authorized'),
  cte(2, 'authorized'),
  cte(3, 'rejected', { errorCause: 'Duplicidade de CT-e', errorCode: '539' }),
]

type ScenarioOptions = {
  readonly actor?: 'active' | 'no_billing' | 'suspended'
  readonly confirmedMinutesAgo?: number
  readonly channel?: 'evolution_group' | 'meta_direct'
  readonly ctes?: readonly SettlementCteDocument[]
  readonly group?: 'disabled' | 'enabled' | 'missing'
  /** Usa o `resume` real do caso de uso de confirmação (com a regra de `requester` do canal), não o dublê. */
  readonly realResume?: boolean
  /** A leitura dos CT-e falha e o pedido já gastou as tentativas: a liquidação encerra por falha. */
  readonly exhaustedFailure?: boolean
  readonly status?: 'confirming' | 'dispatched'
  readonly withoutGroupPort?: boolean
}

function actorContext(permissions: readonly CompanyPermission[]) {
  return {
    identity: {
      channel: 'whatsapp' as const,
      companyIdClaim: COMPANY_ID,
      externalIdentityId: '',
      issuer: 'whatsapp',
      platformAdmin: false,
      serviceAccount: false,
      subject: '',
      userId: ACTOR_ID,
    },
    scope: {
      companyId: COMPANY_ID,
      kind: 'company' as const,
      membershipId: MEMBERSHIP_ID,
      permissions: new Set(permissions),
      roles: ['company-admin'],
      userId: ACTOR_ID,
    },
  } as unknown as AuthenticatedContext<CompanyContext>
}

function createScenario(options: ScenarioOptions = {}) {
  const group = options.channel === 'meta_direct'
  const request: WhatsAppCommandRequest = {
    actorUserId: ACTOR_ID,
    billingOfferExpiresAt: undefined,
    billingOfferStatus: undefined,
    channel: options.channel ?? 'evolution_group',
    classification,
    companyId: COMPANY_ID,
    confirmedAt: new Date(NOW.getTime() - (options.confirmedMinutesAgo ?? 30) * MINUTE_MS),
    dueDate: group ? DUE_DATE : undefined,
    expiresAt: new Date(NOW.getTime() - 60 * MINUTE_MS),
    groupJid: group ? undefined : GROUP_JID,
    groupingMode: undefined,
    id: REQUEST_ID,
    kind: 'document_issuance',
    lastErrorCode: undefined,
    membershipId: MEMBERSHIP_ID,
    period: undefined,
    previewSha256: 'a'.repeat(64),
    requesterPhone: group ? undefined : PHONE,
    selection: classification.map((entry) => entry.documentId),
    settledAt: undefined,
    settlementAttempts: options.exhaustedFailure === true ? 4 : 0,
    settlementOutcome: undefined,
    shortCode: group ? undefined : SHORT_CODE,
    status: options.status ?? 'dispatched',
  }
  const billed: CreateBillingInvoiceInput[] = []
  const settled: Record<string, unknown>[] = []
  const logs: unknown[] = []
  const deferred: unknown[] = []
  const journal: readonly WhatsAppCommandJournalStep[] = [
    {
      documentId: BATCH_ID,
      documentKind: 'cte_batch',
      groupKey: PROFILE_ID,
      id: crypto.randomUUID(),
      idempotencyKey: `whatsapp:${REQUEST_ID}:cte_batch:group`,
      lastErrorCode: undefined,
      requestId: REQUEST_ID,
      status: 'issued',
    },
  ]
  const groupLookups: unknown[] = []

  const deps: SettleWhatsAppCommandDependencies = {
    authorization: new AuthorizationService(),
    billing: {
      async create(input) {
        billed.push(input)
        return { id: `invoice-${billed.length}` }
      },
    },
    clock: () => NOW,
    commands: {
      async abandonSettlement() {
        return true
      },
      async deferSettlement(input) {
        deferred.push(input)
        return true
      },
      async findById() {
        return request
      },
      async listJournal() {
        return journal
      },
      async markSettled(input) {
        settled.push(input)
        return true
      },
      async recordJournalStep() {},
    },
    documents: {
      async readCteDocuments() {
        if (options.exhaustedFailure === true) throw new Error('boom')
        return options.ctes ?? AUTHORIZED_AND_REJECTED
      },
      async readNfseInvoices() {
        return []
      },
    },
    logger: {
      error: (...args: unknown[]) => logs.push(args),
      info: (...args: unknown[]) => logs.push(args),
      warn: (...args: unknown[]) => logs.push(args),
    },
    ...(options.withoutGroupPort === true
      ? {}
      : {
          officeGroups: {
            async findOfficeGroup(input: { companyId: string; groupJid: string }) {
              groupLookups.push(input)
              if (options.group === 'missing') return null
              return { enabled: options.group !== 'disabled' }
            },
          },
        }),
    async resolveActor() {
      if (options.actor === 'suspended') return null
      return actorContext(
        options.actor === 'no_billing'
          ? ALL_PERMISSIONS.filter((permission) => permission !== 'billing.create')
          : ALL_PERMISSIONS,
      )
    },
    async resume(input) {
      if (options.realResume !== true) return { failures: [], issued: 1, kind: 'dispatched' }
      return realConfirmation.resume(input)
    },
  }
  const authorization = deps.authorization
  const realConfirmation = createConfirmDocumentSelectionUseCase({
    authorization,
    clock: deps.clock,
    commands: {
      ...deps.commands,
      async markDispatched() {},
      async markJournalStep() {},
    },
  } as unknown as Parameters<typeof createConfirmDocumentSelectionUseCase>[0])
  return {
    billed,
    deferred,
    deps,
    groupLookups,
    logs,
    settle: createSettleWhatsAppCommandUseCase(deps),
    settled,
  }
}

const settleInput = { companyId: COMPANY_ID, correlationId: 'corr-t41', requestId: REQUEST_ID }

async function settleSettled(scenario: ReturnType<typeof createScenario>) {
  const outcome = await scenario.settle(settleInput)
  if (outcome.kind !== 'settled') throw new Error(`esperava settled, veio ${outcome.kind}`)
  return outcome
}

describe('liquidação do pedido do grupo do escritório (spec 355 T4.1)', () => {
  test('com CT-e autorizado, grupo ativo e responsável que fatura: liquida SEM faturar e oferece por 24 h no mesmo UPDATE', async () => {
    const scenario = createScenario()

    const outcome = await settleSettled(scenario)

    expect(scenario.billed).toEqual([])
    expect(scenario.settled).toHaveLength(1)
    expect(scenario.settled[0]).toMatchObject({
      billingOffer: { expiresAt: new Date(NOW.getTime() + 24 * HOUR_MS) },
      outcome: 'settled',
      settlementOutcome: 'completed',
    })
    expect(outcome.billingOffer).toEqual({ count: 2, shortCode: SHORT_CODE })
    expect(outcome.delivery).toEqual({ group: GROUP_JID })
    // O texto Meta pessoal fica ausente: um worker antigo não pode mandar o resumo do grupo ao chat do responsável.
    expect(outcome.message).toBeUndefined()
    expect(outcome.groupMessage?.mentionRequester).toBe(true)
    expect(outcome.groupMessage?.text).toContain('2 autorizados')
    expect(outcome.groupMessage?.text).toContain('1 rejeitado')
    expect(outcome.groupMessage?.text).toContain('1003')
    expect(outcome.groupMessage?.text).toContain('539')
    expect(outcome.groupMessage?.text).toContain(`faturar ${SHORT_CODE}`)
  })

  test('o resumo e o log nunca carregam o telefone nem o jid do grupo', async () => {
    const scenario = createScenario()

    const outcome = await settleSettled(scenario)

    expect(outcome.groupMessage?.text).not.toContain(PHONE)
    expect(outcome.groupMessage?.text).not.toContain('@g.us')
    expect(JSON.stringify(scenario.logs)).not.toContain(PHONE)
    expect(JSON.stringify(scenario.logs)).not.toContain(GROUP_JID)
    expect(JSON.stringify(scenario.logs)).not.toContain('1003')
  })

  test('sem CT-e autorizado: liquida sem oferta e o resumo não manda faturar', async () => {
    const scenario = createScenario({
      ctes: [
        cte(1, 'rejected', { errorCause: 'Duplicidade de CT-e', errorCode: '539' }),
        cte(2, 'rejected'),
        cte(3, 'rejected'),
      ],
    })

    const outcome = await settleSettled(scenario)

    expect(scenario.billed).toEqual([])
    expect(scenario.settled[0]).not.toHaveProperty('billingOffer')
    expect(outcome.billingOffer).toBeUndefined()
    expect(outcome.delivery).toEqual({ group: GROUP_JID })
    expect(outcome.groupMessage?.text).not.toContain('faturar ')
  })

  test('CT-e pendente depois das 2 horas entra como pendente no resumo e o desfecho é timed_out', async () => {
    const scenario = createScenario({
      confirmedMinutesAgo: 180,
      ctes: [cte(1, 'authorized'), cte(2, 'pending'), cte(3, 'pending')],
    })
    const outcome = await settleSettled(scenario)

    expect(outcome.settlementOutcome).toBe('timed_out')
    expect(outcome.status).toBe('settled_partial')
    expect(outcome.groupMessage?.text).toContain('2 pendentes')
    expect(outcome.billingOffer).toEqual({ count: 1, shortCode: SHORT_CODE })
  })

  test('grupo desligado: liquida e grava, sem oferta e sem enviar (delivery none)', async () => {
    const scenario = createScenario({ group: 'disabled' })

    const outcome = await settleSettled(scenario)

    expect(scenario.billed).toEqual([])
    expect(scenario.settled[0]).not.toHaveProperty('billingOffer')
    expect(outcome.billingOffer).toBeUndefined()
    expect(outcome.delivery).toBe('none')
    expect(outcome.groupMessage).toBeUndefined()
    expect(outcome.message).toBeUndefined()
  })

  test('grupo removido (ou nenhum leitor de grupo ligado): o mesmo, delivery none', async () => {
    for (const options of [{ group: 'missing' as const }, { withoutGroupPort: true }]) {
      const scenario = createScenario(options)

      const outcome = await settleSettled(scenario)

      expect(scenario.billed).toEqual([])
      expect(scenario.settled[0]).not.toHaveProperty('billingOffer')
      expect(outcome.delivery).toBe('none')
      expect(outcome.groupMessage).toBeUndefined()
    }
  })

  test('responsável sem billing.create: liquida, sem oferta, e o resumo diz que a fatura é pelo painel', async () => {
    const scenario = createScenario({ actor: 'no_billing' })

    const outcome = await settleSettled(scenario)

    expect(scenario.billed).toEqual([])
    expect(scenario.settled[0]).not.toHaveProperty('billingOffer')
    expect(outcome.billingOffer).toBeUndefined()
    expect(outcome.settlementOutcome).toBe('completed')
    expect(outcome.delivery).toEqual({ group: GROUP_JID })
    expect(outcome.groupMessage?.text).toContain('painel')
    expect(outcome.groupMessage?.text).not.toContain('faturar ')
  })

  test('responsável suspenso: liquida como actor_not_authorized, sem oferta e sem nada para o grupo', async () => {
    const scenario = createScenario({ actor: 'suspended' })

    const outcome = await settleSettled(scenario)

    expect(scenario.billed).toEqual([])
    expect(scenario.settled[0]).toMatchObject({ settlementOutcome: 'actor_not_authorized' })
    expect(scenario.settled[0]).not.toHaveProperty('billingOffer')
    expect(outcome.delivery).toBe('none')
    expect(outcome.groupMessage).toBeUndefined()
    expect(outcome.message).toBeUndefined()
  })

  test('nunca cai no recuo de WHATSAPP_COMMAND_DUE_DATE_MISSING: pedido do grupo sem vencimento liquida de primeira', async () => {
    const scenario = createScenario()

    await settleSettled(scenario)

    expect(scenario.deferred).toEqual([])
  })
})

describe('retomada do pedido do grupo parado em confirming (spec 355, revisão final item 1)', () => {
  test('com o resume REAL, o pedido evolution_group retoma como dispatched (o requester sai do próprio pedido)', async () => {
    const scenario = createScenario({ realResume: true, status: 'confirming' })

    const outcome = await scenario.settle(settleInput)

    expect(outcome).toEqual({ kind: 'resumed', result: 'dispatched' })
  })
})

describe('falha de liquidação do pedido do grupo (spec 355, revisão final item 3)', () => {
  test('esgotadas as tentativas, o pedido do grupo encerra sem mensagem e sem entrega (nunca no chat Meta do responsável)', async () => {
    const scenario = createScenario({ exhaustedFailure: true })

    const outcome = await settleSettled(scenario)

    expect(outcome.settlementOutcome).toBe('settlement_failed')
    expect(outcome.delivery).toBe('none')
    expect(outcome.message).toBeUndefined()
  })

  test('o pedido meta_direct segue com a mensagem de falha', async () => {
    const scenario = createScenario({ channel: 'meta_direct', exhaustedFailure: true })

    const outcome = await settleSettled(scenario)

    expect(outcome.settlementOutcome).toBe('settlement_failed')
    expect(outcome.message).toBeDefined()
  })
})

describe('liquidação meta_direct segue como na 144 (spec 355 T4.1)', () => {
  test('fatura com o vencimento do pedido, devolve message e nenhum campo do grupo', async () => {
    const scenario = createScenario({ channel: 'meta_direct' })

    const outcome = await settleSettled(scenario)

    expect(scenario.billed).toHaveLength(1)
    expect(scenario.billed[0]).toMatchObject({ dueDate: DUE_DATE })
    expect(scenario.settled[0]).not.toHaveProperty('billingOffer')
    expect(scenario.groupLookups).toEqual([])
    expect(outcome.message).toContain('CT-e autorizados')
    expect(outcome.delivery).toBeUndefined()
    expect(outcome.groupMessage).toBeUndefined()
    expect(outcome.billingOffer).toBeUndefined()
  })
})

describe('o que a T4.3 reaproveita da liquidação (spec 355 T4.1)', () => {
  test('billAuthorizedCtes recebe o vencimento como parâmetro e fatura uma vez por tomador', async () => {
    const scenario = createScenario()
    const request = await scenario.deps.commands.findById({ companyId: COMPANY_ID, id: REQUEST_ID })
    if (request === undefined) throw new Error('pedido ausente')
    const snapshot = await readSnapshot(scenario.deps, request)

    const billing = await billAuthorizedCtes(scenario.deps, {
      correlationId: 'corr-t43',
      dueDate: '2026-12-31',
      request,
      snapshot,
    })

    expect(scenario.billed).toHaveLength(1)
    expect(scenario.billed[0]).toMatchObject({
      cteDocumentIds: [cteId(1), cteId(2)],
      dueDate: '2026-12-31',
      idempotencyKey: `whatsapp:${REQUEST_ID}:billing:${TAKER}`,
    })
    expect(billing.invoices).toEqual([{ count: 2, takerTaxId: TAKER }])
  })

  test('sem vencimento, billAuthorizedCtes lança WHATSAPP_COMMAND_DUE_DATE_MISSING como antes', async () => {
    const scenario = createScenario()
    const request = await scenario.deps.commands.findById({ companyId: COMPANY_ID, id: REQUEST_ID })
    if (request === undefined) throw new Error('pedido ausente')
    const snapshot = await readSnapshot(scenario.deps, request)

    await expect(
      billAuthorizedCtes(scenario.deps, {
        correlationId: 'corr-t43',
        dueDate: undefined,
        request,
        snapshot,
      }),
    ).rejects.toThrow('WHATSAPP_COMMAND_DUE_DATE_MISSING')
    expect(scenario.billed).toEqual([])
  })
})
