/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 RF-B3: a categoria do veículo é a única coisa do veículo que o portal recebe.
 */
import { readFileSync } from 'node:fs'

import { describe, expect, test } from 'bun:test'

import {
  CONTRACTOR_VEHICLE_CATEGORIES,
  resolveContractorVehicleCategory,
} from '../../src/contractor-portal/domain/contractor-vehicle-category.policy.js'

describe('categoria do veículo no portal (spec 354 RF-B3)', () => {
  test.each([
    ['motorcycle', false, 'motorcycle'],
    ['car', false, 'utility'],
    ['utility', false, 'utility'],
    ['van', false, 'van'],
    ['vuc', false, 'truck'],
    ['three_quarter', false, 'truck'],
    ['toco', false, 'truck'],
    ['truck', false, 'truck'],
    ['tractor_unit', false, 'truck'],
    ['tractor_unit', true, 'semitrailer'],
    ['other', false, 'unknown'],
    ['tipo-novo', false, 'unknown'],
    ['', false, 'unknown'],
    [null, true, 'unknown'],
  ] as const)('%s (carreta: %s) vira %s', (vehicleType, hasTrailer, expected) => {
    expect(resolveContractorVehicleCategory({ hasTrailer, vehicleType })).toBe(expected)
  })

  test('toda categoria devolvida está na lista fechada', () => {
    for (const vehicleType of ['car', 'tractor_unit', 'x', null]) {
      for (const hasTrailer of [true, false]) {
        expect(CONTRACTOR_VEHICLE_CATEGORIES).toContain(
          resolveContractorVehicleCategory({ hasTrailer, vehicleType }),
        )
      }
    }
  })

  test('a consulta do portal nunca seleciona a placa nem outro dado do veículo', () => {
    const query = readFileSync(
      new URL(
        '../../src/contractor-portal/infrastructure/contractor-delivery.query.ts',
        import.meta.url,
      ),
      'utf8',
    )

    expect(query).toContain('vehicleType: fleetVehicles.vehicleType')
    expect(query).not.toMatch(/fleetVehicles\.(plate|renavam|ownerTaxId|ownerName|fleetNumber)/u)
  })
})
