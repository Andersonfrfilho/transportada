/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.6 (D2–D4): o `sim <código>` do grupo do escritório. A ordem das conferências é a do architect —
 * grupo ligado, responsável válido, código, quem pediu, prévia viva, responsável igual — e só depois a 144 confirma.
 * O resultado é tipado (os textos são da T3.7) e o telefone nunca aparece nele.
 */
import { describe, expect, test } from 'bun:test'

import { AuthorizationService } from '../../src/identity/application/authorization.service.js'
import type { CompanyPermission } from '../../src/identity/domain/authorization.policy.js'
import type {
  AuthenticatedContext,
  CompanyContext,
} from '../../src/identity/domain/tenant-context.js'
import type {
  ConfirmDocumentSelectionInput,
  ConfirmDocumentSelectionOutcome,
} from '../../src/whatsapp-commands/application/confirm-document-selection.use-case.js'
import {
  createOfficeGroupConfirmUseCase,
  type OfficeGroupConfirmOutcome,
  type OfficeGroupConfirmDependencies,
} from '../../src/whatsapp-commands/application/office-group-confirm.use-case.js'
import type { WhatsAppCommandRequest } from '../../src/whatsapp-commands/application/whatsapp-command.port.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000003601'
const RESPONSIBLE_ID = '00000000-0000-4000-8000-000000003602'
const OTHER_USER_ID = '00000000-0000-4000-8000-000000003603'
const REQUEST_ID = '00000000-0000-4000-8000-000000003604'
const GROUP_JID = '120363000000000001@g.us'
const OTHER_GROUP_JID = '120363000000000002@g.us'
const REQUESTER_PHONE = '5511987654321'
const OTHER_PHONE = '5511911110002'
const CODE = 'K7M2'
const NOW = new Date('2026-12-11T15:00:00.000Z')
const ISSUER: readonly CompanyPermission[] = ['cte.manage', 'cte.submit']

function buildActor(
  permissions: readonly CompanyPermission[],
): AuthenticatedContext<CompanyContext> {
  return {
    identity: {
      channel: 'whatsapp',
      companyIdClaim: COMPANY_ID,
      externalIdentityId: 'external',
      issuer: 'https://keycloak.example/realms/transportada',
      platformAdmin: false,
      serviceAccount: false,
      subject: 'subject',
      userId: RESPONSIBLE_ID,
    },
    scope: {
      companyId: COMPANY_ID,
      kind: 'company',
      membershipId: '00000000-0000-4000-8000-000000003605',
      permissions: new Set(permissions),
      roles: ['operator'],
      userId: RESPONSIBLE_ID,
    },
  }
}

function buildRequest(overrides: Partial<WhatsAppCommandRequest> = {}): WhatsAppCommandRequest {
  return {
    actorUserId: RESPONSIBLE_ID,
    billingOfferExpiresAt: undefined,
    billingOfferStatus: undefined,
    channel: 'evolution_group',
    classification: [],
    companyId: COMPANY_ID,
    confirmedAt: undefined,
    dueDate: undefined,
    expiresAt: new Date(NOW.getTime() + 10 * 60_000),
    groupingMode: undefined,
    groupJid: GROUP_JID,
    id: REQUEST_ID,
    kind: 'issuance',
    lastErrorCode: undefined,
    membershipId: 'membership',
    period: undefined,
    previewSha256: 'a'.repeat(64),
    requesterPhone: REQUESTER_PHONE,
    selection: { documentIds: [], total: 0 },
    settledAt: undefined,
    settlementAttempts: 0,
    settlementOutcome: undefined,
    shortCode: CODE,
    status: 'previewed',
    ...overrides,
  } as WhatsAppCommandRequest
}

type HarnessOptions = {
  readonly actor?: AuthenticatedContext<CompanyContext> | null
  readonly confirm?: (input: ConfirmDocumentSelectionInput) => ConfirmDocumentSelectionOutcome
  readonly group?: { enabled: boolean; responsibleUserId: string } | null
  readonly request?: WhatsAppCommandRequest | undefined
}

