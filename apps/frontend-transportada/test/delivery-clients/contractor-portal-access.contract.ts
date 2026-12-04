/* Copyright (c) 2026 Ada Technology. MIT License. */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import { createContractorPortalAccessClient } from '../../src/modules/delivery-clients/shared/contractorPortalAccessClient.service'
import {
  buildPortalAccessInvite,
  portalAccessAccountsFromApi,
  validatePortalAccessDraft,
} from '../../src/modules/delivery-clients/shared/contractorPortalAccess.validation'

const CONTRACTOR_ID = '00000000-0000-4000-8000-000000348901'
const ACCOUNT = {
  contractorId: CONTRACTOR_ID,
  conversationEnabled: true,
  email: 'marina@padariareal.example',
  id: '00000000-0000-4000-8000-000000348902',
  invitationExpiresAt: null,
  membershipId: '00000000-0000-4000-8000-000000348903',
  name: 'Marina Duarte',
  phone: '16999990001',
  status: 'active',
  userId: '00000000-0000-4000-8000-000000348904',
} as const

function recordingFetch(responseBody: unknown, status = 200) {
  const requests: { body: string; method: string; url: string }[] = []
  return {
    fetch: async (input: RequestInfo | URL) => {
      const request = input as Request
      requests.push({ body: await request.text(), method: request.method, url: request.url })
      return new Response(status === 204 ? null : JSON.stringify(responseBody), { status })
    },
    requests,
  }
}

describe('acesso ao portal da contratante (spec 348 T9)', () => {
  test('a lista recusa conta com situação desconhecida ou sem a chave da conversa', () => {
    expect(portalAccessAccountsFromApi({ data: [ACCOUNT] })).toEqual([ACCOUNT])
    expect(() =>
      portalAccessAccountsFromApi({ data: [{ ...ACCOUNT, status: 'pending' }] }),
    ).toThrow('RESPONSE_INVALID')
    const withoutConversation: Record<string, unknown> = { ...ACCOUNT }
    delete withoutConversation.conversationEnabled
    expect(() => portalAccessAccountsFromApi({ data: [withoutConversation] })).toThrow(
      'RESPONSE_INVALID',
    )
  })

  test('o rascunho cobra nome e e-mail, aceita telefone vazio e manda só dígitos', () => {
    expect(
      validatePortalAccessDraft({
        conversationEnabled: false,
        email: 'x',
        name: ' ',
        phone: '123',
      }),
    ).toEqual({ email: 'emailInvalid', name: 'nameRequired', phone: 'phoneInvalid' })
    expect(
      buildPortalAccessInvite({
        conversationEnabled: true,
        email: ' paulo@padariareal.example ',
        name: 'Paulo Reis',
        phone: '(16) 99999-0002',
      }),
    ).toEqual({
      conversationEnabled: true,
      email: 'paulo@padariareal.example',
      name: 'Paulo Reis',
      phone: '16999990002',
    })
    expect(
      buildPortalAccessInvite({
        conversationEnabled: false,
        email: 'paulo@padariareal.example',
        name: 'Paulo',
        phone: '',
      }),
    ).toEqual({ conversationEnabled: false, email: 'paulo@padariareal.example', name: 'Paulo' })
  })

  test('cada ação vai à rota combinada com a T4b e com a tela de usuários', async () => {
    const recorder = recordingFetch({ data: ACCOUNT })
    const client = createContractorPortalAccessClient({
      apiUrl: 'https://api.example.test/v1',
      fetch: recorder.fetch,
      getAccessToken: () => Promise.resolve('token'),
    })

    await client.invite({
      body: { conversationEnabled: false, email: 'a@b.example', name: 'A' },
      contractorId: CONTRACTOR_ID,
    })
    await client.setAccountConversation({
      contractorId: CONTRACTOR_ID,
      enabled: false,
      membershipId: ACCOUNT.membershipId,
    })
    await client.resendInvitation(ACCOUNT.userId)
    await client.remove({ contractorId: CONTRACTOR_ID, membershipId: ACCOUNT.membershipId })

    expect(recorder.requests.map(({ method, url }) => `${method} ${url}`)).toEqual([
      `POST https://api.example.test/v1/contractors/${CONTRACTOR_ID}/portal-invitations`,
      `PATCH https://api.example.test/v1/contractors/${CONTRACTOR_ID}/portal-users/${ACCOUNT.membershipId}`,
      `POST https://api.example.test/v1/company-users/${ACCOUNT.userId}/invitation`,
      `DELETE https://api.example.test/v1/contractors/${CONTRACTOR_ID}/portal-users/${ACCOUNT.membershipId}`,
    ])
    expect(JSON.parse(recorder.requests[1]?.body ?? '{}')).toEqual({ conversationEnabled: false })
  })

  test('a chave da contratante é PUT /portal-conversation e devolve o estado gravado', async () => {
    const recorder = recordingFetch({ data: { contractorId: CONTRACTOR_ID, enabled: true } })
    const client = createContractorPortalAccessClient({
      apiUrl: 'https://api.example.test/v1',
      fetch: recorder.fetch,
      getAccessToken: () => Promise.resolve('token'),
    })

    expect(
      await client.setContractorConversation({ contractorId: CONTRACTOR_ID, enabled: true }),
    ).toBe(true)
    expect(recorder.requests).toEqual([
      {
        body: '{"enabled":true}',
        method: 'PUT',
        url: `https://api.example.test/v1/contractors/${CONTRACTOR_ID}/portal-conversation`,
      },
    ])
  })

  test('a recusa do servidor chega com o código dele', async () => {
    const recorder = recordingFetch({ error: { code: 'COMPANY_USER_CONTACT_TAKEN' } }, 409)
    const client = createContractorPortalAccessClient({
      apiUrl: 'https://api.example.test/v1',
      fetch: recorder.fetch,
      getAccessToken: () => Promise.resolve('token'),
    })

    const failure = await client
      .invite({
        body: { conversationEnabled: false, email: 'a@b.example', name: 'A' },
        contractorId: CONTRACTOR_ID,
      })
      .then(
        () => undefined,
        (error: unknown) => (error instanceof Error ? error.message : undefined),
      )
    expect(failure).toBe('COMPANY_USER_CONTACT_TAKEN')
  })
})

