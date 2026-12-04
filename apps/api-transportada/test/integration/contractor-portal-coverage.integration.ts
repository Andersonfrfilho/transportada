/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T3.3 (B2-SEG) — as cidades de cobertura contra Postgres. O contrato negativo: um contratante nunca vê nome,
 * documento, endereço, valor nem contagem exata de OUTRO contratante, só `{ cityCode, city, state, frequency }`;
 * cidade com 2 viagens, cidade do próprio recorte (por código e por nome), viagem fora dos 90 dias, nota devolvida
 * e cidade de outra empresa não aparecem; o piso (3) e a faixa semanal (12) valem nas bordas.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'

import {
  NEIGHBOR_TAX_ID,
  openSharedWorldDatabase,
  seedPortalWorld,
  type PortalWorld,
  type SharedWorldDatabase,
  type WorldNote,
} from '../fixtures/contractor-portal-world.fixture.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

const NOW = new Date('2026-12-02T12:00:00.000Z')
const SECRET_NAME = 'Cliente Secreto do Vizinho'
const SECRET_TAX_ID = '99999999000199'
const SECRET_VALUE = '77777.77'

type CitySpec = {
  readonly city: string
  readonly cityCode: string
  /** Viagens distintas entregues (cada uma com uma nota do vizinho). */
  readonly trips: number
  readonly deliveredAt?: string
  readonly state?: string
  readonly emitterTax?: string
  /** Separa as viagens de duas grafias do mesmo código. */
  readonly keyPrefix?: string
  /** Quantos destinatários distintos recebem as viagens (padrão: um por viagem). */
  readonly recipients?: number
}

function recipientTaxOf(position: number): string {
  return position === 0 ? SECRET_TAX_ID : `9999999900${String(position).padStart(4, '0')}`
}

/** Uma nota do vizinho por viagem, mais uma segunda nota na primeira viagem (a viagem conta uma vez só). */
function neighborTrips(spec: CitySpec): readonly WorldNote[] {
  const notes: WorldNote[] = []
  for (let index = 0; index < spec.trips; index += 1) {
    const base: WorldNote = {
      city: spec.city,
      cityCode: spec.cityCode,
      deliveredAt: spec.deliveredAt ?? '2026-11-20T10:00:00Z',
      emitterTax: spec.emitterTax ?? NEIGHBOR_TAX_ID,
      issuedAt: '2026-11-10T06:00:00Z',
      recipientName: SECRET_NAME,
      recipientTax: recipientTaxOf(index % (spec.recipients ?? spec.trips)),
      state: spec.state ?? 'SP',
      tripKey: `${spec.keyPrefix ?? ''}${spec.cityCode}-${index}`,
      value: SECRET_VALUE,
    }
    notes.push(base)
    if (index === 0) notes.push({ ...base, issuedAt: '2026-11-10T07:00:00Z' })
  }
  return notes
}

const OWN_NOTES: readonly WorldNote[] = [
  {
    city: 'Rib. Preto',
    cityCode: '3543402',
    deliveredAt: '2026-11-15T10:00:00Z',
    issuedAt: '2026-11-10T06:00:00Z',
    recipientName: 'Mercado Aurora',
    recipientTax: '11111111000191',
    tripKey: 'own-1',
  },
  // Endereço sem código IBGE: a cidade do recorte sai pelo nome.
  {
    city: 'Campinas',
    deliveredAt: '2026-11-15T10:00:00Z',
    issuedAt: '2026-11-10T06:00:00Z',
    recipientName: 'Padaria Sol',
    recipientTax: '22222222000192',
    tripKey: 'own-2',
  },
]

const CITIES: readonly CitySpec[] = [
  { city: 'Franca', cityCode: '3516200', trips: 13 },
  { city: 'Batatais', cityCode: '3505708', trips: 3 },
  { city: 'Sertãozinho', cityCode: '3551702', trips: 2 },
  { city: 'Jaboticabal', cityCode: '3524303', trips: 11 },
  { city: 'Barretos', cityCode: '3505500', trips: 12 },
  // O próprio recorte: por código e por nome.
  { city: 'Ribeirão Preto', cityCode: '3543402', trips: 5 },
  { city: 'Campinas', cityCode: '3509502', trips: 4 },
  // Fora da janela de 90 dias.
  { city: 'Marília', cityCode: '3529005', deliveredAt: '2026-08-20T10:00:00Z', trips: 5 },
  // Bordas da janela (a janela fecha à meia-noite de Brasília de hoje e abre 90 dias antes).
  { city: 'Pirassununga', cityCode: '3538709', deliveredAt: '2026-09-05T10:00:00Z', trips: 3 },
  { city: 'Araraquara', cityCode: '3503208', deliveredAt: '2026-09-01T10:00:00Z', trips: 3 },
  // Entrega com data depois do dia de hoje não conta.
  { city: 'Cravinhos', cityCode: '3513504', deliveredAt: '2026-12-10T10:00:00Z', trips: 3 },
  // Dado sujo de outro contratante não derruba a lista nem aparece.
  { city: 'Sujeira', cityCode: '3500001', state: 'S', trips: 3 },
  { city: 'Curta', cityCode: '123', trips: 3 },
  // A grafia mais frequente do código vence, não a "maior" em ordem alfabética.
  { city: 'ZZ Loja Secreta', cityCode: '3505708', keyPrefix: 'v-', trips: 1 },
  // Muitas viagens, um destinatário só: identificaria o cliente do vizinho (T5.2 B2).
  { city: 'Cidade de Um Cliente', cityCode: '3501608', recipients: 1, trips: 20 },
  { city: 'Cidade de Dois Clientes', cityCode: '3502705', recipients: 2, trips: 3 },
]

