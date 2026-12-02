/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T6 (D9, D13, CA04, CA07): "enviar xml" pelo bot — o comando, a escolha da nota, a confirmação dos
 * destinatários, o e-mail digitado com o cadastro existente, a resposta no chat e a expiração de 10 minutos. O mesmo
 * fluxo atende o grupo e o 1:1 (308 D1); o roteador do grupo o chama antes da ocorrência.
 */
import { describe, expect, test } from 'bun:test'

import type {
  NfeXmlDeliveryRecipientOption,
  NfeXmlDeliveryRecipientResult,
  NfeXmlDeliveryState,
  NfeXmlRecipientRequest,
} from '../../src/nfe-xml-delivery/application/nfe-xml-delivery.port.js'
import { NFE_XML_DELIVERY_REASONS } from '../../src/shared/nfe-xml-delivery.constant.js'
import { createGroupDriverFlow } from '../../src/whatsapp/application/whatsapp-group-driver-flow.service.js'
import {
  createGroupNfeXmlFlow,
  formatNfeXmlTime,
  GROUP_NFE_XML_EXPIRY_MS,
  GROUP_NFE_XML_REASON_TEXT,
  GROUP_NFE_XML_TEXT,
  interpretGroupNfeXmlSend,
  type GroupNfeXmlDocument,
  type GroupNfeXmlSendResult,
} from '../../src/whatsapp/application/whatsapp-group-nfe-xml.service.js'
import type {
  GroupFlowOutcome,
  GroupFlowTurn,
} from '../../src/whatsapp/application/whatsapp-group-request.port.js'

const NOW = new Date('2026-12-01T17:30:00.000Z')

const TURN: GroupFlowTurn = {
  request: {
    attempts: 0,
    companyId: 'company-1',
    driverId: 'driver-1',
    expiresAt: new Date('2026-12-01T18:00:00Z'),
    groupJid: '120363000000000001@g.us',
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

function option(
  partial: Partial<NfeXmlDeliveryRecipientOption> & { addressMasked: string },
): NfeXmlDeliveryRecipientOption {
  return {
    contactId: null,
    label: null,
    nfeRecipient: false,
    preselected: true,
    source: 'client',
    stopRecipientId: null,
    ...partial,
  }
}

function deliveryState(recipients: readonly NfeXmlDeliveryRecipientOption[]): NfeXmlDeliveryState {
  return {
    clientHasRegistered: recipients.some((recipient) => recipient.source === 'client'),
    dailyRemaining: 3,
    deliveries: [],
    documentId: 'doc-1',
    recipients,
    required: true,
  }
}

function queued(addressMasked: string): NfeXmlDeliveryRecipientResult {
  return {
    addressMasked,
    addressSource: 'client',
    contactId: null,
    deliveryId: `delivery-${addressMasked}`,
    outcome: 'queued',
    reason: null,
    requestedAt: NOW.toISOString(),
  }
}

type SendCall = {
  documentId: string
  idempotencyKey: string
  recipients: readonly NfeXmlRecipientRequest[]
  resend: boolean
}

function harness(
  options: {
    documents?: readonly GroupNfeXmlDocument[]
    recipients?: readonly NfeXmlDeliveryRecipientOption[]
    result?: GroupNfeXmlSendResult
    states?: Readonly<Record<string, NfeXmlDeliveryState | null>>
  } = {},
) {
  let now = NOW
  const sends: SendCall[] = []
  const documents = options.documents ?? [
    { atCurrentStop: true, documentId: 'doc-1', documentNumber: '17234' },
    { atCurrentStop: false, documentId: 'doc-2', documentNumber: '17240' },
  ]
  const flow = createGroupNfeXmlFlow({
    clock: () => now,
    listDocuments: async () => documents,
    readState: async ({ documentId }) =>
      options.states !== undefined && documentId in options.states
        ? (options.states[documentId] ?? null)
        : deliveryState(
            options.recipients ?? [option({ addressMasked: 'a***@loja.com.br', contactId: 'c-1' })],
          ),
    send: async (input) => {
      sends.push({
        documentId: input.documentId,
        idempotencyKey: input.idempotencyKey,
        recipients: input.recipients,
        resend: input.resend,
      })
      return (
        options.result ?? {
          kind: 'sent',
          results: input.recipients.map((_, index) => queued(`r${String(index)}***@x.com`)),
        }
      )
    },
  })
  /** Anda o pedido como a sessão do grupo anda: o passo e o estado do `continue` voltam no próximo turno. */
  let request = TURN.request
  async function begin(command: { documentNumber: null | string; resend?: boolean }) {
    const outcome = await flow.begin(TURN, { resend: false, ...command })
    keep(outcome)
    return outcome
  }
  async function answer(text: string) {
    const outcome = await flow.answer({ ...TURN, request, text })
    keep(outcome)
    return outcome
  }
  function keep(outcome: GroupFlowOutcome) {
    if (outcome.kind === 'continue') {
      request = { ...request, state: outcome.state, step: outcome.step }
    }
  }
  return {
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms)
    },
    answer,
    begin,
    flow,
    sends,
  }
}

