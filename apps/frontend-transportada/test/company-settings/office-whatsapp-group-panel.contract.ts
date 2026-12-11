/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

import en from '../../src/modules/company-settings/locales/companySettings.en.locale.json'
import pt from '../../src/modules/company-settings/locales/companySettings.locale.json'
import {
  COMPANY_SETTINGS_TAB_IDS,
  resolveCompanySettingsDataScope,
} from '../../src/modules/company-settings/shared/companySettingsTabs.service'
import {
  OFFICE_WHATSAPP_GROUPS_AVAILABLE_PATH,
  OFFICE_WHATSAPP_GROUPS_PATH,
  OFFICE_GROUP_CANDIDATES_PATH,
  OfficeWhatsappGroupRequestError,
  createOfficeWhatsappGroupClient,
} from '../../src/modules/company-settings/shared/officeWhatsappGroupClient.service'

/** Spec 355 T5.1 — a aba "Grupo do escritório", contra `/office-whatsapp-groups*` da API. */
const API_PATHS = '../../../api-transportada/src/shared/api.constant.ts'
const PANEL_SOURCE =
  '../../src/modules/company-settings/components/OfficeWhatsappGroupPanel.component.tsx'
const GROUP_ID = '11111111-1111-4111-8111-111111111111'
const USER_ID = '22222222-2222-4222-8222-222222222222'
const JID = '120363000000000001@g.us'

const STORED = {
  createdAt: '2026-12-11T10:00:00.000Z',
  enabled: true,
  groupJid: JID,
  groupName: 'Escritório Fiscal',
  id: GROUP_ID,
  responsibleUserId: USER_ID,
  updatedAt: '2026-12-11T10:00:00.000Z',
}

function recordingClient(response: Response) {
  const requests: Request[] = []
  const client = createOfficeWhatsappGroupClient({
    apiUrl: 'https://api.test',
    fetch: (request) => {
      requests.push(request)
      return Promise.resolve(response)
    },
    getAccessToken: () => Promise.resolve('token'),
  })
  return { client, requests }
}

async function rejectionOf(attempt: Promise<unknown>): Promise<OfficeWhatsappGroupRequestError> {
  try {
    await attempt
  } catch (error) {
    if (error instanceof OfficeWhatsappGroupRequestError) return error
  }
  throw new Error('EXPECTED_REQUEST_ERROR')
}

