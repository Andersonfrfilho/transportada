/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: o desenho em arquivo. PDF real, com foto, com objeto que sumiu do bucket e com bloco
 * suficiente para abrir a segunda página — o que importa é que o arquivo sai inteiro e com o
 * número de páginas que a geometria manda.
 */
import { PROOF_FOOTER_TEXT } from '../../src/contractor-proof-export/domain/contractor-proof-export-text.constant.js'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import sharp from 'sharp'

import { createContractorProofPdfRenderer } from '../../src/contractor-proof-export/infrastructure/contractor-proof-pdf.renderer.js'
import {
  buildContactLine,
  formatProofPhone,
} from '../../src/contractor-proof-export/domain/contractor-proof-contact.policy.js'
import {
  buildProofInfoCard,
  formatProofMoney,
} from '../../src/contractor-proof-export/domain/contractor-proof-info-card.policy.js'
import type {
  PeriodProof,
  ProofNote,
  ProofPdfBlock,
} from '../../src/contractor-proof-export/domain/contractor-proof-export.types.js'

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
    expect(pageCount(pdf)).toBe(2)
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

describe('cartão de informações do comprovante', () => {
  const proof = (
    overrides: Partial<ProofNote> = {},
    kind: PeriodProof['kind'] = 'photo',
  ): PeriodProof => ({
    createdAt: new Date('2026-11-10T17:36:00Z'),
    kind,
    nfeDocumentId: 'd',
    note: {
      accessKey: '35261161156864000191550020009232971234567890',
      deliveredAt: new Date('2026-11-09T15:25:00Z'),
      emitterName: 'Indústria Exemplo',
      issuedAt: new Date('2026-11-06T13:00:00Z'),
      nfeDocumentId: 'd',
      number: '923297',
      recipientAddress: 'Rua das Flores 100, Centro, 14000000',
      recipientCity: 'Ribeirão Preto',
      recipientName: 'Fernando',
      recipientState: 'SP',
      returnedAt: null,
      series: '2',
      totalValue: '1234567.5',
      ...overrides,
    },
    original: { bucket: 'b', mimeType: 'image/png', objectKey: 'k' },
  })

  test('traz título, selo, campos rotulados, chave em grupos de quatro e valor em reais', () => {
    const card = buildProofInfoCard({ index: 1, proof: proof(), total: 1 })
    expect(card.title).toBe('NF-e 923297 · Série 2')
    expect(card.badge).toBe('Canhoto')
    expect(card.accessKey).toBe('3526 1161 1568 6400 0191 5500 2000 9232 9712 3456 7890')
    const cells = card.rows.flat()
    expect(cells.map((cell) => [cell.label, cell.value])).toEqual([
      ['Destinatário', 'Fernando'],
      ['Destino', 'Ribeirão Preto / SP'],
      ['Endereço de entrega', 'Rua das Flores 100, Centro, 14000000'],
      ['Emitente', 'Indústria Exemplo'],
      ['Valor da nota', 'R$ 1.234.567,50'],
      ['Emitida em', '06/11/2026'],
      ['Anexado em', '10/11/2026 14:36'],
      ['Entregue em', '09/11/2026 12:25'],
    ])
  })

  test('o valor do banco (numeric com 4 casas) sai em reais com 2 casas e separador de milhar', () => {
    expect(formatProofMoney('10.0000')).toBe('R$ 10,00')
    expect(formatProofMoney('999.9')).toBe('R$ 999,90')
    expect(formatProofMoney('1000')).toBe('R$ 1.000,00')
    expect(formatProofMoney('abc')).toBeUndefined()
    expect(formatProofMoney(null)).toBeUndefined()
  })

  test('devolvida troca o rótulo, vários comprovantes numeram o selo e dado ausente vira traço', () => {
    const returned = buildProofInfoCard({
      index: 2,
      proof: proof({ deliveredAt: null, returnedAt: new Date('2026-11-09T15:25:00Z') }, 'cargo'),
      total: 3,
    })
    expect(returned.badge).toBe('Foto da carga 2 de 3')
    expect(returned.rows.flat().map((cell) => cell.label)).toContain('Devolvida em')
    const bare = buildProofInfoCard({
      index: 1,
      proof: proof({
        accessKey: 'curta',
        emitterName: null,
        recipientAddress: null,
        recipientCity: null,
        recipientState: null,
        totalValue: null,
      }),
      total: 1,
    })
    expect(bare.accessKey).toBeUndefined()
    expect(bare.rows.flat().filter((cell) => cell.value === '—')).toHaveLength(4)
  })

  test('nunca expõe motorista, placa nem frete: só os campos da nota', () => {
    const labels = buildProofInfoCard({ index: 1, proof: proof(), total: 1 })
      .rows.flat()
      .map((cell) => cell.label.toLowerCase())
      .join(' ')
    for (const forbidden of ['motorista', 'placa', 'frete', 'viagem']) {
      expect(labels).not.toContain(forbidden)
    }
  })

  test('o PDF com cartão sai inteiro e cada bloco ocupa mais que as três linhas de antes', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'proof-card-'))
    try {
      const outputPath = join(directory, 'card.pdf')
      const png = await createPng()
      await createContractorProofPdfRenderer().render({
        blocks: [1, 2, 3, 4].map((position) => ({
          ...block(position),
          card: buildProofInfoCard({ index: 1, proof: proof(), total: 1 }),
        })),
        closingNote: undefined,
        exportedBy: 'Maria',
        generatedAt: new Date('2026-12-03T12:00:00.000Z'),
        letterhead: { legalName: 'Transportes SA', logoBytes: undefined, taxLine: 'CNPJ 1' },
        outputPath,
        readImage: async () => png,
      })
      const pdf = await readFile(outputPath)
      expect(pdf.toString('latin1')).toContain('%%EOF')
      expect(pageCount(pdf)).toBeGreaterThan(1)
    } finally {
      await rm(directory, { force: true, recursive: true })
    }
  })
})

