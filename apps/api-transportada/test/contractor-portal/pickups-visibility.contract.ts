/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 RF-B6: "Mostrar Coletas no portal" por contratante. O recorte das coletas é o de consulta filtrado pelos
 * clientes ligados; sem nenhum, a rota de coletas recusa com 403 `CONTRACTOR_PICKUPS_NOT_ENABLED` antes de ler ou
 * gravar; `portal-features.pickupsEnabled` é "algum ligado" (admin com vários); desligar um cliente não afeta outro.
 */
import { describe, expect, test } from 'bun:test'

import {
  ContractorNotBoundError,
  ContractorPickupsNotEnabledError,
} from '../../src/contractor-portal/domain/contractor-portal.error.js'
import {
  canContractorUsePickups,
  resolveContractorPickupScope,
  type ContractorBindingPickups,
} from '../../src/contractor-portal/domain/contractor-scope.policy.js'
import { createReadContractorPortalFeaturesUseCase } from '../../src/contractor-portal/application/read-contractor-portal-features.use-case.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import type { PickupRequestRepositoryPort } from '../../src/pickup-requests/application/pickup-request.port.js'
import {
  createCancelPickupRequestUseCase,
  createCreatePickupRequestUseCase,
  createListContractorPickupRequestsUseCase,
} from '../../src/pickup-requests/application/pickup-request.use-case.js'
import { createPickupRequestRoutes } from '../../src/pickup-requests/presentation/pickup-request.routes.js'
import { API_CLIENT_PICKUP_REQUESTS_PATH } from '../../src/shared/api.constant.js'
import { ApiError } from '../../src/shared/api.error.js'
import { CONTRACTOR_PORTAL_SETTINGS_DEFAULT } from '../../src/shared/contractor-portal-settings.constant.js'

const CONTEXT = {
  companyId: '00000000-0000-4000-8000-000000000001',
  kind: 'company',
  membershipId: '00000000-0000-4000-8000-000000000002',
  permissions: new Set(['deliveries.track', 'pickup.request'] as const),
  roles: ['contractor'],
  userId: '00000000-0000-4000-8000-000000000003',
} as const satisfies CompanyContext

const ON_BINDING: ContractorBindingPickups = {
  contractorId: 'contractor-on',
  pickupsEnabled: true,
  taxId: '12345678901',
}
const OFF_BINDING: ContractorBindingPickups = {
  contractorId: 'contractor-off',
  pickupsEnabled: false,
  taxId: '30290856000160',
}

describe('o recorte das coletas da contratante (spec 354 RF-B6)', () => {
  test('só o cliente com a chave ligada entra no recorte; o desligado nunca vaza', () => {
    const scope = resolveContractorPickupScope([ON_BINDING, OFF_BINDING])

    expect(scope).toEqual({ contractorIds: ['contractor-on'], taxIds: ['12345678901'] })
    expect(JSON.stringify(scope)).not.toContain('contractor-off')
    expect(JSON.stringify(scope)).not.toContain('30290856000160')
  })

  test('desligar um cliente não afeta o outro da mesma conta', () => {
    const bothOn = resolveContractorPickupScope([
      ON_BINDING,
      { ...OFF_BINDING, pickupsEnabled: true },
    ])
    const oneOff = resolveContractorPickupScope([ON_BINDING, OFF_BINDING])

    expect(bothOn.contractorIds).toEqual(['contractor-on', 'contractor-off'])
    expect(oneOff.contractorIds).toEqual(['contractor-on'])
  })

  test('com vínculo e nenhum ligado é 403 CONTRACTOR_PICKUPS_NOT_ENABLED', () => {
    expect(() => resolveContractorPickupScope([OFF_BINDING])).toThrow(
      ContractorPickupsNotEnabledError,
    )
    try {
      resolveContractorPickupScope([OFF_BINDING])
    } catch (error) {
      expect(error).toMatchObject({ code: 'CONTRACTOR_PICKUPS_NOT_ENABLED', status: 403 })
    }
  })

  test('sem vínculo continua CONTRACTOR_NOT_BOUND, e documento em branco não liga', () => {
    expect(() => resolveContractorPickupScope([])).toThrow(ContractorNotBoundError)
    expect(() =>
      resolveContractorPickupScope([OFF_BINDING, { ...ON_BINDING, taxId: '  ' }]),
    ).toThrow(ContractorPickupsNotEnabledError)
  })

  test('canContractorUsePickups: admin com vários aparece se algum estiver ligado', () => {
    expect(canContractorUsePickups([ON_BINDING, OFF_BINDING])).toBe(true)
    expect(canContractorUsePickups([OFF_BINDING, { ...OFF_BINDING, contractorId: 'x' }])).toBe(
      false,
    )
    expect(canContractorUsePickups([])).toBe(false)
  })
})