describe('spec 349 T6: o comando "enviar xml"', () => {
  test('entende o pedido de envio do XML, com ou sem a nota, e o "de novo"; o resto não é este comando', () => {
    expect(interpretGroupNfeXmlSend('enviar xml 017234')).toEqual({
      documentNumber: '17234',
      mentionsClient: false,
      resend: false,
    })
    expect(interpretGroupNfeXmlSend('Mandar o XML da nota 17234 para o cliente')).toEqual({
      documentNumber: '17234',
      mentionsClient: true,
      resend: false,
    })
    expect(interpretGroupNfeXmlSend('reenviar xml 17234')).toMatchObject({ resend: true })
    expect(interpretGroupNfeXmlSend('xml pro cliente')).toMatchObject({ documentNumber: null })
    expect(interpretGroupNfeXmlSend('cheguei 17234')).toBeNull()
    expect(interpretGroupNfeXmlSend('o xml está errado')).toBeNull()
    expect(interpretGroupNfeXmlSend('pedir boleto de novo 17234')).toBeNull()
  })
})

describe('spec 349 T6 (CA04): frase com número → confirmação → envio → resposta no chat', () => {
  test('confirma os destinatários padrão e envia pela chave do pedido, canal do bot', async () => {
    const t = harness({
      recipients: [
        option({ addressMasked: 'a***@loja.com.br', contactId: 'c-1' }),
        option({ addressMasked: 'b***@loja.com.br', stopRecipientId: 's-1', source: 'stop' }),
        option({ addressMasked: 'n***@nota.com.br', nfeRecipient: true, preselected: false }),
      ],
    })
    expect(await t.begin({ documentNumber: '17234' })).toEqual({
      kind: 'continue',
      replies: [GROUP_NFE_XML_TEXT.confirm('17234', ['a***@loja.com.br', 'b***@loja.com.br'])],
      state: expect.any(Object),
      step: 'confirm',
    })
    expect(t.sends).toEqual([])
    const sent = await t.answer('1')
    expect(t.sends).toEqual([
      {
        documentId: 'doc-1',
        idempotencyKey: 'whatsapp-nfe-xml:request-1',
        recipients: [
          { contactId: 'c-1', kind: 'contact' },
          { kind: 'stop_recipient', stopRecipientId: 's-1' },
        ],
        resend: false,
      },
    ])
    expect(sent).toEqual({
      kind: 'done',
      replies: [GROUP_NFE_XML_TEXT.result('17234', [queued('r0***@x.com'), queued('r1***@x.com')])],
    })
    expect(JSON.stringify(sent)).toContain('Enviei o XML da NF `17234`')
  })

  test('"3", "cancelar" ou "não" encerra sem enviar', async () => {
    for (const text of ['3', 'cancelar', 'não']) {
      const t = harness()
      await t.begin({ documentNumber: '17234' })
      expect(await t.answer(text)).toEqual({
        kind: 'done',
        replies: [GROUP_NFE_XML_TEXT.cancelled],
      })
      expect(t.sends).toEqual([])
    }
  })

  test('resposta que não é opção repete a pergunta sem enviar', async () => {
    const t = harness()
    await t.begin({ documentNumber: '17234' })
    expect(await t.answer('talvez')).toMatchObject({ kind: 'not_understood' })
    expect(t.sends).toEqual([])
  })

  test('CA07: nota fora da viagem atual (ou de outra viagem) é "não achei", sem envio', async () => {
    const t = harness()
    expect(await t.begin({ documentNumber: '99999' })).toEqual({
      kind: 'done',
      replies: [GROUP_NFE_XML_TEXT.notFound('99999')],
    })
    const gone = harness({ states: { 'doc-1': null } })
    expect(await gone.begin({ documentNumber: '17234' })).toEqual({
      kind: 'done',
      replies: [GROUP_NFE_XML_TEXT.notFound('17234')],
    })
    expect([...t.sends, ...gone.sends]).toEqual([])
  })

  test('"enviar xml de novo" pede o reenvio explícito (D7)', async () => {
    const t = harness()
    await t.begin({ documentNumber: '17234', resend: true })
    await t.answer('sim')
    expect(t.sends[0]?.resend).toBe(true)
  })
})

