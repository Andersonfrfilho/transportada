/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T2.1: as rotas `/v1/office-whatsapp-groups*`. Tudo é `settings.manage`; corpo `.strict()`; `companyId` só
 * vem do contexto; grupo de outra empresa é 404 sem vazar; o grupo com outro dono é 409; responsável sem `cte.submit`
 * é 422.
 */
import { describe, expect, test } from 'bun:test'

import {
  jsonRequest,
  responseApiError,
  responseData,
} from '../fixtures/freight-region-http.fixture'
import {
  ACTOR_USER_ID,
  COMPANY_ID,
  createOfficeGroupFixture,
  GROUP_JID,
  MISSING_GROUP_ID,
  NO_MANAGE,
  NOT_ELIGIBLE_USER_ID,
  OTHER_COMPANY_GROUP_ID,
  OTHER_GROUP_JID,
  OWN_GROUP_ID,
  RESPONSIBLE_USER_ID,
  type GroupOwnerKind,
} from '../fixtures/office-whatsapp-groups.fixture'

const BASE = '/v1/office-whatsapp-groups'
const CREATE_BODY = {
  groupJid: OTHER_GROUP_JID,
  groupName: 'Escritório — faturamento',
  responsibleUserId: RESPONSIBLE_USER_ID,
}

describe('as rotas do grupo do escritório (spec 355 T2.1)', () => {
  test('sem autenticação nenhuma rota responde 401 e nada é tocado', async () => {
    const fixture = createOfficeGroupFixture({ authenticated: false })

    for (const request of [
      jsonRequest({ method: 'GET', path: BASE }),
      jsonRequest({ method: 'GET', path: `${BASE}/available` }),
      jsonRequest({ body: CREATE_BODY, method: 'POST', path: BASE }),
      jsonRequest({ body: { enabled: false }, method: 'PATCH', path: `${BASE}/${OWN_GROUP_ID}` }),
      jsonRequest({ method: 'DELETE', path: `${BASE}/${OWN_GROUP_ID}` }),
    ]) {
      expect((await fixture.handle(request)).status).toBe(401)
    }
    expect(fixture.fake.calls).toEqual({ create: [], remove: [], update: [] })
  })

  test('sem settings.manage nenhuma rota responde 403 e nada é tocado', async () => {
    const fixture = createOfficeGroupFixture({ permissions: NO_MANAGE })

    for (const request of [
      jsonRequest({ method: 'GET', path: BASE }),
      jsonRequest({ method: 'GET', path: `${BASE}/available` }),
      jsonRequest({ body: CREATE_BODY, method: 'POST', path: BASE }),
      jsonRequest({ body: { enabled: false }, method: 'PATCH', path: `${BASE}/${OWN_GROUP_ID}` }),
      jsonRequest({ method: 'DELETE', path: `${BASE}/${OWN_GROUP_ID}` }),
    ]) {
      expect((await fixture.handle(request)).status).toBe(403)
    }
    expect(fixture.fake.calls).toEqual({ create: [], remove: [], update: [] })
    expect(fixture.audit).toEqual([])
  })

  test('GET lista só os grupos da empresa autenticada', async () => {
    const fixture = createOfficeGroupFixture()

    const response = await fixture.handle(jsonRequest({ method: 'GET', path: BASE }))

    expect(response.status).toBe(200)
    const data = await responseData<readonly { id: string }[]>(response)
    expect(data.map((group) => group.id)).toEqual([OWN_GROUP_ID])
    expect(JSON.stringify(data)).not.toContain(OTHER_COMPANY_GROUP_ID)
  })

  test('GET /available lista os grupos da instância com o dono de cada um', async () => {
    const owners = new Map<string, GroupOwnerKind>([[OTHER_GROUP_JID, 'driver']])
    const fixture = createOfficeGroupFixture({ owners })

    const response = await fixture.handle(jsonRequest({ method: 'GET', path: `${BASE}/available` }))

    expect(response.status).toBe(200)
    const data = await responseData<readonly { groupJid: string; owner: unknown }[]>(response)
    expect(data.map((group) => group.groupJid).sort()).toEqual([GROUP_JID, OTHER_GROUP_JID].sort())
    expect(data.find((group) => group.groupJid === OTHER_GROUP_JID)?.owner).toMatchObject({
      kind: 'driver',
    })
  })

  test('POST cadastra, responde 201 e o companyId vem do contexto', async () => {
    const fixture = createOfficeGroupFixture()

    const response = await fixture.handle(
      jsonRequest({ body: CREATE_BODY, method: 'POST', path: BASE }),
    )

    expect(response.status).toBe(201)
    expect(await responseData(response)).toMatchObject({
      enabled: true,
      groupJid: OTHER_GROUP_JID,
      responsibleUserId: RESPONSIBLE_USER_ID,
    })
    expect(fixture.fake.calls.create).toEqual([
      expect.objectContaining({
        companyId: COMPANY_ID,
        createdByUserId: ACTOR_USER_ID,
        groupJid: OTHER_GROUP_JID,
      }),
    ])
  })

  test.each([
    ['companyId no corpo', { companyId: '00000000-0000-4000-8000-0000000355ff' }],
    ['campo desconhecido', { enabled: true }],
    ['grupo que não é @g.us', { groupJid: '5516999990000@s.whatsapp.net' }],
    ['grupo sem sufixo', { groupJid: '120363000000000355' }],
    ['grupo ausente', { groupJid: undefined }],
    ['responsável que não é uuid', { responsibleUserId: 'nao-e-uuid' }],
    ['responsável ausente', { responsibleUserId: undefined }],
  ])('POST com %s é 400 e nada é gravado', async (_, patch) => {
    const fixture = createOfficeGroupFixture()

    const response = await fixture.handle(
      jsonRequest({ body: { ...CREATE_BODY, ...patch }, method: 'POST', path: BASE }),
    )

    expect(response.status).toBe(400)
    expect(fixture.fake.calls.create).toEqual([])
    expect(fixture.audit).toEqual([])
  })

  test.each([
    ['motorista', 'driver'],
    ['contratante', 'contractor'],
  ] as const)('POST de grupo que já é de %s é 409', async (_, kind) => {
    const fixture = createOfficeGroupFixture({ owners: new Map([[OTHER_GROUP_JID, kind]]) })

    const response = await fixture.handle(
      jsonRequest({ body: CREATE_BODY, method: 'POST', path: BASE }),
    )

    expect(response.status).toBe(409)
    expect(fixture.fake.calls.create).toEqual([])
    expect(fixture.audit).toEqual([])
  })

  test('POST de grupo que já é do escritório é 409', async () => {
    const fixture = createOfficeGroupFixture()

    const response = await fixture.handle(
      jsonRequest({ body: { ...CREATE_BODY, groupJid: GROUP_JID }, method: 'POST', path: BASE }),
    )

    expect(response.status).toBe(409)
    expect(fixture.fake.calls.create).toEqual([])
  })

  test('POST com responsável sem cte.submit na empresa é 422 OFFICE_GROUP_RESPONSIBLE_INVALID', async () => {
    const fixture = createOfficeGroupFixture()

    const response = await fixture.handle(
      jsonRequest({
        body: { ...CREATE_BODY, responsibleUserId: NOT_ELIGIBLE_USER_ID },
        method: 'POST',
        path: BASE,
      }),
    )

    expect(response.status).toBe(422)
    expect((await responseApiError(response)).code).toBe('OFFICE_GROUP_RESPONSIBLE_INVALID')
    expect(fixture.fake.calls.create).toEqual([])
  })

  test('PATCH enabled:false desliga sem apagar', async () => {
    const fixture = createOfficeGroupFixture()

    const response = await fixture.handle(
      jsonRequest({ body: { enabled: false }, method: 'PATCH', path: `${BASE}/${OWN_GROUP_ID}` }),
    )

    expect(response.status).toBe(200)
    expect(await responseData(response)).toMatchObject({ enabled: false, id: OWN_GROUP_ID })
    expect(fixture.fake.calls.update).toEqual([
      expect.objectContaining({ companyId: COMPANY_ID, enabled: false, id: OWN_GROUP_ID }),
    ])
    expect(fixture.fake.rows.some((row) => row.id === OWN_GROUP_ID)).toBe(true)
  })

  test('PATCH troca o responsável por membro elegível', async () => {
    const fixture = createOfficeGroupFixture()
    const other = '00000000-0000-4000-8000-0000000355a9'

    const response = await fixture.handle(
      jsonRequest({
        body: { responsibleUserId: other },
        method: 'PATCH',
        path: `${BASE}/${OWN_GROUP_ID}`,
      }),
    )

    expect(response.status).toBe(200)
    expect(await responseData(response)).toMatchObject({ responsibleUserId: other })
  })

  test('PATCH com responsável sem cte.submit é 422 e nada muda', async () => {
    const fixture = createOfficeGroupFixture()

    const response = await fixture.handle(
      jsonRequest({
        body: { responsibleUserId: NOT_ELIGIBLE_USER_ID },
        method: 'PATCH',
        path: `${BASE}/${OWN_GROUP_ID}`,
      }),
    )

    expect(response.status).toBe(422)
    expect((await responseApiError(response)).code).toBe('OFFICE_GROUP_RESPONSIBLE_INVALID')
    expect(fixture.fake.calls.update).toEqual([])
  })

  test.each([
    ['campo desconhecido', { groupJid: GROUP_JID }],
    ['companyId no corpo', { companyId: OWN_GROUP_ID }],
    ['enabled que não é booleano', { enabled: 'nao' }],
    ['responsável que não é uuid', { responsibleUserId: 'x' }],
  ])('PATCH com %s é 400', async (_, body) => {
    const fixture = createOfficeGroupFixture()

    const response = await fixture.handle(
      jsonRequest({ body, method: 'PATCH', path: `${BASE}/${OWN_GROUP_ID}` }),
    )

    expect(response.status).toBe(400)
    expect(fixture.fake.calls.update).toEqual([])
  })

  test('DELETE responde 204 e remove o grupo da empresa', async () => {
    const fixture = createOfficeGroupFixture()

    const response = await fixture.handle(
      jsonRequest({ method: 'DELETE', path: `${BASE}/${OWN_GROUP_ID}` }),
    )

    expect(response.status).toBe(204)
    expect(fixture.fake.rows.some((row) => row.id === OWN_GROUP_ID)).toBe(false)
  })

  test('tenant negativo: grupo de outra empresa é 404 em PATCH e DELETE, sem vazar nem mexer', async () => {
    const fixture = createOfficeGroupFixture()

    const patch = await fixture.handle(
      jsonRequest({
        body: { enabled: false },
        method: 'PATCH',
        path: `${BASE}/${OTHER_COMPANY_GROUP_ID}`,
      }),
    )
    const remove = await fixture.handle(
      jsonRequest({ method: 'DELETE', path: `${BASE}/${OTHER_COMPANY_GROUP_ID}` }),
    )
    const missing = await fixture.handle(
      jsonRequest({ method: 'DELETE', path: `${BASE}/${MISSING_GROUP_ID}` }),
    )

    expect(patch.status).toBe(404)
    expect(remove.status).toBe(404)
    expect(missing.status).toBe(404)
    expect(await patch.text()).not.toContain(OTHER_GROUP_JID)
    expect(fixture.fake.rows.find((row) => row.id === OTHER_COMPANY_GROUP_ID)?.enabled).toBe(true)
    expect(fixture.audit).toEqual([])
  })

  test('id que não é uuid é 400', async () => {
    const fixture = createOfficeGroupFixture()

    const response = await fixture.handle(
      jsonRequest({ method: 'DELETE', path: `${BASE}/nao-e-uuid` }),
    )

    expect(response.status).toBe(400)
  })
})