let shared: SharedWorldDatabase | undefined
let world: PortalWorld | undefined
let otherCompany: PortalWorld | undefined

beforeAll(async () => {
  if (databaseUrl === undefined) return
  shared = await openSharedWorldDatabase(databaseUrl, 'transportada_354d')
  world = await seedPortalWorld(shared.database, [...OWN_NOTES, ...CITIES.flatMap(neighborTrips)])
  // Outra empresa: viagens suficientes em Bauru, que nunca podem aparecer para a primeira.
  otherCompany = await seedPortalWorld(shared.database, [
    ...neighborTrips({ city: 'Bauru', cityCode: '3506003', trips: 6 }),
  ])
}, 120_000)

afterAll(async () => {
  await shared?.close()
})

function cities(target: PortalWorld | undefined = world) {
  if (shared === undefined || target === undefined) throw new Error('database')
  return target.repository.listCoverageCities({
    context: target.context,
    now: NOW,
    scope: target.scope,
  })
}

describe('cidades de cobertura contra Postgres (spec 354 T3.3, B2-SEG)', () => {
  testWithPostgres(
    'só cidade, UF, código e faixa: o contrato negativo de confidencialidade',
    async () => {
      const result = await cities()
      const text = JSON.stringify(result)

      for (const row of result) {
        expect(Object.keys(row).sort()).toEqual(['city', 'cityCode', 'frequency', 'state'])
      }
      for (const secret of [SECRET_NAME, SECRET_TAX_ID, SECRET_VALUE, NEIGHBOR_TAX_ID, 'Vizinho']) {
        expect(text).not.toContain(secret)
      }
      // Nenhuma contagem exata: nem 11, 12 ou 13 aparecem como valor.
      for (const row of result) expect(['weekly', 'monthly']).toContain(row.frequency)
      expect(
        Object.values(result)
          .flatMap((row) => Object.values(row))
          .filter((value) => typeof value === 'number'),
      ).toEqual([])
    },
  )

  testWithPostgres('o piso de 3 viagens e a faixa semanal de 12 valem nas bordas', async () => {
    const result = await cities()

    expect(result.map((row) => [row.city, row.frequency])).toEqual([
      ['Barretos', 'weekly'],
      ['Franca', 'weekly'],
      ['Batatais', 'monthly'],
      ['Cidade de Dois Clientes', 'monthly'],
      ['Jaboticabal', 'monthly'],
      ['Pirassununga', 'monthly'],
    ])
    expect(result.map((row) => row.cityCode)).not.toContain('3551702')
  })

  testWithPostgres(
    'a cidade do próprio recorte sai por código e por nome; fora da janela e outra empresa não entram',
    async () => {
      const names = (await cities()).map((row) => row.city)

      expect(names).not.toContain('Ribeirão Preto')
      expect(names).not.toContain('Campinas')
      expect(names).not.toContain('Marília')
      expect(names).not.toContain('Araraquara')
      expect(names).not.toContain('Cravinhos')
      expect(names).not.toContain('Sujeira')
      expect(names).not.toContain('Curta')
      expect(JSON.stringify(await cities())).not.toContain('ZZ Loja Secreta')
      expect(names).not.toContain('Bauru')
      expect(names).not.toContain('Cidade de Um Cliente')
      expect((await cities(otherCompany)).map((row) => row.city)).toEqual(['Bauru'])
    },
  )

  testWithPostgres(
    'a nota devolvida e a nota ainda na rua não contam como viagem entregue',
    async () => {
      if (shared === undefined) throw new Error('database')
      const pending: WorldNote[] = Array.from({ length: 5 }, (_, index) => ({
        city: 'Ituverava',
        cityCode: '3524600',
        issuedAt: '2026-11-10T06:00:00Z',
        recipientName: SECRET_NAME,
        recipientTax: SECRET_TAX_ID,
        emitterTax: NEIGHBOR_TAX_ID,
        tripKey: `ituverava-${index}`,
      }))
      const returned: WorldNote[] = Array.from({ length: 5 }, (_, index) => ({
        city: 'Orlândia',
        cityCode: '3534708',
        deliveredAt: '2026-11-20T10:00:00Z',
        issuedAt: '2026-11-10T06:00:00Z',
        recipientName: SECRET_NAME,
        recipientTax: SECRET_TAX_ID,
        emitterTax: NEIGHBOR_TAX_ID,
        returned: true,
        tripKey: `orlandia-${index}`,
      }))
      const isolated = await seedPortalWorld(shared.database, [...pending, ...returned])

      expect(await cities(isolated)).toEqual([])
    },
  )
})
