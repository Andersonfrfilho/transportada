/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 350 D5/D6 (CA05, CA06): a "Carta de correção" do menu do grupo — a lista só das notas com carta, o atalho de uma
 * nota só, o PDF e depois o XML com nome e legenda certos, a frase sem carta, a carta que não monta e a expiração.
 */
import { describe, expect, mock, test } from 'bun:test'

import { createGroupDriverFlow } from '../../src/whatsapp/application/whatsapp-group-driver-flow.service.js'
import {
  GROUP_CORRECTION_LETTER_EXPIRY_MS,
  GROUP_CORRECTION_LETTER_TEXT,
} from '../../src/whatsapp/application/whatsapp-group-correction-letter.constant.js'
import {
  createGroupCorrectionLetterFlow,
  type GroupCorrectionLetterDocument,
} from '../../src/whatsapp/application/whatsapp-group-correction-letter.service.js'
import type { GroupFlowTurn } from '../../src/whatsapp/application/whatsapp-group-request.port.js'

const NOW = new Date('2026-12-02T12:00:00.000Z')
const GROUP_JID = '120363000000000001@g.us'

const TURN: GroupFlowTurn = {
  request: {
    attempts: 0,
    companyId: 'company-1',
    driverId: 'driver-1',
    expiresAt: new Date('2026-12-02T12:30:00Z'),
    groupJid: GROUP_JID,
    id: 'request-1',
    ownerNumber: '5516991225783',
    state: {},
    step: 'start',
    version: 1n,
  },
  sender: '5516991225783',
  senderName: 'Andrew',
  text: '',
}

const letter = (number: string, sequence: number): GroupCorrectionLetterDocument => ({
  documentId: `doc-${number}`,
  documentNumber: number,
  sequence,
  series: '1',
})

function harness(input: {
  readonly documents: readonly GroupCorrectionLetterDocument[]
  readonly unreadable?: boolean
  readonly sendFails?: boolean
  readonly clock?: () => Date
}) {
  const sent: { fileName: string; caption: string; mimeType: string; groupJid: string }[] = []
  const flow = createGroupCorrectionLetterFlow({
    clock: input.clock ?? (() => NOW),
    listDocuments: async () => input.documents,
    readFiles: async ({ documentId }) =>
      input.unreadable === true
        ? null
        : {
            pdf: { bytes: new Uint8Array([1]), fileName: `cce-${documentId}-2.pdf` },
            xml: { bytes: new Uint8Array([2]), fileName: `cce-${documentId}-2.xml` },
          },
    sendDocument: async ({ caption, fileName, groupJid, mimeType }) => {
      if (input.sendFails === true) return false
      sent.push({ caption, fileName, groupJid, mimeType })
      return true
    },
  })
  return { flow, sent }
}

describe('spec 350 D5: carta de correção pelo bot', () => {
  test('uma nota só pula a escolha: o PDF e depois o XML, com nome e legenda', async () => {
    const t = harness({ documents: [letter('17234', 2)] })
    const outcome = await t.flow.begin(TURN)
    expect(outcome).toMatchObject({ kind: 'done', replies: [] })
    expect(t.sent.map((file) => file.fileName)).toEqual([
      'cce-doc-17234-2.pdf',
      'cce-doc-17234-2.xml',
    ])
    expect(t.sent.map((file) => file.mimeType)).toEqual(['application/pdf', 'application/xml'])
    expect(t.sent[0]?.caption).toBe('Carta de correção da NF 17234/1 (carta nº 2)')
    expect(t.sent[0]?.groupJid).toBe(GROUP_JID)
  })

  test('várias notas: lista numerada com a carta; a escolha envia a nota certa', async () => {
    const t = harness({ documents: [letter('100', 1), letter('200', 3)] })
    const begun = await t.flow.begin(TURN)
    if (begun.kind !== 'continue') throw new Error('expected continue')
    expect(begun.step).toBe('choose')
    expect(begun.replies[0]).toContain('NF `100/1` — carta nº 1')
    expect(begun.replies[0]).toContain('NF `200/1` — carta nº 3')
    const done = await t.flow.answer({
      ...TURN,
      request: { ...TURN.request, state: begun.state, step: begun.step },
      text: '2',
    })
    expect(done.kind).toBe('done')
    expect(t.sent[0]?.fileName).toBe('cce-doc-200-2.pdf')
    expect(t.sent).toHaveLength(2)
  })

  test('mais de 10 notas: lista as 10 primeiras e aceita o número da nota digitado', async () => {
    const documents = Array.from({ length: 12 }, (_, index) => letter(String(1000 + index), 1))
    const t = harness({ documents })
    const begun = await t.flow.begin(TURN)
    if (begun.kind !== 'continue') throw new Error('expected continue')
    expect(begun.replies[0]).toContain('Tem mais 2')
    expect(begun.replies[0]).not.toContain('1011')
    await t.flow.answer({
      ...TURN,
      request: { ...TURN.request, state: begun.state, step: begun.step },
      text: '1011',
    })
    expect(t.sent[0]?.fileName).toBe('cce-doc-1011-2.pdf')
  })

  test('resposta fora da lista pede de novo e não envia', async () => {
    const t = harness({ documents: [letter('100', 1), letter('200', 3)] })
    const begun = await t.flow.begin(TURN)
    if (begun.kind !== 'continue') throw new Error('expected continue')
    const outcome = await t.flow.answer({
      ...TURN,
      request: { ...TURN.request, state: begun.state, step: begun.step },
      text: '9',
    })
    expect(outcome.kind).toBe('not_understood')
    expect(t.sent).toHaveLength(0)
  })

  test('nenhuma nota com carta: a frase da D5 e nada enviado', async () => {
    const t = harness({ documents: [] })
    const outcome = await t.flow.begin(TURN)
    expect(outcome).toEqual({
      kind: 'done',
      replies: ['🔎 *Nenhuma nota desta viagem tem carta de correção.*'],
    })
    expect(t.sent).toHaveLength(0)
  })

  test('carta que não monta: a frase da D6 e nada enviado', async () => {
    const t = harness({ documents: [letter('17234', 2)], unreadable: true })
    const outcome = await t.flow.begin(TURN)
    expect(outcome).toMatchObject({ kind: 'done' })
    expect(JSON.stringify(outcome)).toContain(
      'Não consegui montar a carta de correção da NF `17234`.',
    )
    expect(JSON.stringify(outcome)).toContain('Avise o escritório.')
    expect(t.sent).toHaveLength(0)
  })

  test('falha do Evolution: a frase de falha dos irmãos e o XML não vai depois do PDF', async () => {
    const t = harness({ documents: [letter('17234', 2)], sendFails: true })
    const outcome = await t.flow.begin(TURN)
    expect(outcome).toEqual({
      kind: 'done',
      replies: [GROUP_CORRECTION_LETTER_TEXT.failed('17234')],
    })
  })

  test('depois de 10 minutos a resposta expira e não envia nada', async () => {
    let current = NOW
    const t = harness({
      clock: () => current,
      documents: [letter('100', 1), letter('200', 3)],
    })
    const begun = await t.flow.begin(TURN)
    if (begun.kind !== 'continue') throw new Error('expected continue')
    current = new Date(NOW.getTime() + GROUP_CORRECTION_LETTER_EXPIRY_MS + 1)
    const outcome = await t.flow.answer({
      ...TURN,
      request: { ...TURN.request, state: begun.state, step: begun.step },
      text: '1',
    })
    expect(outcome).toEqual({ kind: 'done', replies: [GROUP_CORRECTION_LETTER_TEXT.expired] })
    expect(t.sent).toHaveLength(0)
  })
})

