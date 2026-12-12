/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.5 (D2–D6): o comando `emitir` do grupo do escritório vira prévia congelada da 144 — sem motor de grafo,
 * sem `dueDays`, só CT-e (NFS-e vai para "fora"). O responsável é autorizado antes de qualquer consulta e o telefone de
 * quem pediu só vai para o pedido, nunca para a resposta.
 */
import { describe, expect, test } from 'bun:test'

import type { CompanyPermission } from '../../src/identity/domain/authorization.policy.js'
import { AuthorizationService } from '../../src/identity/application/authorization.service.js'
import type {
  AuthenticatedContext,
  CompanyContext,
} from '../../src/identity/domain/tenant-context.js'
import type { DocumentOutputDescription } from '../../src/nfe-documents/application/nfe-document.types.js'
import type { NfseInvoicePreview } from '../../src/nfse-invoices/application/nfse-invoice-preview.service.js'
import {
  createOfficeGroupPreviewUseCase,
  type OfficeGroupPreviewDependencies,
} from '../../src/whatsapp-commands/application/office-group-preview.use-case.js'
import type {
  OfficeNumberCandidate,
  OfficeNumberResolution,
  OfficeNumberResolutionInput,
} from '../../src/whatsapp-commands/application/office-number-resolution.port.js'
import type { CreateWhatsAppCommandPreviewInput } from '../../src/whatsapp-commands/application/whatsapp-command.port.js'
import { OfficeEmitterIndexOutOfRangeError } from '../../src/whatsapp-commands/domain/office-number-resolution.error.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000003501'
const RESPONSIBLE_ID = '00000000-0000-4000-8000-000000003502'
const REQUEST_ID = '00000000-0000-4000-8000-000000003503'
const CTE_PROFILE_ID = '00000000-0000-4000-8000-000000003504'
const NFSE_PROFILE_ID = '00000000-0000-4000-8000-000000003505'
const DOC_CTE = '00000000-0000-4000-8000-000000003511'
const DOC_NFSE = '00000000-0000-4000-8000-000000003512'
const DOC_BLOCKED = '00000000-0000-4000-8000-000000003513'
const GROUP_JID = '120363000000000001@g.us'
const REQUESTER_PHONE = '5511987654321'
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
      membershipId: '00000000-0000-4000-8000-000000003506',
      permissions: new Set(permissions),
      roles: ['operator'],
      userId: RESPONSIBLE_ID,
    },
  }
}

function candidate(documentId: string, series = '1'): OfficeNumberCandidate {
  return {
    documentId,
    emitterIndex: 1,
    emitterKey: 'key-1',
    emitterName: 'Alfa Indústria Ltda',
    series,
    taxIdLast4: '0181',
  }
}

const EMPTY_RESOLUTION: OfficeNumberResolution = {
  alreadyIssued: [],
  ambiguous: [],
  emitters: [],
  notFound: [],
  resolved: [],
}

const CTE_DESCRIPTION: DocumentOutputDescription = {
  classification: { output: 'cte' },
  freightAmount: '35.0000',
  number: '1601',
  profile: { id: CTE_PROFILE_ID, takerTaxId: '11111111000191', version: '2' },
}
const NFSE_DESCRIPTION: DocumentOutputDescription = {
  classification: { nfseProfileId: NFSE_PROFILE_ID, output: 'nfse' },
  freightAmount: '10.0000',
  number: '1602',
  profile: { id: CTE_PROFILE_ID, takerTaxId: '11111111000191', version: '2' },
}
const BLOCKED_DESCRIPTION: DocumentOutputDescription = {
  classification: { output: 'blocked', reason: 'cte_profile_blocked' },
  freightAmount: '0.0000',
  number: '1603',
  profile: null,
}

const NFSE_PREVIEW: NfseInvoicePreview = {
  blocked: [],
  invoices: [
    {
      calculatedAmount: '12.0000',
      documents: [{ documentId: DOC_NFSE }],
      takerTaxId: '22222222000191',
    } as unknown as NfseInvoicePreview['invoices'][number],
  ],
}

