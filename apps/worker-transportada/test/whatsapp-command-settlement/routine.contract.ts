/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 144 T014 — a rotina `whatsapp.command.settle`. Ela não fatura nem decide: varre, chama a API
 * com o veredito como dica, e entrega o resumo que a API devolveu ao número de quem confirmou.
 */
import { describe, expect, test } from 'bun:test'

import type { JobRoutineContext } from '../../src/job-run/application/job-routine.port.js'
import { createWhatsAppCommandSettlementRoutine } from '../../src/whatsapp-command-settlement/application/whatsapp-command-settlement.routine.js'
import type {
  SettlementCandidate,
  SettlementApiResult,
} from '../../src/whatsapp-command-settlement/application/whatsapp-command-settlement.port.js'

const NOW = new Date('2026-09-12T12:00:00.000Z')
const MINUTE_MS = 60_000
const COMPANY_A = '00000000-0000-4000-8000-000000001701'
const COMPANY_B = '00000000-0000-4000-8000-000000001702'
const ACTOR = '00000000-0000-4000-8000-000000001703'
const PHONE = '5516999991234'
const SUMMARY = 'Resultado do pedido 00000000:\n❌ NF-e 1201: 539 — Rejeicao: Duplicidade'

const minutesAgo = (minutes: number): Date => new Date(NOW.getTime() - minutes * MINUTE_MS)

function candidate(id: string, overrides: Partial<SettlementCandidate> = {}): SettlementCandidate {
  return {
    actorUserId: ACTOR,
    companyId: COMPANY_A,
    confirmedAt: minutesAgo(30),
    documents: ['success'],
    id,
    status: 'dispatched',
    ...overrides,
  }
}

function context(overrides: Partial<JobRoutineContext> = {}): JobRoutineContext {
  return {
    correlationId: 'corr-t014-routine',
    executionId: '00000000-0000-4000-8000-000000001799',
    isStopRequested: () => false,
    job: 'whatsapp.command.settle',
    origin: 'schedule',
    ...overrides,
  }
}

function createScenario(options: {
  readonly apiFailsFor?: readonly string[]
  readonly candidates: readonly SettlementCandidate[]
  readonly expireFailsFor?: readonly string[]
  readonly expiredCompanies?: readonly string[]
  readonly phone?: string | undefined
  readonly recipients?: (input: {
    readonly userId: string
    readonly verifiedSince: Date
  }) => Promise<string | undefined>
  readonly groupSendFails?: boolean
  readonly result?: SettlementApiResult
  readonly sendFails?: boolean
}) {
  const calls: Record<string, string>[] = []
  const expireCalls: Record<string, string>[] = []
  const expiryListed: Date[] = []
  const listed: Record<string, unknown>[] = []
  const sent: Record<string, string>[] = []
  const groupSent: Record<string, string>[] = []
  const logs: unknown[] = []
  const routine = createWhatsAppCommandSettlementRoutine({
    api: {
      async settle(input) {
        calls.push(input)
        if (options.apiFailsFor?.includes(input.requestId)) throw new Error('api_down:503')
        return options.result ?? { message: undefined, outcome: 'waiting' }
      },
      async expireBillingOffers(input) {
        expireCalls.push(input)
        if (options.expireFailsFor?.includes(input.companyId)) throw new Error('api_down:503')
        return { expired: 2 }
      },
    },
    candidates: {
      async listCandidates(input) {
        listed.push(input)
        return options.candidates
      },
      async listCompaniesWithExpiredOffers(input) {
        expiryListed.push(input.now)
        return options.expiredCompanies ?? []
      },
    },
    logger: {
      error: (...args: unknown[]) => logs.push(args),
      info: (...args: unknown[]) => logs.push(args),
      warn: (...args: unknown[]) => logs.push(args),
    },
    groupSender: {
      async sendText(input) {
        groupSent.push(input)
        if (options.groupSendFails === true) {
          throw new Error(`Evolution send failed 120363025555555555@g.us ${PHONE}`)
        }
      },
    },
    now: () => NOW,
    recipients: {
      async findVerifiedPhone(input) {
        if (options.recipients !== undefined) return options.recipients(input)
        return 'phone' in options ? options.phone : PHONE
      },
    },
    sender: {
      async sendText(input) {
        sent.push(input)
        if (options.sendFails === true) throw new Error('(#131047) Re-engagement message')
      },
    },
  })
  return { calls, expireCalls, expiryListed, groupSent, listed, logs, routine, sent }
}