describe('spec 350 D5: o roteador do grupo', () => {
  const unexpected = async (): Promise<never> => {
    throw new Error('UNEXPECTED_FLOW')
  }
  const router = (t: ReturnType<typeof harness>) =>
    createGroupDriverFlow({
      correctionLetter: t.flow,
      occurrence: { answer: unexpected, initialStep: 'start', start: unexpected },
      stop: { answer: unexpected, begin: unexpected } as never,
    })

  test('o menu mostra "Carta de correção"; o número e o nome abrem a lista com o passo prefixado', async () => {
    const t = harness({ documents: [letter('100', 1), letter('200', 3)] })
    const flow = router(t)
    const menu = await flow.start({ ...TURN, text: '' })
    expect(JSON.stringify(menu)).toContain('Carta de correção')
    if (menu.kind !== 'continue') throw new Error('expected menu')
    const item = (menu.replies[0] ?? '').split('\n').find((line) => line.includes('Carta de corre'))
    const number = item?.match(/\*(\d+)\*/u)?.[1] ?? ''
    const atMenu = { ...TURN, request: { ...TURN.request, state: {}, step: 'menu' } }
    expect(await flow.answer({ ...atMenu, text: number })).toMatchObject({ step: 'cce.choose' })
    expect(await flow.answer({ ...atMenu, text: 'carta de correção' })).toMatchObject({
      step: 'cce.choose',
    })
  })

  test('a escolha no passo prefixado envia; sem o fluxo montado a opção não existe', async () => {
    const t = harness({ documents: [letter('100', 1), letter('200', 3)] })
    const flow = router(t)
    const begun = await flow.start({ ...TURN, text: 'cce' })
    if (begun.kind !== 'continue') throw new Error('expected continue')
    await flow.answer({
      ...TURN,
      request: { ...TURN.request, state: begun.state, step: begun.step },
      text: '1',
    })
    expect(t.sent[0]?.fileName).toBe('cce-doc-100-2.pdf')

    const bare = createGroupDriverFlow({
      occurrence: { answer: unexpected, initialStep: 'start', start: unexpected },
      stop: { answer: unexpected, begin: unexpected } as never,
    })
    const bareMenu = await bare.start({ ...TURN, text: '' })
    expect(JSON.stringify(bareMenu)).not.toContain('Carta de correção')
  })

  test('uma frase de comando da rota com "carta de correção" no meio segue o comando; "cce" sozinho abre a carta', async () => {
    const t = harness({ documents: [letter('100', 1), letter('200', 3)] })
    const resend = mock(async () => ({ kind: 'done', replies: ['BOLETO'] }) as never)
    const flow = createGroupDriverFlow({
      correctionLetter: t.flow,
      occurrence: { answer: unexpected, initialStep: 'start', start: unexpected },
      boletoResend: {
        interpret: (text: string) => (text.includes('boleto') ? { documentNumber: '123' } : null),
        run: resend,
      } as never,
      stop: { answer: unexpected, begin: unexpected } as never,
    })
    const atMenu = { ...TURN, request: { ...TURN.request, state: {}, step: 'start' } }

    await flow.start({ ...atMenu, text: 'pedir boleto 123, tem carta de correção' })
    expect(resend).toHaveBeenCalledTimes(1)

    expect(await flow.start({ ...atMenu, text: 'cce' })).toMatchObject({ step: 'cce.choose' })
    expect(resend).toHaveBeenCalledTimes(1)
  })
})
