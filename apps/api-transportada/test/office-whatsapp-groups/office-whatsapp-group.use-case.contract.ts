/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T2.1: o caso de uso do cadastro do grupo do escritório e a auditoria `office_whatsapp_group.*`, que nunca
 * carrega telefone.
 */
import { describe, expect, test } from 'bun:test'

import { jsonRequest } from '../fixtures/freight-region-http.fixture'
import {
  ACTOR_USER_ID,
  COMPANY_ID,
  createOfficeGroupFixture,
  OTHER_GROUP_JID,
  OWN_GROUP_ID,
  RESPONSIBLE_USER_ID,
} from '../fixtures/office-whatsapp-groups.fixture'

const BASE = '/office-whatsapp-groups'
const PHONE_LIKE = /\+?55\d{10,11}|phone|telefone|@s\.whatsapp\.net/i

async function createGroup(fixture: ReturnType<typeof createOfficeGroupFixture>) {
  return fixture.handle(
    jsonRequest({
      body: {
        groupJid: OTHER_GROUP_JID,
        groupName: 'Escritório — faturamento',
        responsibleUserId: RESPONSIBLE_USER_ID,
      },
      method: 'POST',
      path: BASE,
    }),
  )
}

describe('a auditoria do grupo do escritório (spec 355 T2.1)', () => {
  test('criar emite office_whatsapp_group.created com ator e empresa, sem telefone', async () => {
    const fixture = createOfficeGroupFixture()

    expect((await createGroup(fixture)).status).toBe(201)

    expect(fixture.audit).toHaveLength(1)
    expect(fixture.audit[0]).toMatchObject({
      action: 'office_whatsapp_group.created',
      actorUserId: ACTOR_USER_ID,
      companyId: COMPANY_ID,
    })
    expect(JSON.stringify(fixture.audit)).not.toMatch(PHONE_LIKE)
  })

  test('PATCH emite office_whatsapp_group.updated apontando a linha, sem telefone', async () => {
    const fixture = createOfficeGroupFixture()

    await fixture.handle(
      jsonRequest({ body: { enabled: false }, method: 'PATCH', path: `${BASE}/${OWN_GROUP_ID}` }),
    )

    expect(fixture.audit).toHaveLength(1)
    expect(fixture.audit[0]).toMatchObject({
      action: 'office_whatsapp_group.updated',
      actorUserId: ACTOR_USER_ID,
      companyId: COMPANY_ID,
      entityId: OWN_GROUP_ID,
    })
    expect(JSON.stringify(fixture.audit)).not.toMatch(PHONE_LIKE)
  })

  test('DELETE emite office_whatsapp_group.deleted apontando a linha, sem telefone', async () => {
    const fixture = createOfficeGroupFixture()

    await fixture.handle(jsonRequest({ method: 'DELETE', path: `${BASE}/${OWN_GROUP_ID}` }))

    expect(fixture.audit).toHaveLength(1)
    expect(fixture.audit[0]).toMatchObject({
      action: 'office_whatsapp_group.deleted',
      actorUserId: ACTOR_USER_ID,
      companyId: COMPANY_ID,
      entityId: OWN_GROUP_ID,
    })
    expect(JSON.stringify(fixture.audit)).not.toMatch(PHONE_LIKE)
  })

  test('leituras e recusas não auditam', async () => {
    const fixture = createOfficeGroupFixture()

    await fixture.handle(jsonRequest({ method: 'GET', path: BASE }))
    await fixture.handle(jsonRequest({ method: 'GET', path: `${BASE}/available` }))

    expect(fixture.audit).toEqual([])
  })
})

describe('o caso de uso do grupo do escritório (spec 355 T2.1)', () => {
  test('a decisão de dono acontece antes de gravar: grupo alheio não chama create', async () => {
    const fixture = createOfficeGroupFixture({ owners: new Map([[OTHER_GROUP_JID, 'driver']]) })

    await expect(
      fixture.useCase.create({
        actorPermissions: new Set(['cte.manage', 'cte.submit', 'settings.manage']),
        actorUserId: ACTOR_USER_ID,
        companyId: COMPANY_ID,
        correlationId: 'c',
        groupJid: OTHER_GROUP_JID,
        groupName: 'x',
        responsibleUserId: RESPONSIBLE_USER_ID,
      }),
    ).rejects.toMatchObject({ status: 409 })
    expect(fixture.fake.calls.create).toEqual([])
  })
})
