/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355, revisão final item 2: quem só tem `settings.manage` não delega o que não pode. Nomear responsável (POST, PATCH)
 * e religar o grupo (PATCH `enabled: true`) exigem ser o próprio responsável ou ter `cte.manage` + `cte.submit`.
 */
import { describe, expect, test } from 'bun:test'

import { jsonRequest, responseApiError } from '../fixtures/freight-region-http.fixture'
import {
  ACTOR_USER_ID,
  createOfficeGroupFixture,
  MANAGE,
  MANAGE_ONLY,
  OTHER_GROUP_JID,
  OWN_GROUP_ID,
  RESPONSIBLE_USER_ID,
} from '../fixtures/office-whatsapp-groups.fixture'

const BASE = '/office-whatsapp-groups'
const create = (responsibleUserId: string) =>
  jsonRequest({
    body: { groupJid: OTHER_GROUP_JID, groupName: 'Faturamento', responsibleUserId },
    method: 'POST',
    path: BASE,
  })
const patch = (body: Record<string, unknown>) =>
  jsonRequest({ body, method: 'PATCH', path: `${BASE}/${OWN_GROUP_ID}` })

describe('delegação do responsável do grupo do escritório (spec 355, revisão final item 2)', () => {
  test('POST de quem só tem settings.manage nomeando outro responsável é 403 e nada é gravado', async () => {
    const fixture = createOfficeGroupFixture({ permissions: MANAGE_ONLY })

    const response = await fixture.handle(create(RESPONSIBLE_USER_ID))

    expect(response.status).toBe(403)
    expect((await responseApiError(response)).code).toBe('FORBIDDEN')
    expect(fixture.fake.calls.create).toEqual([])
    expect(fixture.audit).toEqual([])
  })

  test('POST de quem só tem settings.manage nomeando a si mesmo é 201', async () => {
    const fixture = createOfficeGroupFixture({ permissions: MANAGE_ONLY })

    expect((await fixture.handle(create(ACTOR_USER_ID))).status).toBe(201)
  })

  test('POST de quem tem cte.manage e cte.submit nomeando outro é 201', async () => {
    const fixture = createOfficeGroupFixture({ permissions: MANAGE })

    expect((await fixture.handle(create(RESPONSIBLE_USER_ID))).status).toBe(201)
  })

  test('com só uma das duas permissões de CT-e, nomear outro continua 403', async () => {
    const fixture = createOfficeGroupFixture({
      permissions: new Set(['cte.submit', 'settings.manage'] as const),
    })

    expect((await fixture.handle(create(RESPONSIBLE_USER_ID))).status).toBe(403)
    expect(fixture.fake.calls.create).toEqual([])
  })

  test('PATCH que troca o responsável: 403 sem as permissões, 200 para si mesmo ou com elas', async () => {
    const denied = createOfficeGroupFixture({ permissions: MANAGE_ONLY })
    const other = '00000000-0000-4000-8000-0000000355a3'
    expect((await denied.handle(patch({ responsibleUserId: other }))).status).toBe(403)
    expect(denied.fake.calls.update).toEqual([])

    const self = createOfficeGroupFixture({ permissions: MANAGE_ONLY })
    expect((await self.handle(patch({ responsibleUserId: ACTOR_USER_ID }))).status).toBe(200)

    const full = createOfficeGroupFixture({ permissions: MANAGE })
    expect((await full.handle(patch({ responsibleUserId: other }))).status).toBe(200)
  })

  test('PATCH que religa o grupo cujo responsável é outro: 403 sem as permissões; desligar segue livre', async () => {
    const denied = createOfficeGroupFixture({ permissions: MANAGE_ONLY })
    expect((await denied.handle(patch({ enabled: true }))).status).toBe(403)
    expect(denied.fake.calls.update).toEqual([])

    const off = createOfficeGroupFixture({ permissions: MANAGE_ONLY })
    expect((await off.handle(patch({ enabled: false }))).status).toBe(200)

    const full = createOfficeGroupFixture({ permissions: MANAGE })
    expect((await full.handle(patch({ enabled: true }))).status).toBe(200)
  })
})