describe('a rota de coletas do portal recusa quando desligado (spec 354 RF-B6)', () => {
  function recordingRepository() {
    const calls: string[] = []
    const repository = new Proxy(
      {},
      {
        get: (_target, name) => async () => {
          calls.push(String(name))
          return null
        },
      },
    ) as PickupRequestRepositoryPort
    return { calls, repository }
  }

  const body = {
    cargoDescription: 'Caixas',
    destination: {
      city: 'Cidade',
      cityIbgeCode: null,
      complement: null,
      district: 'Centro',
      number: '1',
      postalCode: '14010000',
      state: 'SP',
      street: 'Rua',
    },
    kind: 'pickup',
    origin: {
      city: 'Cidade',
      cityIbgeCode: null,
      complement: null,
      district: 'Centro',
      number: '1',
      postalCode: '14010000',
      state: 'SP',
      street: 'Rua',
    },
    requesterEmail: 'cliente@example.com',
    requesterName: 'Cliente',
    volumes: 1,
    weightKg: '10',
    windowEnd: '2026-11-25',
    windowStart: '2026-11-20',
  }

  function routesWithPickupsOff() {
    const { calls, repository } = recordingRepository()
    const dependencies = {
      clock: () => new Date('2026-11-16T12:00:00Z'),
      repository,
      resolveScope: async () => resolveContractorPickupScope([OFF_BINDING]),
    }
    const routes = createPickupRequestRoutes({
      accept: async () => Promise.reject(new Error('office route')),
      cancel: createCancelPickupRequestUseCase(dependencies),
      create: createCreatePickupRequestUseCase(dependencies),
      get: async () => Promise.reject(new Error('office route')),
      listForContractor: createListContractorPickupRequestsUseCase(dependencies),
      listForOffice: async () => Promise.reject(new Error('office route')),
      refuse: async () => Promise.reject(new Error('office route')),
      schedule: async () => Promise.reject(new Error('office route')),
    })
    return { calls, routes }
  }

  async function call(input: {
    readonly method: 'GET' | 'POST'
    readonly path: string
    readonly withBody?: boolean
  }): Promise<unknown> {
    const { calls, routes } = routesWithPickupsOff()
    const route = routes.find(
      (candidate) => candidate.method === input.method && candidate.pathname === input.path,
    )
    if (route === undefined) throw new Error(`missing ${input.method} ${input.path}`)
    const settled = await route
      .execute({
        context: { identity: undefined, scope: CONTEXT } as never,
        correlationId: 'pickups-visibility',
        pathParameters: { id: '00000000-0000-4000-8000-0000000000aa' },
        request: new Request(`http://api.test${input.path}`, {
          ...(input.withBody === true
            ? {
                body: JSON.stringify(body),
                headers: {
                  'content-type': 'application/json',
                  'idempotency-key': 'idem-key-0000000009',
                },
              }
            : {}),
          method: input.method,
        }),
      })
      .then(() => undefined)
      .catch((error: unknown) => error)
    expect(calls).toEqual([])
    return settled
  }

  test.each([
    ['listar', { method: 'GET', path: API_CLIENT_PICKUP_REQUESTS_PATH }],
    ['pedir', { method: 'POST', path: API_CLIENT_PICKUP_REQUESTS_PATH, withBody: true }],
    ['cancelar', { method: 'POST', path: `${API_CLIENT_PICKUP_REQUESTS_PATH}/:id/cancel` }],
  ] as const)(
    '%s responde 403 CONTRACTOR_PICKUPS_NOT_ENABLED sem tocar no banco',
    async (_name, input) => {
      const error = await call(input)

      expect(error).toBeInstanceOf(ApiError)
      expect(error).toMatchObject({ code: 'CONTRACTOR_PICKUPS_NOT_ENABLED', status: 403 })
    },
  )
})

describe('portal-features expõe a chave por recorte (spec 354 RF-B6)', () => {
  function featuresWith(bindings: readonly ContractorBindingPickups[]) {
    return createReadContractorPortalFeaturesUseCase({
      readPickupsEnabled: async () => canContractorUsePickups(bindings),
      settings: {
        find: async () => ({ ...CONTRACTOR_PORTAL_SETTINGS_DEFAULT, updatedAt: null }),
        save: async () => Promise.reject(new Error('read only')),
      },
    })
  }

  test('conta com um cliente ligado e outro desligado: aba visível', async () => {
    expect(
      (await featuresWith([ON_BINDING, OFF_BINDING])({ context: CONTEXT })).pickupsEnabled,
    ).toBe(true)
  })

  test('conta só com clientes desligados: aba oculta', async () => {
    expect((await featuresWith([OFF_BINDING])({ context: CONTEXT })).pickupsEnabled).toBe(false)
  })
})