function buildHarness(options: HarnessOptions = {}) {
  const order: string[] = []
  const confirmInputs: ConfirmDocumentSelectionInput[] = []
  const lookups: { code: string; companyId: string; groupJid: string }[] = []
  const request = 'request' in options ? options.request : buildRequest()
  const group =
    'group' in options ? options.group : { enabled: true, responsibleUserId: RESPONSIBLE_ID }
  const actor = 'actor' in options ? options.actor : buildActor(ISSUER)
  const deps: OfficeGroupConfirmDependencies = {
    authorization: new AuthorizationService(),
    commands: {
      findByShortCode: async (input) => {
        order.push('findByShortCode')
        lookups.push(input)
        return request?.groupJid === input.groupJid && request.shortCode === input.code
          ? request
          : undefined
      },
    },
    confirmation: {
      confirm: async (input) => {
        order.push('confirm')
        confirmInputs.push(input)
        return options.confirm?.(input) ?? { failures: [], issued: 1, kind: 'dispatched' }
      },
    },
    findGroup: async () => {
      order.push('findGroup')
      return group ?? null
    },
    resolveActor: async () => {
      order.push('resolveActor')
      return actor ?? null
    },
  }
  return { confirmInputs, lookups, order, run: run(deps) }
}

function run(deps: OfficeGroupConfirmDependencies) {
  const useCase = createOfficeGroupConfirmUseCase(deps)
  return (overrides: { code?: string; groupJid?: string; requesterPhone?: string } = {}) =>
    useCase({
      code: overrides.code ?? CODE,
      companyId: COMPANY_ID,
      groupJid: overrides.groupJid ?? GROUP_JID,
      now: NOW,
      requesterPhone: overrides.requesterPhone ?? REQUESTER_PHONE,
    })
}

