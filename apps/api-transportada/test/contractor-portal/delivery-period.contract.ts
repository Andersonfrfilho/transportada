/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import {
  decodeContractorDeliveryCursor,
  encodeContractorDeliveryCursor,
} from '../../src/contractor-portal/domain/contractor-delivery-cursor.policy.js'
import {
  CONTRACTOR_DEFAULT_PERIOD_DAYS,
  CONTRACTOR_MAX_PERIOD_DAYS,
  resolveContractorDeliveryPeriod,
} from '../../src/contractor-portal/domain/contractor-delivery-period.policy.js'

const NOW = new Date('2026-12-02T12:00:00.000Z')
const DAY_MS = 86_400_000

describe('o período das entregas do portal (spec 353)', () => {
  test('o padrão são os últimos 30 dias até agora', () => {
    const period = resolveContractorDeliveryPeriod({}, NOW)

    expect(CONTRACTOR_DEFAULT_PERIOD_DAYS).toBe(30)
    expect(period?.until).toEqual(NOW)
    expect(period?.from).toEqual(new Date(NOW.getTime() - 30 * DAY_MS))
  })

  test('o dia é o de Brasília e o fim é inclusivo', () => {
    const period = resolveContractorDeliveryPeriod({ from: '2026-11-01', to: '2026-11-30' }, NOW)

    expect(period?.from).toEqual(new Date('2026-11-01T03:00:00.000Z'))
    expect(period?.until).toEqual(new Date('2026-12-01T03:00:00.000Z'))
  })

  test('só o início: vai até agora; só o fim: 30 dias antes dele', () => {
    expect(resolveContractorDeliveryPeriod({ from: '2026-11-20' }, NOW)?.until).toEqual(NOW)
    const onlyEnd = resolveContractorDeliveryPeriod({ to: '2026-11-30' }, NOW)
    expect(onlyEnd?.until).toEqual(new Date('2026-12-01T03:00:00.000Z'))
    expect(onlyEnd?.from).toEqual(new Date(onlyEnd!.until.getTime() - 30 * DAY_MS))
  })

  test('aceita exatamente o teto e recusa um dia a mais', () => {
    const until = new Date('2026-12-01T03:00:00.000Z')
    const edge = new Date(until.getTime() - CONTRACTOR_MAX_PERIOD_DAYS * DAY_MS)
    const edgeDay = new Date(edge.getTime() - 3 * 3_600_000).toISOString().slice(0, 10)
    const tooFar = new Date(edge.getTime() - DAY_MS - 3 * 3_600_000).toISOString().slice(0, 10)

    expect(resolveContractorDeliveryPeriod({ from: edgeDay, to: '2026-11-30' }, NOW)).not.toBeNull()
    expect(resolveContractorDeliveryPeriod({ from: tooFar, to: '2026-11-30' }, NOW)).toBeNull()
  })

  test.each([
    [{ from: '2026-02-30' }],
    [{ from: '2026-1-1' }],
    [{ from: '2026-11-10', to: '2026-11-01' }],
    [{ from: '2026-12-03' }],
    [{ from: '' }],
  ])('recusa %j', (query) => {
    expect(resolveContractorDeliveryPeriod(query, NOW)).toBeNull()
  })
})

describe('o cursor das entregas do portal (spec 353)', () => {
  const position = { accessKey: '3'.repeat(44), issuedAt: '2026-11-01T06:00:00.000Z', rank: 1 }

  test('ida e volta, sem nada além da posição', () => {
    const cursor = encodeContractorDeliveryCursor(position)

    expect(decodeContractorDeliveryCursor(cursor)).toEqual(position)
    expect(Buffer.from(cursor, 'base64url').toString()).not.toContain('Id')
  })

  test('aceita chave alfanumérica (CNPJ novo), senão a página 2 daria 400', () => {
    const alphanumeric = { ...position, accessKey: `351234AB12CD34EF56${'7'.repeat(26)}` }

    expect(decodeContractorDeliveryCursor(encodeContractorDeliveryCursor(alphanumeric))).toEqual(
      alphanumeric,
    )
  })

  test.each([
    ['lixo'],
    [Buffer.from('{"rank":9}').toString('base64url')],
    [Buffer.from(JSON.stringify({ ...position, taxId: '1' })).toString('base64url')],
  ])('recusa cursor que não é nosso: %s', (cursor) => {
    expect(decodeContractorDeliveryCursor(cursor)).toBeNull()
  })
})
