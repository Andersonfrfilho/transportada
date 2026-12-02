/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * O texto livre do motorista no grupo abre o menu, não a ocorrência. Em 01 e 02/12/2026 um motorista mandou
 * "iniciar", "parada 3", "chegou 22949" e "cheguei no cliente": cada frase virou "Qual ocorrência?", e o que ele
 * mandava depois virava "Não achei esse tipo de ocorrência" até o pedido ser encerrado na terceira tentativa.
 * As frases abaixo são as que ele mandou.
 */
import { describe, expect, test } from 'bun:test'

import type {
  GroupFlowOutcome,
  GroupRequest,
} from '../../src/whatsapp/application/whatsapp-group-request.port.js'
import { createGroupDeliveryFlow } from '../../src/whatsapp/application/whatsapp-group-delivery-flow.service.js'
import { createGroupDriverFlow } from '../../src/whatsapp/application/whatsapp-group-driver-flow.service.js'
import {
  createGroupOccurrenceFlow,
  type GroupDriverDocument,
  type GroupOccurrenceType,
} from '../../src/whatsapp/application/whatsapp-group-occurrence-flow.service.js'
import { createGroupStopFlow } from '../../src/whatsapp/application/whatsapp-group-stop-flow.service.js'

const DOCUMENTS: readonly GroupDriverDocument[] = [
  { id: 'D1', number: '22969' },
  { id: 'D2', number: '22948' },
  { id: 'D3', number: '22949' },
]
const TYPES: readonly GroupOccurrenceType[] = [
  { id: 'T1', name: 'Canhoto retido pelo cliente' },
  { id: 'T2', name: 'Endereço incorreto' },
  { id: 'T3', name: 'Local fechado' },
  { id: 'T4', name: 'Prorrogação do boleto' },
]

function request(step: string, state: Record<string, unknown> = {}): GroupRequest {
  return {
    attempts: 0,
    companyId: 'C1',
    driverId: 'DR1',
    expiresAt: new Date(),
    groupJid: '120363406689613115@g.us',
    id: 'R1',
    ownerNumber: '5516988887777',
    state,
    step,
    version: 1n,
  }
}

function setup() {
  const stopBegun: string[] = []
  const occurrence = createGroupOccurrenceFlow({
    answerCollection: async () => null,
    listDriverDocuments: async () => DOCUMENTS,
    listOccurrenceTypes: async () => TYPES,
    register: async () => ({ kind: 'registered' }),
  })
  const stop = createGroupStopFlow({
    enRouteMessage: async () => 'en-route',
    listStops: async () => [],
    record: async () => ({ message: 'ok' }),
  })
  const flow = createGroupDriverFlow({
    delivery: createGroupDeliveryFlow({
      consumeLocation: () => null,
      findActorUserId: async () => 'U1',
      listOpenDocuments: async () => [],
      preparations: { awaitingText: async () => false } as never,
      withoutAccessText: async () => 'sem acesso',
    }),
    occurrence,
    stop: {
      ...stop,
      async begin(turn, event, numbers) {
        stopBegun.push(`${event}:${numbers.join(',')}`)
        return { kind: 'done', replies: [`stop-${event}`] }
      },
    },
  })
  let current = request(flow.initialStep)
  const turn = (text: string) => ({
    request: current,
    sender: '5516988887777',
    senderName: null,
    text,
  })
  const remember = (outcome: GroupFlowOutcome) => {
    if (outcome.kind === 'continue') current = request(outcome.step, { ...outcome.state })
    return outcome
  }
  return {
    answer: async (text: string) => remember(await flow.answer(turn(text))),
    start: async (text: string) => remember(await flow.start(turn(text))),
    stopBegun,
  }
}

describe('texto livre no grupo abre o menu, não a ocorrência', () => {
  for (const text of [
    'iniciar',
    'iniciar entrega',
    'parada 3',
    'chegou 22949',
    '22949 cheguei no local',
    'Deise..eu cheguei no cliente e há fiz a entrega',
  ]) {
    test(`"${text}" abre o menu com todas as ações`, async () => {
      const outcome = await setup().start(text)
      expect(outcome).toMatchObject({ kind: 'continue', state: {}, step: 'menu' })
      const [menu] = outcome.kind === 'continue' ? outcome.replies : []
      expect(menu).toStartWith('*O que você quer lançar?*')
      expect(menu).toContain('📍 Cheguei')
    })
  }

  test('"@bot cancelar" não é a ocorrência de nada: cai no menu', async () => {
    expect(await setup().start('cancelar')).toMatchObject({ kind: 'continue', step: 'menu' })
  })

  test('o pedido de ocorrência pelo nome do tipo continua direto', async () => {
    const outcome = await setup().start('prorrogação de boleto 22949')
    expect(outcome).toMatchObject({ kind: 'continue' })
    expect(outcome.kind === 'continue' ? outcome.state['typeName'] : undefined).toBe(
      'Prorrogação do boleto',
    )
  })

  test('a palavra "ocorrência" abre a pergunta da nota', async () => {
    expect(await setup().start('ocorrência')).toMatchObject({ kind: 'continue', step: 'document' })
  })

  test('o comando exato segue direto, como antes', async () => {
    const t = setup()
    expect(await t.start('cheguei 22949')).toEqual({ kind: 'done', replies: ['stop-arrive'] })
    expect(t.stopBegun).toEqual(['arrive:22949'])
  })

  test('com o menu aberto, a frase que ele mandaria abrir de novo conta como "não entendi"', async () => {
    const t = setup()
    await t.start('parada 3')
    expect(await t.answer('parada 3 cheguei no local')).toMatchObject({ kind: 'not_understood' })
    expect(await t.answer('2')).toMatchObject({ kind: 'done', replies: ['stop-arrive'] })
  })
})

describe('comando dentro da pergunta de ocorrência é um pedido novo', () => {
  test('"cheguei" na lista de tipos começa a chegada, não conta como tipo errado', async () => {
    const t = setup()
    await t.start('ocorrência 22949')
    expect(await t.answer('cheguei')).toEqual({ kind: 'done', replies: ['stop-arrive'] })
    expect(t.stopBegun).toEqual(['arrive:'])
  })

  test('"cheguei 22949" na lista de notas também', async () => {
    const t = setup()
    await t.start('ocorrência')
    expect(await t.answer('cheguei 22949')).toEqual({ kind: 'done', replies: ['stop-arrive'] })
  })

  test('o número da opção continua escolhendo o tipo', async () => {
    const t = setup()
    await t.start('ocorrência 22949')
    expect(await t.answer('3')).toMatchObject({ kind: 'continue' })
  })
})