describe('aba Grupo do escritório (spec 355 T5.1)', () => {
  test('está registrada como aba de Configurações e liga só a própria consulta', () => {
    expect(COMPANY_SETTINGS_TAB_IDS).toContain('officeWhatsappGroup')
    expect(resolveCompanySettingsDataScope('officeWhatsappGroup').officeWhatsappGroup).toBe(true)
    expect(resolveCompanySettingsDataScope('taxes').officeWhatsappGroup).toBe(false)
  })

  test('os caminhos são os da API e o texto existe em pt e en, com o aviso do D1', () => {
    const paths = readFileSync(new URL(API_PATHS, import.meta.url), 'utf8')
    expect(paths).toContain(`'${OFFICE_WHATSAPP_GROUPS_PATH}'`)
    expect(paths).toContain(`'${OFFICE_WHATSAPP_GROUPS_AVAILABLE_PATH}'`)
    expect(paths).toContain(`'${OFFICE_GROUP_CANDIDATES_PATH}'`)
    for (const locale of [pt, en]) {
      expect(locale.tabs.officeWhatsappGroup).toBeTruthy()
      expect(locale.officeWhatsappGroup.warning).toBeTruthy()
      expect(locale.officeWhatsappGroup.errors.OFFICE_WHATSAPP_GROUP_TAKEN).toBeTruthy()
      expect(locale.officeWhatsappGroup.errors.OFFICE_GROUP_RESPONSIBLE_INVALID).toBeTruthy()
    }
    expect(pt.officeWhatsappGroup.warning).toContain(
      'Quem estiver neste grupo pode pedir a emissão de CT-e',
    )
    expect(pt.officeWhatsappGroup.warning).toContain('em nome do responsável escolhido')
  })

  test('a tela nunca mostra o JID do grupo', () => {
    const source = readFileSync(new URL(PANEL_SOURCE, import.meta.url), 'utf8')
    expect(source).not.toMatch(/>\s*\{[^{}]*groupJid[^{}]*\}\s*</u)
    expect(source).not.toContain('@g.us')
  })

  test('listar pede o caminho com o token e lê o envelope data', async () => {
    const read = recordingClient(Response.json({ data: [STORED] }))
    expect(await read.client.list()).toEqual([STORED])
    expect(new URL(read.requests[0]?.url ?? '').pathname).toBe(OFFICE_WHATSAPP_GROUPS_PATH)
    expect(read.requests[0]?.method).toBe('GET')
    expect(read.requests[0]?.headers.get('authorization')).toBe('Bearer token')
  })

  test('a lista da instância traz o dono de cada grupo', async () => {
    const available = [
      { groupJid: JID, name: 'Escritório Fiscal', owner: null },
      {
        groupJid: '120363000000000002@g.us',
        name: 'Motoristas',
        owner: { kind: 'driver' as const },
      },
    ]
    const { client, requests } = recordingClient(Response.json({ data: available }))
    expect(await client.listAvailable()).toEqual(available)
    expect(new URL(requests[0]?.url ?? '').pathname).toBe(OFFICE_WHATSAPP_GROUPS_AVAILABLE_PATH)
  })

  test('cadastrar manda só grupo, nome e responsável por POST', async () => {
    const { client, requests } = recordingClient(Response.json({ data: STORED }, { status: 201 }))
    await client.create({
      groupJid: JID,
      groupName: 'Escritório Fiscal',
      responsibleUserId: USER_ID,
    })
    expect(requests[0]?.method).toBe('POST')
    expect(await requests[0]?.json()).toEqual({
      groupJid: JID,
      groupName: 'Escritório Fiscal',
      responsibleUserId: USER_ID,
    })
  })

  test('ligar/desligar e trocar o responsável são PATCH em /:id; remover é DELETE 204', async () => {
    const patch = recordingClient(Response.json({ data: { ...STORED, enabled: false } }))
    await patch.client.update(GROUP_ID, { enabled: false })
    expect(patch.requests[0]?.method).toBe('PATCH')
    expect(new URL(patch.requests[0]?.url ?? '').pathname).toBe(
      `${OFFICE_WHATSAPP_GROUPS_PATH}/${GROUP_ID}`,
    )
    expect(await patch.requests[0]?.json()).toEqual({ enabled: false })

    const del = recordingClient(new Response(null, { status: 204 }))
    await del.client.remove(GROUP_ID)
    expect(del.requests[0]?.method).toBe('DELETE')
    expect(new URL(del.requests[0]?.url ?? '').pathname).toBe(
      `${OFFICE_WHATSAPP_GROUPS_PATH}/${GROUP_ID}`,
    )
  })

  test('409 e 422 sobem com o código estável da API', async () => {
    const taken = recordingClient(
      Response.json({ error: { code: 'OFFICE_WHATSAPP_GROUP_TAKEN' } }, { status: 409 }),
    )
    const takenError = await rejectionOf(
      taken.client.create({ groupJid: JID, groupName: 'x', responsibleUserId: USER_ID }),
    )
    expect(takenError.code).toBe('OFFICE_WHATSAPP_GROUP_TAKEN')

    const invalid = recordingClient(
      Response.json({ error: { code: 'OFFICE_GROUP_RESPONSIBLE_INVALID' } }, { status: 422 }),
    )
    const invalidError = await rejectionOf(
      invalid.client.update(GROUP_ID, { responsibleUserId: USER_ID }),
    )
    expect(invalidError.code).toBe('OFFICE_GROUP_RESPONSIBLE_INVALID')
  })

  test('resposta fora do formato é recusada', async () => {
    const { client } = recordingClient(Response.json({ data: [{ id: GROUP_ID }] }))
    const error = await rejectionOf(client.list())
    expect(error.code).toBe('OFFICE_WHATSAPP_GROUP_RESPONSE_INVALID')
  })

  test('os candidatos a responsável vêm da lista de settings.manage, sem e-mail inteiro', async () => {
    const candidates = [{ maskedEmail: 'a***@x.com', name: 'Ana', userId: USER_ID }]
    const { client, requests } = recordingClient(Response.json({ data: candidates }))
    expect(await client.listCandidates()).toEqual(candidates)
    expect(new URL(requests[0]?.url ?? '').pathname).toBe(OFFICE_GROUP_CANDIDATES_PATH)
  })
})