describe('rotina whatsapp.command.settle (spec 144 T014)', () => {
  test('pede à fonte os dispatched e os confirming parados antes de quinze minutos', async () => {
    const scenario = createScenario({ candidates: [] })
    await scenario.routine.run(context())
    expect(scenario.listed).toEqual([
      { limit: 200, now: NOW, stuckConfirmingBefore: minutesAgo(15) },
    ])
  })

  test('chama a API só com os pedidos a liquidar ou retomar, cada um na sua empresa', async () => {
    const scenario = createScenario({
      candidates: [
        candidate('final', { documents: ['success', 'failure'] }),
        candidate('pending-fresh', { documents: ['success', 'pending'] }),
        candidate('pending-old', {
          companyId: COMPANY_B,
          confirmedAt: minutesAgo(121),
          documents: ['pending'],
        }),
        candidate('stuck', { confirmedAt: minutesAgo(20), documents: [], status: 'confirming' }),
        candidate('confirming-fresh', {
          confirmedAt: minutesAgo(2),
          documents: [],
          status: 'confirming',
        }),
      ],
    })

    const result = await scenario.routine.run(context())

    expect(scenario.calls).toEqual([
      { companyId: COMPANY_A, hint: 'settle', requestId: 'final' },
      { companyId: COMPANY_B, hint: 'settle_partial', requestId: 'pending-old' },
      { companyId: COMPANY_A, hint: 'resume', requestId: 'stuck' },
    ])
    expect(result).toEqual({
      counters: {
        candidates: 5,
        failed: 0,
        offersExpired: 0,
        requested: 3,
        summariesSent: 0,
        summariesUndelivered: 0,
        summariesWithoutPhone: 0,
        waiting: 2,
      },
      outcome: 'succeeded',
    })
  })

  test('o resumo que a API devolveu vai ao número verificado de quem confirmou', async () => {
    const scenario = createScenario({
      candidates: [candidate('final')],
      result: { message: SUMMARY, outcome: 'settled' },
    })

    const result = await scenario.routine.run(context())

    expect(scenario.sent).toEqual([{ body: SUMMARY, companyId: COMPANY_A, to: PHONE }])
    expect(result.counters.summariesSent).toBe(1)
  })

  test('sem número vinculado o resumo não sai, e a liquidação já está feita', async () => {
    const scenario = createScenario({
      candidates: [candidate('final')],
      phone: undefined,
      result: { message: SUMMARY, outcome: 'settled' },
    })

    const result = await scenario.routine.run(context())

    expect(scenario.sent).toEqual([])
    expect(result.counters.summariesWithoutPhone).toBe(1)
    expect(result.outcome).toBe('succeeded')
  })

  /** T014b (M2): o número tem de ter sido verificado há no máximo 90 dias (spec 144 D1). */
  test('pede o número verificado dentro da validade de 90 dias', async () => {
    const asked: unknown[] = []
    const scenario = createScenario({
      candidates: [candidate('final')],
      recipients: async (input) => {
        asked.push(input)
        return PHONE
      },
      result: { message: SUMMARY, outcome: 'settled' },
    })

    await scenario.routine.run(context())

    expect(asked).toEqual([
      { userId: ACTOR, verifiedSince: new Date(NOW.getTime() - 90 * 86_400_000) },
    ])
  })

  test('número com verificação vencida: o resumo não sai, conta, e o log não leva o telefone', async () => {
    const verifiedAt = new Date(NOW.getTime() - 91 * 86_400_000)
    const scenario = createScenario({
      candidates: [candidate('final')],
      recipients: async (input) => (verifiedAt >= input.verifiedSince ? PHONE : undefined),
      result: { message: SUMMARY, outcome: 'settled' },
    })

    const result = await scenario.routine.run(context())

    expect(scenario.sent).toEqual([])
    expect(result.counters.summariesWithoutPhone).toBe(1)
    const logged = JSON.stringify(scenario.logs)
    expect(logged).toContain('whatsapp_command_settlement_summary_without_phone')
    expect(logged).not.toContain(PHONE)
    expect(logged).not.toContain(SUMMARY)
  })

  test('a API sem resumo (ator sem acesso): nada é enviado e o número nem é procurado', async () => {
    let asked = 0
    const scenario = createScenario({
      candidates: [candidate('final')],
      recipients: async () => {
        asked += 1
        return PHONE
      },
      result: { message: undefined, outcome: 'settled' },
    })

    const result = await scenario.routine.run(context())

    expect(scenario.sent).toEqual([])
    expect(asked).toBe(0)
    expect(result.counters.summariesWithoutPhone).toBe(0)
  })

  /** Janela de 24 h fechada: não se força template, fica registrado e a rotina segue. */
  test('a Meta recusando o texto livre não derruba a rotina nem vira falha do ciclo', async () => {
    const scenario = createScenario({
      candidates: [candidate('first'), candidate('second')],
      result: { message: SUMMARY, outcome: 'settled' },
      sendFails: true,
    })

    const result = await scenario.routine.run(context())

    expect(scenario.calls).toHaveLength(2)
    expect(result.counters.summariesUndelivered).toBe(2)
    expect(result.outcome).toBe('succeeded')
  })

  test('API fora do ar num pedido não impede os outros; o ciclo fecha com a falha nomeada', async () => {
    const scenario = createScenario({
      apiFailsFor: ['first'],
      candidates: [candidate('first'), candidate('second')],
    })

    const result = await scenario.routine.run(context())

    expect(scenario.calls.map((call) => call.requestId)).toEqual(['first', 'second'])
    expect(result.counters.failed).toBe(1)
    expect(result.outcome).toBe('settlement_request_failed')
  })

  test('parada pedida é lida entre pedidos: o que já foi chamado fica, o resto espera', async () => {
    let calls = 0
    const scenario = createScenario({ candidates: [candidate('first'), candidate('second')] })
    await scenario.routine.run(
      context({
        isStopRequested: () => {
          calls += 1
          return calls > 1
        },
      }),
    )
    expect(scenario.calls.map((call) => call.requestId)).toEqual(['first'])
  })

  test('o log nunca carrega o resumo, o telefone nem o motivo da Meta', async () => {
    const scenario = createScenario({
      candidates: [candidate('final')],
      result: { message: SUMMARY, outcome: 'settled' },
      sendFails: true,
    })

    await scenario.routine.run(context())

    const logged = JSON.stringify(scenario.logs)
    expect(scenario.logs.length).toBeGreaterThan(0)
    for (const secret of [SUMMARY, PHONE, '1201', 'Re-engagement']) {
      expect(logged).not.toContain(secret)
    }
  })
})