describe('sim <código> do grupo do escritório — a ordem das conferências (spec 355 T3.6)', () => {
  test('caminho feliz: confirma pelo responsável do cadastro, com o requester, e devolve o lote', async () => {
    const harness = buildHarness()
    const outcome = await harness.run()
    expect(outcome).toEqual({ failures: [], issued: 1, kind: 'confirmed', requestId: REQUEST_ID })
    expect(harness.order).toEqual(['findGroup', 'resolveActor', 'findByShortCode', 'confirm'])
    expect(harness.lookups).toEqual([{ code: CODE, companyId: COMPANY_ID, groupJid: GROUP_JID }])
    const [input] = harness.confirmInputs
    expect(input?.requestId).toBe(REQUEST_ID)
    expect(input?.actor.scope.userId).toBe(RESPONSIBLE_ID)
    expect(input?.requester).toEqual({ groupJid: GROUP_JID, phone: REQUESTER_PHONE })
  })

  test('grupo inexistente ou desligado: group_disabled, sem tocar responsável nem pedido', async () => {
    for (const group of [null, { enabled: false, responsibleUserId: RESPONSIBLE_ID }]) {
      const harness = buildHarness({ group })
      expect(await harness.run()).toEqual({ kind: 'group_disabled' })
      expect(harness.order).toEqual(['findGroup'])
    }
  })

  test('responsável sem membership ativa ou sem CTE_ISSUANCE_PERMISSIONS: responsible_invalid, antes do código', async () => {
    for (const actor of [null, buildActor(['cte.submit']), buildActor(['cte.manage'])]) {
      const harness = buildHarness({ actor })
      expect(await harness.run()).toEqual({ kind: 'responsible_invalid' })
      expect(harness.order).toEqual(['findGroup', 'resolveActor'])
    }
  })

  test('código inexistente ou de outro grupo: code_not_found, sem confirmar', async () => {
    const unknown = buildHarness()
    expect(await unknown.run({ code: 'ZZZZ' })).toEqual({ kind: 'code_not_found' })
    const otherGroup = buildHarness({ group: { enabled: true, responsibleUserId: RESPONSIBLE_ID } })
    expect(await otherGroup.run({ groupJid: OTHER_GROUP_JID })).toEqual({ kind: 'code_not_found' })
    expect(unknown.order).not.toContain('confirm')
    expect(otherGroup.order).not.toContain('confirm')
  })

  test('outra pessoa responde: not_requester, sem confirmar e sem mexer no pedido', async () => {
    const harness = buildHarness()
    expect(await harness.run({ requesterPhone: OTHER_PHONE })).toEqual({ kind: 'not_requester' })
    expect(harness.order).toEqual(['findGroup', 'resolveActor', 'findByShortCode'])
  })

  test('prévia expirada, substituída ou com TTL vencido: expired', async () => {
    const stale = [
      buildRequest({ status: 'expired' }),
      buildRequest({ status: 'superseded' }),
      buildRequest({ expiresAt: NOW }),
      buildRequest({ expiresAt: new Date(NOW.getTime() - 1) }),
    ]
    for (const request of stale) {
      const harness = buildHarness({ request })
      expect(await harness.run()).toEqual({ kind: 'expired' })
      expect(harness.order).not.toContain('confirm')
    }
  })

  test('o responsável do cadastro mudou depois da prévia: responsible_changed, sem confirmar', async () => {
    const harness = buildHarness({ request: buildRequest({ actorUserId: OTHER_USER_ID }) })
    expect(await harness.run()).toEqual({ kind: 'responsible_changed' })
    expect(harness.order).not.toContain('confirm')
  })

  test('precedência: outra pessoa vence prévia vencida; vencida vence responsável trocado', async () => {
    const wrongPhone = buildHarness({ request: buildRequest({ status: 'expired' }) })
    expect(await wrongPhone.run({ requesterPhone: OTHER_PHONE })).toEqual({ kind: 'not_requester' })
    const staleAndChanged = buildHarness({
      request: buildRequest({ actorUserId: OTHER_USER_ID, status: 'expired' }),
    })
    expect(await staleAndChanged.run()).toEqual({ kind: 'expired' })
  })

  test('mapeia os resultados da 144 sem telefone nem texto', async () => {
    const cases: readonly [ConfirmDocumentSelectionOutcome, OfficeGroupConfirmOutcome['kind']][] = [
      [{ kind: 'already_dispatched' }, 'already_confirmed'],
      [{ kind: 'in_progress' }, 'in_progress'],
      [{ kind: 'forbidden' }, 'responsible_invalid'],
      [{ kind: 'expired' }, 'expired'],
      [{ kind: 'not_found' }, 'expired'],
      [{ kind: 'superseded', next: { kind: 'restart' } }, 'changed'],
    ]
    for (const [confirmed, kind] of cases) {
      const harness = buildHarness({ confirm: () => confirmed })
      const outcome = await harness.run()
      expect(outcome.kind).toBe(kind)
      expect(JSON.stringify(outcome)).not.toContain(REQUESTER_PHONE)
    }
  })

  test('duplo sim converge: o segundo toque devolve já confirmado, sem segundo lote', async () => {
    let calls = 0
    const harness = buildHarness({
      confirm: () => {
        calls += 1
        return calls === 1
          ? { failures: [], issued: 1, kind: 'dispatched' }
          : { kind: 'already_dispatched' }
      },
    })
    expect((await harness.run()).kind).toBe('confirmed')
    expect((await harness.run()).kind).toBe('already_confirmed')
  })

  test('nenhum resultado carrega o telefone de quem pediu', async () => {
    const harness = buildHarness()
    expect(JSON.stringify(await harness.run())).not.toContain(REQUESTER_PHONE)
    const wrong = buildHarness()
    expect(JSON.stringify(await wrong.run({ requesterPhone: OTHER_PHONE }))).not.toContain(
      OTHER_PHONE,
    )
  })
})