type Harness = {
  readonly created: CreateWhatsAppCommandPreviewInput[]
  readonly deps: OfficeGroupPreviewDependencies
  readonly nfsePreviewCalls: string[]
  readonly order: string[]
  readonly resolved: OfficeNumberResolutionInput[]
}

function buildHarness(
  options: {
    readonly actor?: AuthenticatedContext<CompanyContext> | null
    readonly credentialGap?: string
    readonly descriptions?: ReadonlyMap<string, DocumentOutputDescription>
    readonly resolution?: OfficeNumberResolution
    readonly resolveError?: Error
  } = {},
): Harness {
  const created: CreateWhatsAppCommandPreviewInput[] = []
  const nfsePreviewCalls: string[] = []
  const order: string[] = []
  const resolved: OfficeNumberResolutionInput[] = []
  const actor = 'actor' in options ? options.actor : buildActor(ISSUER)
  const descriptions =
    options.descriptions ??
    new Map([
      [DOC_CTE, CTE_DESCRIPTION],
      [DOC_NFSE, NFSE_DESCRIPTION],
      [DOC_BLOCKED, BLOCKED_DESCRIPTION],
    ])
  const deps: OfficeGroupPreviewDependencies = {
    authorization: new AuthorizationService(),
    numbers: {
      resolveNumbers: async (input) => {
        order.push('resolveNumbers')
        resolved.push(input)
        if (options.resolveError !== undefined) throw options.resolveError
        return (
          options.resolution ?? {
            ...EMPTY_RESOLUTION,
            resolved: [
              { candidate: candidate(DOC_CTE), number: 1601 },
              { candidate: candidate(DOC_NFSE), number: 1602 },
              { candidate: candidate(DOC_BLOCKED), number: 1603 },
            ],
          }
        )
      },
    },
    preview: {
      classifier: {
        describeDocumentOutputs: async (input) => {
          order.push('classify')
          return new Map(
            input.documentIds.flatMap((id) => {
              const description = descriptions.get(id)
              return description === undefined ? [] : [[id, description] as const]
            }),
          )
        },
      },
      clock: () => NOW,
      commands: {
        createPreview: async (input) => {
          order.push('createPreview')
          created.push(input)
          return { id: input.id, shortCode: 'K7M2' } as never
        },
      },
      findNfseCredentialGap: async () => options.credentialGap,
      generateId: () => REQUEST_ID,
      previewNfseInvoices: async () => {
        nfsePreviewCalls.push('previewNfseInvoices')
        return NFSE_PREVIEW
      },
      selection: {
        findCteProfileNames: async () => new Map([[CTE_PROFILE_ID, 'Perfil CT-e']]),
        findNfseProfileVersions: async () => new Map([[NFSE_PROFILE_ID, '5']]),
        resolveSelection: async () => {
          throw new Error('resolveSelection não faz parte do caminho do grupo')
        },
      },
    },
    resolveActor: async () => {
      order.push('resolveActor')
      return actor
    },
  }
  return { created, deps, nfsePreviewCalls, order, resolved }
}

function run(
  harness: Harness,
  command: { emitterIndex?: number; numbers?: readonly number[]; series?: string } = {},
) {
  return createOfficeGroupPreviewUseCase(harness.deps)({
    command: { numbers: [1601, 1602, 1603], ...command },
    companyId: COMPANY_ID,
    groupJid: GROUP_JID,
    requesterPhone: REQUESTER_PHONE,
    responsibleUserId: RESPONSIBLE_ID,
  })
}

describe('prévia do grupo do escritório — o responsável é autorizado antes de tudo', () => {
  test('sem permissão de CT-e: responsible_invalid, sem consultar número nem abrir pedido', async () => {
    const harness = buildHarness({ actor: buildActor(['cte.submit']) })
    expect(await run(harness)).toEqual({ kind: 'responsible_invalid' })
    expect(harness.order).toEqual(['resolveActor'])
    expect(harness.created).toHaveLength(0)
  })

  test('responsável sem acesso à empresa (ator nulo): responsible_invalid', async () => {
    const harness = buildHarness({ actor: null })
    expect(await run(harness)).toEqual({ kind: 'responsible_invalid' })
    expect(harness.order).toEqual(['resolveActor'])
  })

  test('papel de serviço nunca é responsável', async () => {
    const actor = buildActor(ISSUER)
    const service = { ...actor, scope: { ...actor.scope, roles: ['automation' as const] } }
    const harness = buildHarness({ actor: service })
    expect(await run(harness)).toEqual({ kind: 'responsible_invalid' })
    expect(harness.created).toHaveLength(0)
  })

  test('a lista de números vai à porta com a empresa, série e emitente do comando', async () => {
    const harness = buildHarness()
    await run(harness, { emitterIndex: 2, series: '3' })
    expect(harness.resolved).toEqual([
      { companyId: COMPANY_ID, emitterIndex: 2, numbers: [1601, 1602, 1603], series: '3' },
    ])
  })
})

