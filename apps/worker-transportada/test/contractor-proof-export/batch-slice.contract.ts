/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { sliceProofBatch } from '../../src/contractor-proof-export/domain/contractor-proof-batch.policy.js'

const PROOFS = Array.from({ length: 230 }, (_, index) => index + 1)

describe('lote do pedido de PDF de comprovantes', () => {
  test('cada lote é a fatia seguinte da lista, o último leva o resto e juntos cobrem tudo uma vez', () => {
    const batches = [1, 2, 3].map((batch) =>
      sliceProofBatch(PROOFS, { batch, batchSize: 100 }, 101),
    )

    expect(batches.map((batchProofs) => batchProofs.length)).toEqual([100, 100, 30])
    expect(batches[1]?.[0]).toBe(101)
    expect(batches.flat()).toEqual(PROOFS)
  })

  test('lote além do fim é vazio e sem lote a lista segue inteira', () => {
    expect(sliceProofBatch(PROOFS, { batch: 4, batchSize: 100 }, 101)).toEqual([])
    expect(sliceProofBatch(PROOFS, {}, 101)).toBe(PROOFS)
  })

  test('o teto de leitura do worker nunca deixa a fatia passar do limite', () => {
    expect(sliceProofBatch(PROOFS, { batch: 1, batchSize: 100 }, 40)).toHaveLength(40)
  })
})