/** Spec 355 T4.2b — o resumo do pedido do grupo do escritório vai ao grupo, nunca ao chat Meta do responsável. */
describe('entrega do resumo conforme a rota de liquidação (spec 355 T4.2b)', () => {
  const GROUP_JID = '120363025555555555@g.us'
  const GROUP_TEXT = 'Pedido AB3K: 2 CT-e autorizados. Para faturar: faturar AB3K 15'
  const groupResult = (overrides: Partial<SettlementApiResult> = {}): SettlementApiResult => ({
    delivery: { group: GROUP_JID },
    groupMessage: { mentionRequester: true, text: GROUP_TEXT },
    message: undefined,
    outcome: 'settled',
    ...overrides,
  })

  test('delivery { group }: uma mensagem ao @g.us pelo sender do grupo, na empresa do pedido, e nada à Meta', async () => {
    const scenario = createScenario({ candidates: [candidate('final')], result: groupResult() })

    const result = await scenario.routine.run(context())

    expect(scenario.groupSent).toEqual([
      { body: GROUP_TEXT, companyId: COMPANY_A, number: GROUP_JID },
    ])
    expect(scenario.sent).toEqual([])
    expect(result.counters.summariesSent).toBe(1)
  })

  test('o grupo não consulta o telefone vinculado do responsável', async () => {
    let asked = 0
    const scenario = createScenario({
      candidates: [candidate('final')],
      recipients: async () => {
        asked += 1
        return PHONE
      },
      result: groupResult(),
    })

    await scenario.routine.run(context())

    expect(asked).toBe(0)
  })

  test('delivery { group } com mensagem da Meta no corpo (API antiga): só o grupo recebe', async () => {
    const scenario = createScenario({
      candidates: [candidate('final')],
      result: groupResult({ message: SUMMARY }),
    })

    await scenario.routine.run(context())

    expect(scenario.groupSent).toHaveLength(1)
    expect(scenario.sent).toEqual([])
  })

  test("delivery 'none': nada é enviado, em canal nenhum, e o número nem é procurado", async () => {
    let asked = 0
    const scenario = createScenario({
      candidates: [candidate('final')],
      recipients: async () => {
        asked += 1
        return PHONE
      },
      result: { delivery: 'none', message: SUMMARY, outcome: 'settled' },
    })

    const result = await scenario.routine.run(context())

    expect(scenario.sent).toEqual([])
    expect(scenario.groupSent).toEqual([])
    expect(asked).toBe(0)
    expect(result.counters.summariesSent).toBe(0)
    expect(result.counters.summariesWithoutPhone).toBe(0)
    expect(result.outcome).toBe('succeeded')
  })

  test("delivery 'actor_meta' segue como antes: Meta ao número verificado, grupo intocado", async () => {
    const scenario = createScenario({
      candidates: [candidate('final')],
      result: { delivery: 'actor_meta', message: SUMMARY, outcome: 'settled' },
    })

    await scenario.routine.run(context())

    expect(scenario.sent).toEqual([{ body: SUMMARY, companyId: COMPANY_A, to: PHONE }])
    expect(scenario.groupSent).toEqual([])
  })

  test('delivery { group } sem groupMessage: não envia a lugar nenhum, nem cai para a Meta', async () => {
    const scenario = createScenario({
      candidates: [candidate('final')],
      result: groupResult({ groupMessage: undefined, message: SUMMARY }),
    })

    const result = await scenario.routine.run(context())

    expect(scenario.groupSent).toEqual([])
    expect(scenario.sent).toEqual([])
    expect(result.outcome).toBe('succeeded')
  })

  test('destino que não é um grupo (@g.us) não recebe nada: nem o sender do grupo, nem a Meta', async () => {
    const scenario = createScenario({
      candidates: [candidate('final')],
      result: groupResult({ delivery: { group: `${PHONE}@s.whatsapp.net` } }),
    })

    const result = await scenario.routine.run(context())

    expect(scenario.groupSent).toEqual([])
    expect(scenario.sent).toEqual([])
    expect(result.counters.summariesUndelivered).toBe(1)
  })

  test('falha do envio ao grupo: conta, não cai para a Meta, não derruba o ciclo e os outros pedidos seguem', async () => {
    const scenario = createScenario({
      candidates: [candidate('first'), candidate('second')],
      groupSendFails: true,
      result: groupResult(),
    })

    const result = await scenario.routine.run(context())

    expect(scenario.calls).toHaveLength(2)
    expect(scenario.groupSent).toHaveLength(2)
    expect(scenario.sent).toEqual([])
    expect(result.counters.summariesUndelivered).toBe(2)
    expect(result.outcome).toBe('succeeded')
  })

  test('o log do grupo leva só ids e o nome do erro: nunca texto, telefone, jid nem a mensagem do provedor', async () => {
    const scenario = createScenario({
      candidates: [candidate('final')],
      groupSendFails: true,
      result: groupResult(),
    })

    await scenario.routine.run(context())

    const logged = JSON.stringify(scenario.logs)
    expect(logged).toContain('whatsapp_command_settlement_group_summary_undelivered')
    expect(logged).toContain('"reason":"Error"')
    for (const secret of [
      GROUP_TEXT,
      PHONE,
      GROUP_JID,
      '120363025555555555',
      'Evolution send failed',
    ]) {
      expect(logged).not.toContain(secret)
    }
  })
})

