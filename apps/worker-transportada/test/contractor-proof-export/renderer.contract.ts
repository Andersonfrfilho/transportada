/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: o desenho em arquivo. PDF real, com foto, com objeto que sumiu do bucket e com bloco
 * suficiente para abrir a segunda página — o que importa é que o arquivo sai inteiro e com o
 * número de páginas que a geometria manda.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import sharp from 'sharp'

import { createContractorProofPdfRenderer } from '../../src/contractor-proof-export/infrastructure/contractor-proof-pdf.renderer.js'
import type { ProofPdfBlock } from '../../src/contractor-proof-export/domain/contractor-proof-export.types.js'

async function createPng(): Promise<Uint8Array> {
  const bytes = await sharp({
    create: { background: '#cc0000', channels: 3, height: 40, width: 80 },
  })
    .png()
    .toBuffer()
  return new Uint8Array(bytes)
}

function block(position: number, mimeType = 'image/png'): ProofPdfBlock {
  return {
    image: { bucket: 'private', mimeType, objectKey: `proof/${position}.png` },
    infoLines: [
      `NF-e ${position} · Série 1 · Canhoto`,
      'Destinatário',
      'Anexado em 03/12/2026 09:00',
    ],
  }
}

function pageCount(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type \/Page\b/gu) ?? []).length
}

describe('renderer do PDF de comprovantes (spec 354 D1)', () => {
  let directory = ''
  let png: Uint8Array = new Uint8Array()
  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'proof-renderer-contract-'))
    png = await createPng()
  })
  afterAll(async () => {
    await rm(directory, { force: true, recursive: true })
  })

  const renderer = createContractorProofPdfRenderer()
  const base = {
    exportedBy: 'Maria',
    generatedAt: new Date('2026-12-03T12:00:00.000Z'),
    letterhead: { legalName: 'Transportes SA', logoBytes: undefined, taxLine: 'CNPJ 1' },
  }

  test('escreve um PDF inteiro no caminho pedido, lendo cada foto sob demanda', async () => {
    const outputPath = join(directory, 'one.pdf')
    const reads: string[] = []
    await renderer.render({
      ...base,
      blocks: [block(1)],
      closingNote: undefined,
      outputPath,
      readImage: async (object) => {
        reads.push(object.objectKey)
        return png
      },
    })
    const pdf = await readFile(outputPath)
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-')
    expect(pdf.toString('latin1')).toContain('%%EOF')
    expect(reads).toEqual(['proof/1.png'])
    expect(pageCount(pdf)).toBe(1)
  })

  test('objeto ausente ou de tipo que não se desenha vira quadro de imagem indisponível, sem derrubar', async () => {
    const outputPath = join(directory, 'missing.pdf')
    await renderer.render({
      ...base,
      blocks: [block(1), block(2, 'image/webp')],
      closingNote: 'Este PDF traz os primeiros comprovantes.',
      outputPath,
      readImage: async () => undefined,
    })
    const pdf = await readFile(outputPath)
    expect(pdf.toString('latin1')).toContain('%%EOF')
    expect(pageCount(pdf)).toBe(1)
  })

  test('mais blocos do que cabem numa página abrem a seguinte', async () => {
    const outputPath = join(directory, 'many.pdf')
    await renderer.render({
      ...base,
      blocks: Array.from({ length: 6 }, (_, index) => block(index + 1)),
      closingNote: undefined,
      outputPath,
      readImage: async () => png,
    })
    expect(pageCount(await readFile(outputPath))).toBeGreaterThan(1)
  })

  test('a foto entra no PDF reduzida e recomprimida, nunca o original', async () => {
    const original = new Uint8Array(
      await sharp({
        create: {
          background: '#808080',
          channels: 3,
          height: 3000,
          noise: { mean: 128, sigma: 40, type: 'gaussian' },
          width: 4000,
        },
      })
        .jpeg({ quality: 95 })
        .toBuffer(),
    )
    const outputPath = join(directory, 'shrunk.pdf')
    await renderer.render({
      ...base,
      blocks: [block(1, 'image/jpeg')],
      closingNote: undefined,
      outputPath,
      readImage: async () => original,
    })
    const pdf = await readFile(outputPath)
    expect(original.byteLength).toBeGreaterThan(2_000_000)
    expect(pdf.byteLength).toBeLessThan(400_000)
  })
})
