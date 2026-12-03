/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: o worker monta o PDF do portal com cópia por valor das linhas de cada bloco. O golden
 * mora no worker e é lido pelos dois lados: mudar um texto aqui sem mudar o outro quebra um dos dois
 * contratos, em vez de o PDF assíncrono sair diferente do que a tela e o PDF antigo mostravam.
 */
import { readFile } from 'node:fs/promises'

import { describe, expect, test } from 'bun:test'

import type { ContractorPeriodProof } from '../../src/contractor-portal/application/contractor-delivery-proof.types.js'
import { buildContractorProofInfoLines } from '../../src/contractor-portal/domain/contractor-proof-pdf-lines.policy.js'

const GOLDEN = new URL(
  '../../../worker-transportada/test/contractor-proof-export/proof-pdf-lines.golden.json',
  import.meta.url,
)

type GoldenCase = {
  readonly createdAt: string
  readonly index: number
  readonly kind: ContractorPeriodProof['kind']
  readonly lines: readonly string[]
  readonly name: string
  readonly note: {
    readonly deliveredAt: string | null
    readonly number: string
    readonly recipientName: string | null
    readonly returnedAt: string | null
    readonly series: string
  }
  readonly total: number
}

describe('linhas de cada bloco do PDF do portal (spec 354 D1, golden do worker)', () => {
  test('a API monta exatamente as linhas do golden que o worker também cobra', async () => {
    const golden = JSON.parse(await readFile(GOLDEN, 'utf8')) as { cases: GoldenCase[] }
    expect(golden.cases.length).toBeGreaterThanOrEqual(3)
    for (const entry of golden.cases) {
      const { note } = entry
      const lines = buildContractorProofInfoLines({
        index: entry.index,
        proof: {
          createdAt: new Date(entry.createdAt),
          kind: entry.kind,
          nfeDocumentId: 'document',
          note: {
            accessKey: '1'.repeat(44),
            deliveredAt: note.deliveredAt === null ? null : new Date(note.deliveredAt),
            nfeDocumentId: 'document',
            number: note.number,
            recipientName: note.recipientName,
            returnedAt: note.returnedAt === null ? null : new Date(note.returnedAt),
            series: note.series,
          },
          original: { bucket: 'bucket', mimeType: 'image/jpeg', objectKey: 'key' },
          thumbnail: null,
        },
        total: entry.total,
      })
      expect(lines).toEqual(entry.lines)
    }
  })
})