describe('prévia do grupo do escritório — o que NÃO abre pedido', () => {
  test('número ambíguo: needs_emitter com a lista, sem classificar nem abrir pedido', async () => {
    const ambiguous = [{ candidates: [candidate(DOC_CTE), candidate(DOC_NFSE, '2')], number: 1601 }]
    const emitters = [{ emitterKey: 'key-1', index: 1, name: 'Alfa', taxIdLast4: '0181' }]
    const harness = buildHarness({ resolution: { ...EMPTY_RESOLUTION, ambiguous, emitters } })
    expect(await run(harness)).toEqual({ ambiguous, emitters, kind: 'needs_emitter' })
    expect(harness.order).toEqual(['resolveActor', 'resolveNumbers'])
    expect(harness.created).toHaveLength(0)
  })

  test('nenhum resolvido: nothing_to_issue com os baldes e sem abrir pedido', async () => {
    const harness = buildHarness({
      resolution: { ...EMPTY_RESOLUTION, alreadyIssued: [1604], notFound: [1605] },
    })
    const outcome = await run(harness)
    expect(outcome).toMatchObject({
      kind: 'nothing_to_issue',
      outside: { alreadyIssued: [1604], ambiguous: [], nfse: [], notFound: [1605] },
    })
    expect(harness.order).toEqual(['resolveActor', 'resolveNumbers'])
    expect(harness.created).toHaveLength(0)
  })

  test('só NFS-e e bloqueadas, nenhum CT-e: nothing_to_issue; NFS-e vira "fora" com número e motivo', async () => {
    const harness = buildHarness({
      resolution: {
        ...EMPTY_RESOLUTION,
        resolved: [
          { candidate: candidate(DOC_NFSE), number: 1602 },
          { candidate: candidate(DOC_BLOCKED), number: 1603 },
        ],
      },
    })
    const outcome = await run(harness)
    expect(outcome.kind).toBe('nothing_to_issue')
    if (outcome.kind !== 'nothing_to_issue') return
    expect(outcome.outside.nfse).toEqual([{ number: '1602', reason: 'nfse_via_panel' }])
    expect(outcome.volumetry.cte).toBe(0)
    expect(outcome.volumetry.blockedCount).toBe(1)
    expect(harness.created).toHaveLength(0)
  })

  test('índice de emitente fora da lista: resultado tipado, sem abrir pedido', async () => {
    const harness = buildHarness({ resolveError: new OfficeEmitterIndexOutOfRangeError(2) })
    expect(await run(harness, { emitterIndex: 9 })).toEqual({
      emitterCount: 2,
      kind: 'invalid_emitter_index',
    })
    expect(harness.created).toHaveLength(0)
  })

  test('erro que não é do domínio sobe como está', async () => {
    const harness = buildHarness({ resolveError: new Error('banco fora') })
    await expect(run(harness)).rejects.toThrow('banco fora')
  })
})