describe('contatos no cabeçalho e marca no rodapé', () => {
  test('telefones saem formatados, com rótulo e WhatsApp, no máximo três, mais o primeiro e-mail', () => {
    const line = buildContactLine([
      { isWhatsapp: true, kind: 'phone', label: 'Comercial', value: '5516999990000' },
      { isWhatsapp: false, kind: 'phone', label: '', value: '1633334444' },
      { isWhatsapp: false, kind: 'email', label: '', value: 'contato@exemplo.com.br' },
      { isWhatsapp: false, kind: 'phone', label: '', value: '11988887777' },
      { isWhatsapp: false, kind: 'phone', label: '', value: '11977776666' },
    ])
    expect(line).toBe(
      'Comercial (16) 99999-0000 (WhatsApp) · (16) 3333-4444 · (11) 98888-7777 · contato@exemplo.com.br',
    )
    expect(buildContactLine([])).toBeUndefined()
    expect(formatProofPhone('12345')).toBe('12345')
  })

  test('o PDF com contato e logo da marca sai inteiro', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'proof-brand-'))
    try {
      const outputPath = join(directory, 'brand.pdf')
      await createContractorProofPdfRenderer().render({
        blocks: [block(1)],
        closingNote: undefined,
        exportedBy: 'Maria',
        generatedAt: new Date('2026-12-03T12:00:00.000Z'),
        letterhead: {
          contactLine: '(16) 99999-0000',
          legalName: 'Transportes SA',
          logoBytes: undefined,
          taxLine: 'CNPJ 1',
        },
        outputPath,
        readImage: async () => createPng(),
      })
      expect((await readFile(outputPath)).toString('latin1')).toContain('%%EOF')
    } finally {
      await rm(directory, { force: true, recursive: true })
    }
  })
})

describe('copyright do rodapé', () => {
  test('o texto de direitos e o ano da geração estão na constante e no desenho', async () => {
    const renderer = await readFile(
      new URL(
        '../../src/contractor-proof-export/infrastructure/contractor-proof-pdf.renderer.ts',
        import.meta.url,
      ),
      'utf8',
    )
    expect(renderer).toContain('© ${year} ${PROOF_FOOTER_TEXT.owner}. ${PROOF_FOOTER_TEXT.rights}')
    expect(renderer).toContain('PROOF_FOOTER_TEXT.system')
    expect(PROOF_FOOTER_TEXT.owner).toBe('AdaTechnology')
    expect(PROOF_FOOTER_TEXT.rights).toBe('Todos os direitos reservados.')
  })
})
