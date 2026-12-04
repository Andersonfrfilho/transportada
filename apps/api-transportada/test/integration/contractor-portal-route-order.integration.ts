/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T5.2 B6 — o teto de linhas das rotas do portal corta numa ordem estável (viagem, parada), nunca ao acaso:
 * com 6 viagens e teto de 3, saem as 3 de menor id.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { eq } from 'drizzle-orm'

import { listContractorDeliveryRoutes } from '../../src/contractor-portal/infrastructure/contractor-delivery-route.query.js'
import { tripStops } from '../../src/database/trip.schema.js'
import {
  openSharedWorldDatabase,
  seedPortalWorld,
  type PortalWorld,
  type SharedWorldDatabase,
} from '../fixtures/contractor-portal-world.fixture.js'

const databaseUrl =
  process.env.DRIZZLE_TEST_DATABASE_URL ??
  process.env.API_TEST_DATABASE_URL ??
  process.env.DATABASE_URL
const testWithPostgres = databaseUrl === undefined ? test.skip : test

const TRIPS = 6
const ROW_LIMIT = 3
const latitudeOf = (index: number): string => `-21.${index}000000`

let shared: SharedWorldDatabase | undefined
let world: PortalWorld | undefined

beforeAll(async () => {
  if (databaseUrl === undefined) return
  shared = await openSharedWorldDatabase(databaseUrl, 'transportada_354_route_order')
  const notes = Array.from({ length: TRIPS }, (_, index) => ({
    addressKey: `route-${index}`,
    city: 'Campinas',
    issuedAt: '2026-11-20T10:00:00Z',
    recipientName: `Cliente ${index}`,
    recipientTax: `1111111100${String(index).padStart(4, '0')}`,
    tripKey: `trip-${index}`,
  }))
  const geocoded = Object.fromEntries(
    notes.map((note, index) => [note.addressKey, [latitudeOf(index), '-47.0000000']]),
  ) as Record<string, readonly [string, string]>
  world = await seedPortalWorld(shared.database, notes, { geocoded })
}, 120_000)

afterAll(async () => {
  await shared?.close()
})

describe('rotas do portal: o teto de linhas (spec 354 T5.2 B6)', () => {
  testWithPostgres('corta pelas viagens de menor id, não ao acaso', async () => {
    if (shared === undefined || world === undefined) throw new Error('database')
    const stops = await shared.database.db
      .select({ addressKey: tripStops.addressKey, tripId: tripStops.tripId })
      .from(tripStops)
      .where(eq(tripStops.companyId, world.companyId))
    const expected = stops
      .sort((left, right) => left.tripId.localeCompare(right.tripId))
      .slice(0, ROW_LIMIT)
      .map((stop) => latitudeOf(Number(stop.addressKey.slice(-1))))
      .sort()

    const routes = await listContractorDeliveryRoutes(shared.database.db, {
      companyId: world.companyId,
      rowLimit: ROW_LIMIT,
      scope: world.scope,
    })

    expect(routes.flatMap((route) => route.stops.map((stop) => stop.latitude)).sort()).toEqual(
      expected,
    )
  })
})