describe('prévia do grupo do escritório — o pedido congelado', () => {
  test('CT-e entra, NFS-e fica fora da seleção, bloqueada é mantida, e o resultado é estruturado', async () => {
    const harness = buildHarness({
      resolution: {
        ...EMPTY_RESOLUTION,
        alreadyIssued: [1604],
        notFound: [1605],
        resolved: [
          { candidate: candidate(DOC_CTE), number: 1601 },
          { candidate: candidate(DOC_NFSE), number: 1602 },
          { candidate: candidate(DOC_BLOCKED), number: 1603 },
        ],
      },
    })
    const outcome = await run(harness)

    expect(outcome.kind).toBe('preview')
    if (outcome.kind !== 'preview') return
    expect(outcome.requestId).toBe(REQUEST_ID)
    expect(outcome.shortCode).toBe('K7M2')
    expect(outcome.expiresAt).toEqual(new Date(NOW.getTime() + 15 * 60_000))
    expect(outcome.volumetry.cte).toBe(1)
    expect(outcome.volumetry.nfse).toBe(0)
    expect(outcome.volumetry.blockedCount).toBe(1)
    expect(outcome.outside).toEqual({
      alreadyIssued: [1604],
      ambiguous: [],
      nfse: [{ number: '1602', reason: 'nfse_via_panel' }],
      notFound: [1605],
    })

    expect(harness.created).toHaveLength(1)
    const [created] = harness.created
    expect(created?.selection).toEqual([DOC_CTE, DOC_BLOCKED].toSorted())
    expect(created?.classification.map((entry) => entry.classification.output).toSorted()).toEqual([
      'blocked',
      'cte',
    ])
  })

  test('falta credencial da Nota RP: a NFS-e continua "fora", nunca entra na seleção e a prévia da NFS-e não é chamada', async () => {
    const harness = buildHarness({ credentialGap: 'NFSE_CREDENTIAL_MISSING' })
    const outcome = await run(harness)

    expect(outcome.kind).toBe('preview')
    if (outcome.kind !== 'preview') return
    expect(outcome.outside.nfse).toEqual([{ number: '1602', reason: 'nfse_via_panel' }])
    expect(outcome.volumetry.blockedCount).toBe(1)
    expect(harness.nfsePreviewCalls).toEqual([])
    const [created] = harness.created
    expect(created?.selection).toEqual([DOC_CTE, DOC_BLOCKED].toSorted())
    expect(created?.classification.map((entry) => entry.documentId)).not.toContain(DOC_NFSE)
  })

  test('origem do grupo é repassada ao repositório; sem vencimento nem período', async () => {
    const harness = buildHarness()
    await run(harness)
    const [created] = harness.created
    expect(created?.origin).toEqual({
      channel: 'evolution_group',
      groupJid: GROUP_JID,
      requesterPhone: REQUESTER_PHONE,
    })
    expect(created?.dueDate).toBeUndefined()
    expect(created?.period).toBeUndefined()
    expect(created?.actorUserId).toBe(RESPONSIBLE_ID)
    expect(created?.companyId).toBe(COMPANY_ID)
  })

  test('a resposta não carrega o telefone de quem pediu', async () => {
    const harness = buildHarness()
    const outcome = await run(harness)
    expect(JSON.stringify(outcome)).not.toContain(REQUESTER_PHONE)
  })

  test('o telefone não aparece na mensagem do erro quando o repositório falha', async () => {
    const harness = buildHarness()
    const failing: OfficeGroupPreviewDependencies = {
      ...harness.deps,
      preview: {
        ...harness.deps.preview,
        commands: {
          createPreview: async () => {
            throw new Error('OFFICE_SHORT_CODE_EXHAUSTED')
          },
        },
      },
    }
    const error = await createOfficeGroupPreviewUseCase(failing)({
      command: { numbers: [1601] },
      companyId: COMPANY_ID,
      groupJid: GROUP_JID,
      requesterPhone: REQUESTER_PHONE,
      responsibleUserId: RESPONSIBLE_ID,
    }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(Error)
    expect(String((error as Error).message)).not.toContain(REQUESTER_PHONE)
  })

  test('responsável sem membership (createPreview devolve undefined): responsible_invalid', async () => {
    const harness = buildHarness()
    const noMembership: OfficeGroupPreviewDependencies = {
      ...harness.deps,
      preview: { ...harness.deps.preview, commands: { createPreview: async () => undefined } },
    }
    expect(
      await createOfficeGroupPreviewUseCase(noMembership)({
        command: { numbers: [1601] },
        companyId: COMPANY_ID,
        groupJid: GROUP_JID,
        requesterPhone: REQUESTER_PHONE,
        responsibleUserId: RESPONSIBLE_ID,
      }),
    ).toEqual({ kind: 'responsible_invalid' })
  })
})