describe('spec 349 T6: escolha da nota', () => {
  test('sem número, a parada atual com uma nota só usa ela', async () => {
    const t = harness()
    expect(await t.begin({ documentNumber: null })).toMatchObject({ step: 'confirm' })
  })

  test('sem número e sem parada atual: lista numerada; o número ou a nota escolhem', async () => {
    const documents = [
      { atCurrentStop: false, documentId: 'doc-1', documentNumber: '17234' },
      { atCurrentStop: false, documentId: 'doc-2', documentNumber: '17240' },
    ]
    const t = harness({ documents })
    expect(await t.begin({ documentNumber: null })).toMatchObject({
      replies: [GROUP_NFE_XML_TEXT.askDocument(documents)],
      step: 'choose',
    })
    expect(await t.answer('9')).toMatchObject({ kind: 'not_understood' })
    expect(await t.answer('2')).toMatchObject({ step: 'confirm' })
    await t.answer('1')
    expect(t.sends[0]?.documentId).toBe('doc-2')

    const byNumber = harness({ documents })
    await byNumber.begin({ documentNumber: null })
    await byNumber.answer('17234')
    await byNumber.answer('1')
    expect(byNumber.sends[0]?.documentId).toBe('doc-1')
  })

  test('viagem sem nota responde sem perguntar', async () => {
    const t = harness({ documents: [] })
    expect(await t.begin({ documentNumber: null })).toEqual({
      kind: 'done',
      replies: [GROUP_NFE_XML_TEXT.noDocuments],
    })
  })
})

describe('spec 349 T6 (D5, D13): o e-mail digitado', () => {
  test('sem e-mail nenhum, pede o e-mail e envia a ele', async () => {
    const t = harness({ recipients: [] })
    expect(await t.begin({ documentNumber: '17234' })).toMatchObject({
      replies: [GROUP_NFE_XML_TEXT.askAddress('17234')],
      step: 'address',
    })
    expect(await t.answer('não sei')).toMatchObject({
      kind: 'not_understood',
      reason: GROUP_NFE_XML_TEXT.invalidAddress,
    })
    await t.answer('compras@cliente.com.br')
    expect(t.sends[0]?.recipients).toEqual([
      { address: 'compras@cliente.com.br', kind: 'address', saveToClient: false },
    ])
  })

  test('"2 Outro e-mail" com cadastro existente pergunta 1/2/3; nada sai antes da resposta', async () => {
    const recipients = [option({ addressMasked: 'f***@bompreco.com.br', contactId: 'c-1' })]
    const typed: NfeXmlRecipientRequest = {
      address: 'novo@cliente.com.br',
      kind: 'address',
      saveToClient: false,
    }
    const registered: NfeXmlRecipientRequest = { contactId: 'c-1', kind: 'contact' }
    const cases: readonly { choice: string; expected: readonly NfeXmlRecipientRequest[] }[] = [
      { choice: '1', expected: [registered, typed] },
      { choice: '2', expected: [typed] },
      { choice: '3', expected: [registered] },
    ]
    for (const { choice, expected } of cases) {
      const t = harness({ recipients })
      await t.begin({ documentNumber: '17234' })
      await t.answer('2')
      const merge = await t.answer('novo@cliente.com.br')
      expect(merge).toMatchObject({ step: 'merge' })
      if (merge.kind !== 'continue') throw new Error('expected merge question')
      expect(merge.replies.join('\n')).toContain('f***@bompreco.com.br')
      expect(merge.replies.join('\n')).not.toContain('novo@cliente.com.br')
      expect(t.sends).toEqual([])
      await t.answer(choice)
      expect(t.sends[0]?.recipients).toEqual(expected)
    }
  })

  test('e-mail digitado no lugar da opção da confirmação vale como "outro e-mail"', async () => {
    const t = harness()
    await t.begin({ documentNumber: '17234' })
    expect(await t.answer('outro@cliente.com.br')).toMatchObject({ step: 'merge' })
  })
})

