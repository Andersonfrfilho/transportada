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
  CONTRACTOR_PORTAL_SETTINGS_PATH,
  ContractorPortalSettingsRequestError,
  createContractorPortalSettingsClient,
} from '../../src/modules/company-settings/shared/contractorPortalSettingsClient.service'
import {
  CONTRACTOR_PORTAL_INACTIVE_DAYS_MAX,
  CONTRACTOR_PORTAL_INACTIVE_DAYS_MIN,
  isContractorPortalSettings,
  parseInactiveRecipientDays,
} from '../../src/modules/company-settings/shared/contractorPortalSettings.validation'

/** Spec 354 T3.1 — a aba "Portal do contratante", contra `GET/PUT /company-settings/contractor-portal`. */
const API_CONSTANT = '../../../api-transportada/src/shared/contractor-portal-settings.constant.ts'
const API_PATHS = '../../../api-transportada/src/shared/api.constant.ts'

const STORED = {
  assistantEnabled: false,
  coverageCitiesEnabled: false,
  inactiveRecipientDays: 30,
  recommendationsEnabled: false,
  updatedAt: null,
}

function recordingClient(response: Response) {
  const requests: Request[] = []
  const client = createContractorPortalSettingsClient({
    apiUrl: 'https://api.test',
    fetch: (request) => {
      requests.push(request)
      return Promise.resolve(response)
    },
    getAccessToken: () => Promise.resolve('token'),
  })
  return { client, requests }
}

describe('aba Portal do contratante', () => {
  test('está registrada como aba de Configurações e liga só a própria consulta', () => {
    expect(COMPANY_SETTINGS_TAB_IDS).toContain('contractorPortal')
    expect(resolveCompanySettingsDataScope('contractorPortal').contractorPortalSettings).toBe(true)
    expect(resolveCompanySettingsDataScope('taxes').contractorPortalSettings).toBe(false)
    for (const locale of [pt, en]) {
      expect(locale.tabs.contractorPortal).toBeTruthy()
      expect(locale.contractorPortal.features.coverageCities).toBeTruthy()
    }
  })

  test('o caminho e os limites do prazo são os da API', () => {
    const paths = readFileSync(new URL(API_PATHS, import.meta.url), 'utf8')
    expect(paths).toContain(`'${CONTRACTOR_PORTAL_SETTINGS_PATH}'`)
    const constants = readFileSync(new URL(API_CONSTANT, import.meta.url), 'utf8')
    expect(constants).toContain(`INACTIVE_DAYS_MIN = ${CONTRACTOR_PORTAL_INACTIVE_DAYS_MIN}`)
    expect(constants).toContain(`INACTIVE_DAYS_MAX = ${CONTRACTOR_PORTAL_INACTIVE_DAYS_MAX}`)
  })

  test('o prazo só vira número se for inteiro de 1 a 365', () => {
    expect(parseInactiveRecipientDays('1')).toBe(1)
    expect(parseInactiveRecipientDays(' 365 ')).toBe(365)
    for (const text of ['', '0', '366', '-1', '30.5', 'abc', '1e2', '0030x']) {
      expect(parseInactiveRecipientDays(text)).toBeUndefined()
    }
  })

  test('ler pede o caminho com o token; gravar manda os quatro valores por PUT', async () => {
    const read = recordingClient(Response.json({ data: STORED }))
    expect(await read.client.get()).toEqual(STORED)
    expect(new URL(read.requests[0]?.url ?? '').pathname).toBe(CONTRACTOR_PORTAL_SETTINGS_PATH)
    expect(read.requests[0]?.headers.get('authorization')).toBe('Bearer token')

    const body = {
      assistantEnabled: true,
      coverageCitiesEnabled: false,
      inactiveRecipientDays: 45,
      recommendationsEnabled: true,
    }
    const write = recordingClient(
      Response.json({ data: { ...body, updatedAt: '2026-12-03T10:00:00.000Z' } }),
    )
    await write.client.save(body)
    expect(write.requests[0]?.method).toBe('PUT')
    expect(await write.requests[0]?.json()).toEqual(body)
  })

  test('recusa e resposta fora do contrato viram erro com o código, nunca configuração vazia', async () => {
    const refused = recordingClient(
      Response.json({ error: { code: 'INVALID_REQUEST' } }, { status: 400 }),
    )
    const malformed = recordingClient(
      Response.json({ data: { ...STORED, inactiveRecipientDays: '30' } }),
    )

    const first = await refused.client.get().catch((error: unknown) => error)
    const second = await malformed.client.get().catch((error: unknown) => error)

    expect(first).toBeInstanceOf(ContractorPortalSettingsRequestError)
    expect((first as Error).message).toBe('INVALID_REQUEST')
    expect((second as Error).message).toBe('CONTRACTOR_PORTAL_SETTINGS_RESPONSE_INVALID')
    expect(isContractorPortalSettings(STORED)).toBe(true)
    expect(isContractorPortalSettings({ ...STORED, assistantEnabled: 'no' })).toBe(false)
  })
})