/** Spec 355 T4.4 — a oferta de fatura vencida vira `expired` na mesma varredura, sem mensagem no grupo. */
describe('expirar ofertas de fatura vencidas (spec 355 T4.4)', () => {
  test('pede à fonte as empresas com oferta vencida agora e chama a API uma vez por empresa', async () => {
    const scenario = createScenario({
      candidates: [],
      expiredCompanies: [COMPANY_A, COMPANY_B],
    })

    const result = await scenario.routine.run(context())

    expect(scenario.expiryListed).toEqual([NOW])
    expect(scenario.expireCalls).toEqual([{ companyId: COMPANY_A }, { companyId: COMPANY_B }])
    expect(result.counters.offersExpired).toBe(4)
    expect(result.outcome).toBe('succeeded')
  })

  test('sem oferta vencida a API de expirar nem é chamada', async () => {
    const scenario = createScenario({ candidates: [] })

    const result = await scenario.routine.run(context())

    expect(scenario.expireCalls).toEqual([])
    expect(result.counters.offersExpired).toBe(0)
  })

  test('expirar não manda mensagem a ninguém, em canal nenhum', async () => {
    const scenario = createScenario({ candidates: [], expiredCompanies: [COMPANY_A] })

    await scenario.routine.run(context())

    expect(scenario.sent).toEqual([])
    expect(scenario.groupSent).toEqual([])
  })

  test('uma empresa falhando não impede as outras; o ciclo fecha com a falha nomeada', async () => {
    const scenario = createScenario({
      candidates: [],
      expireFailsFor: [COMPANY_A],
      expiredCompanies: [COMPANY_A, COMPANY_B],
    })

    const result = await scenario.routine.run(context())

    expect(scenario.expireCalls).toEqual([{ companyId: COMPANY_A }, { companyId: COMPANY_B }])
    expect(result.counters.failed).toBe(1)
    expect(result.counters.offersExpired).toBe(2)
    expect(result.outcome).toBe('settlement_request_failed')
  })

  test('parada pedida antes: não expira nada neste ciclo', async () => {
    const scenario = createScenario({ candidates: [], expiredCompanies: [COMPANY_A] })

    await scenario.routine.run(context({ isStopRequested: () => true }))

    expect(scenario.expireCalls).toEqual([])
  })

  test('liquidar e expirar convivem: a liquidação roda e a expiração vem depois', async () => {
    const scenario = createScenario({
      candidates: [candidate('final')],
      expiredCompanies: [COMPANY_B],
    })

    await scenario.routine.run(context())

    expect(scenario.calls.map((call) => call.requestId)).toEqual(['final'])
    expect(scenario.expireCalls).toEqual([{ companyId: COMPANY_B }])
  })

  test('o log da expiração leva só ids: nunca telefone, jid nem texto', async () => {
    const scenario = createScenario({
      candidates: [],
      expireFailsFor: [COMPANY_A],
      expiredCompanies: [COMPANY_A],
    })

    await scenario.routine.run(context())

    const logged = JSON.stringify(scenario.logs)
    expect(logged).toContain('whatsapp_command_offer_expiry_failed')
    expect(logged).toContain(COMPANY_A)
    for (const secret of [PHONE, '@g.us', SUMMARY]) expect(logged).not.toContain(secret)
  })
})