describe('spec 349 T6: expiração e respostas de cada desfecho', () => {
  test('confirmação depois de 10 minutos expira e não envia', async () => {
    const t = harness()
    await t.begin({ documentNumber: '17234' })
    t.advance(GROUP_NFE_XML_EXPIRY_MS + 1)
    expect(await t.answer('1')).toEqual({ kind: 'done', replies: [GROUP_NFE_XML_TEXT.expired] })
    expect(t.sends).toEqual([])
  })

  test('recusas do envio têm frase própria', async () => {
    const cases = [
      ['daily_limit', GROUP_NFE_XML_TEXT.dailyLimit('17234')],
      ['not_authorized', GROUP_NFE_XML_TEXT.notAuthorized('17234')],
      ['not_found', GROUP_NFE_XML_TEXT.notFound('17234')],
      ['failed', GROUP_NFE_XML_TEXT.failed('17234')],
    ] as const
    for (const [refusal, reply] of cases) {
      const t = harness({ result: { kind: 'refused', refusal } })
      await t.begin({ documentNumber: '17234' })
      expect(await t.answer('1')).toEqual({ kind: 'done', replies: [reply] })
    }
  })

  test('já enviado e não enviado: hora de Brasília, motivo e dica do reenvio, nunca o endereço em claro', () => {
    const text = GROUP_NFE_XML_TEXT.result('17234', [
      { ...queued('a***@x.com'), outcome: 'already_sent' },
      { ...queued('b***@x.com'), outcome: 'skipped', reason: 'mail_not_ready' },
    ])
    expect(text).toContain(`já recebeu às ${formatNfeXmlTime(NOW.toISOString())}`)
    expect(formatNfeXmlTime(NOW.toISOString())).toBe('14:30')
    expect(text).toContain(GROUP_NFE_XML_REASON_TEXT.mail_not_ready)
    expect(
      GROUP_NFE_XML_TEXT.result('17234', [{ ...queued('a***@x.com'), outcome: 'already_sent' }]),
    ).toContain('enviar xml de novo 17234')
  })

  test('paridade: todo motivo da lista fechada tem frase do bot', () => {
    for (const reason of NFE_XML_DELIVERY_REASONS) {
      expect(GROUP_NFE_XML_REASON_TEXT[reason]).toBeString()
      expect(GROUP_NFE_XML_REASON_TEXT[reason].length).toBeGreaterThan(0)
    }
    expect(Object.keys(GROUP_NFE_XML_REASON_TEXT).sort()).toEqual(
      [...NFE_XML_DELIVERY_REASONS].sort(),
    )
  })
})

describe('spec 349 T6: o roteador do grupo e do 1:1', () => {
  const unexpected = async (): Promise<never> => {
    throw new Error('UNEXPECTED_FLOW')
  }
  function router(t: ReturnType<typeof harness>) {
    return createGroupDriverFlow({
      nfeXml: t.flow,
      occurrence: { answer: unexpected, initialStep: 'start', start: unexpected },
      stop: { answer: unexpected, begin: unexpected } as never,
    })
  }

  test('a frase vai ao envio do XML antes da ocorrência, com o passo prefixado', async () => {
    const t = harness()
    const flow = router(t)
    const begun = await flow.start({ ...TURN, text: 'enviar xml 17234' })
    expect(begun).toMatchObject({ kind: 'continue', step: 'xml.confirm' })
    if (begun.kind !== 'continue') throw new Error('expected continue')
    const done = await flow.answer({
      ...TURN,
      request: { ...TURN.request, state: begun.state, step: begun.step },
      text: '1',
    })
    expect(done).toMatchObject({ kind: 'done' })
    expect(t.sends).toHaveLength(1)
  })

  test('o menu ganha "Enviar XML ao cliente"; o número e o nome abrem o envio', async () => {
    const t = harness()
    const flow = router(t)
    const menu = await flow.start({ ...TURN, text: '' })
    expect(JSON.stringify(menu)).toContain('Enviar XML ao cliente')
    if (menu.kind !== 'continue') throw new Error('expected menu')
    const item = (menu.replies[0] ?? '').split('\n').find((line) => line.includes('XML ao cliente'))
    const number = item?.match(/\*(\d+)\*/u)?.[1] ?? ''
    const atMenu = { ...TURN, request: { ...TURN.request, state: {}, step: 'menu' } }
    expect(await flow.answer({ ...atMenu, text: number })).toMatchObject({ step: 'xml.confirm' })
    expect(await flow.answer({ ...atMenu, text: 'xml' })).toMatchObject({ step: 'xml.confirm' })
  })

  test('no 1:1 de quem importa XML, "enviar xml" sem nota segue o menu de sempre; com nota, é o envio', async () => {
    const t = harness()
    const flow = router(t)
    const direct = {
      ...TURN,
      canImportXml: true,
      request: { ...TURN.request, groupJid: '5516991225783@s.whatsapp.net' },
    }
    expect(await flow.start({ ...direct, text: 'enviar xml' })).toMatchObject({ step: 'menu' })
    expect(await flow.start({ ...direct, text: 'enviar xml 17234' })).toMatchObject({
      step: 'xml.confirm',
    })
    expect(await flow.start({ ...direct, text: 'enviar xml para o cliente' })).toMatchObject({
      step: 'xml.confirm',
    })
  })

  test('sem o fluxo montado, a frase não abre a ocorrência: abre o menu', async () => {
    const started: string[] = []
    const flow = createGroupDriverFlow({
      occurrence: {
        answer: unexpected,
        initialStep: 'start',
        start: async (turn) => {
          started.push(turn.text)
          return { kind: 'done', replies: [] }
        },
      },
      stop: { answer: unexpected, begin: unexpected } as never,
    })
    expect(await flow.start({ ...TURN, text: 'enviar xml 17234' })).toMatchObject({
      kind: 'continue',
      step: 'menu',
    })
    expect(started).toEqual([])
  })
})