describe('"Mostrar Coletas no portal" na ficha da contratante (spec 354 RF-B6)', () => {
  test('o cliente grava a chave por PUT portal-pickups com o corpo estrito e lê a resposta', async () => {
    const recorder = recordingFetch({ data: { contractorId: CONTRACTOR_ID, enabled: false } })
    const client = createContractorPortalAccessClient({
      apiUrl: 'http://api.test',
      fetch: recorder.fetch,
      getAccessToken: () => Promise.resolve('token'),
    })

    expect(await client.setContractorPickups({ contractorId: CONTRACTOR_ID, enabled: false })).toBe(
      false,
    )
    expect(recorder.requests).toHaveLength(1)
    expect(recorder.requests[0]?.method).toBe('PUT')
    expect(recorder.requests[0]?.url).toBe(
      `http://api.test/contractors/${CONTRACTOR_ID}/portal-pickups`,
    )
    expect(JSON.parse(recorder.requests[0]?.body ?? '{}')).toEqual({ enabled: false })
  })

  test('resposta sem o booleano é inválida, e a recusa da API sobe como erro', async () => {
    const malformed = recordingFetch({ data: { enabled: 'sim' } })
    const client = createContractorPortalAccessClient({
      apiUrl: 'http://api.test',
      fetch: malformed.fetch,
      getAccessToken: () => Promise.resolve('token'),
    })
    const invalid = await client
      .setContractorPickups({ contractorId: CONTRACTOR_ID, enabled: true })
      .catch((error: unknown) => error)
    expect(invalid).toBeInstanceOf(Error)
    expect((invalid as Error).message).toContain('RESPONSE_INVALID')

    const forbidden = recordingFetch({ error: { code: 'FORBIDDEN' } }, 403)
    const refused = createContractorPortalAccessClient({
      apiUrl: 'http://api.test',
      fetch: forbidden.fetch,
      getAccessToken: () => Promise.resolve('token'),
    })
    const denied = await refused
      .setContractorPickups({ contractorId: CONTRACTOR_ID, enabled: true })
      .catch((error: unknown) => error)
    expect(denied).toBeInstanceOf(Error)
  })

  test('a ficha mostra a chave só na seção Acesso ao portal e a lista aceita o campo novo', () => {
    const panel = readFileSync(
      new URL(
        '../../src/modules/delivery-clients/components/ContractorPortalAccessPanel.component.tsx',
        import.meta.url,
      ),
      'utf8',
    )
    const ficha = readFileSync(
      new URL(
        '../../src/modules/delivery-clients/components/ContractorFicha.component.tsx',
        import.meta.url,
      ),
      'utf8',
    )

    expect(panel).toContain("t('portalAccess.contractorPickupsLabel')")
    expect(panel).toContain('contractorPickupsMutation.mutate(checked)')
    expect(ficha).toContain('pickupsEnabled={contractor.showPickupsInPortal !== false}')
  })
})
