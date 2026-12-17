/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.8: a entrada do grupo do escritório no `evolution-group-inbound`. Grupo cadastrado como do escritório
 * segue por `receiveOffice` e NUNCA pelo caminho do motorista; sem a dependência `officeGroups` nada muda. A mensagem
 * recusada (identidade, mídia, repetida) não gera nenhum efeito: nem pedido, nem resposta.
 */
import { describe, expect, test } from 'bun:test'

import {
  createEvolutionGroupIdentity,
  type EvolutionGroupDirectoryGatewayPort,
} from '../../src/whatsapp/application/evolution-group-identity.service.js'
import {
  type AdmittedGroupMessage,
  createEvolutionGroupInbound,
  type EvolutionGroupOfficePorts,
  type EvolutionMessageEvent,
} from '../../src/whatsapp/application/evolution-group-inbound.service.js'
import type { OfficeGroupCommandInput } from '../../src/whatsapp-commands/application/office-group-command.service.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000000001'
const DRIVER_ID = '00000000-0000-4000-8000-0000000000d1'
const OFFICE_GROUP = '120363025246125486@g.us'
const DRIVER_GROUP = '120363000000000099@g.us'
const BOT = '5516900000001'
const BOT_LID = '11111111111111'
const ANA = '5516988887777'
const ANA_LID = '22222222222222'
const BIA = '5516977776666'
const BIA_LID = '33333333333333'
const SHORT = '12345'
const SHORT_LID = '44444444444444'
const CONNECTION = { apiKey: 'chave', baseUrl: 'https://evolution.exemplo.com', instanceName: 'x' }
const MENTION_BOT = [`${BOT}@s.whatsapp.net`]

function message(overrides: Partial<EvolutionMessageEvent> = {}): EvolutionMessageEvent {
  return {
    chat: 'group',
    externalMessageId: 'M1',
    from: '',
    fromMe: false,
    groupJid: OFFICE_GROUP,
    mentionedJids: MENTION_BOT,
    participant: ANA,
    pushName: 'Ana',
    replyToExternalMessageId: null,
    text: `@${BOT} emitir 1520-1522`,
    timestamp: 1_800_000_000,
    type: 'message',
    ...overrides,
  }
}

/** O erro do Drizzle carrega os parâmetros da consulta: aqui, o telefone de quem escreveu. */
function boom(): Error {
  const error = new Error(`Failed query: select ... params: ${ANA},${OFFICE_GROUP}`)
  error.name = 'DrizzleQueryError'
  return error
}

function setup(
  options: {
    enabled?: boolean
    openRequestFor?: readonly string[]
    withoutOpenLookup?: boolean
    withoutOffice?: boolean
    claimed?: boolean
    failWith?: 'claim' | 'lookup'
    reply?: null | { readonly mentionRequester: boolean; readonly text: string }
  } = {},
) {
  const state = {
    claims: [] as {
      readonly providerMessageId: string
      readonly senderNumber: string
      readonly via: string
    }[],
    commands: [] as OfficeGroupCommandInput[],
    connections: 0,
    driverHandled: [] as AdmittedGroupMessage[],
    driverLookups: 0,
    logs: [] as { readonly fields: unknown; readonly message: string }[],
    order: [] as string[],
    replies: [] as { readonly mentionNumber?: string; readonly texts: readonly string[] }[],
    seen: new Set<string>(),
  }
  const gateway: EvolutionGroupDirectoryGatewayPort = {
    async getOwnerNumber() {
      return BOT
    },
    async listGroupParticipants() {
      return [
        { lid: BOT_LID, number: BOT },
        { lid: ANA_LID, number: ANA },
        { lid: BIA_LID, number: BIA },
        { lid: SHORT_LID, number: SHORT },
      ]
    },
  }
  const officeGroups: EvolutionGroupOfficePorts = {
    async claimMessage(input) {
      if (options.failWith === 'claim') throw boom()
      state.order.push('claim')
      state.claims.push({
        providerMessageId: input.providerMessageId,
        senderNumber: input.senderNumber,
        via: input.via,
      })
      if (options.claimed === false) return false
      if (state.seen.has(input.providerMessageId)) return false
      state.seen.add(input.providerMessageId)
      return true
    },
    command: {
      async handle(input) {
        state.order.push('command')
        state.commands.push(input)
        return {
          reply:
            options.reply === undefined
              ? { mentionRequester: true, text: 'resposta do escritório' }
              : options.reply,
        }
      },
    },
    async findOfficeGroup({ companyId, groupJid }) {
      return companyId === COMPANY_ID && groupJid === OFFICE_GROUP
        ? { enabled: options.enabled ?? true, groupName: 'Escritório', responsibleUserId: 'u1' }
        : null
    },
    ...(options.withoutOpenLookup === true
      ? {}
      : {
          async findOpenOfficeRequestByRequester({ phone }: { readonly phone: string }) {
            if (options.failWith === 'lookup') throw boom()
            return options.openRequestFor?.includes(phone) === true ? {} : undefined
          },
        }),
    logger: {
      warn(message, fields) {
        state.logs.push({ fields, message })
      },
    },
    reply(input) {
      state.order.push('reply')
      state.replies.push({
        ...(input.mentionNumber === undefined ? {} : { mentionNumber: input.mentionNumber }),
        texts: input.texts,
      })
    },
  }
  const inbound = createEvolutionGroupInbound({
    async findGroupDriver({ companyId, groupJid }) {
      state.driverLookups += 1
      return companyId === COMPANY_ID && groupJid === DRIVER_GROUP ? { driverId: DRIVER_ID } : null
    },
    async findOpenRequestOwner() {
      return null
    },
    async handle(admitted) {
      state.driverHandled.push(admitted)
    },
    identity: createEvolutionGroupIdentity({ gateway }),
    ...(options.withoutOffice === true ? {} : { officeGroups }),
  })
  const receive = (
    event: EvolutionMessageEvent,
    extra: {
      audio?: Parameters<typeof inbound.receive>[0]['audio']
      media?: Parameters<typeof inbound.receive>[0]['media']
      senderLid?: null | string
    } = {},
  ) =>
    inbound.receive({
      ...(extra.audio === undefined ? {} : { audio: extra.audio }),
      companyId: COMPANY_ID,
      connection: async () => {
        state.connections += 1
        return CONNECTION
      },
      event,
      ...(extra.media === undefined ? {} : { media: extra.media }),
      senderLid: extra.senderLid ?? null,
    })
  return { receive, state }
}

describe('grupo do escritório: roteamento', () => {
  test('grupo cadastrado do escritório vai ao despachante e NUNCA ao caminho do motorista', async () => {
    const { receive, state } = setup()

    expect(await receive(message())).toBe('admitted')

    expect(state.driverLookups).toBe(0)
    expect(state.driverHandled).toHaveLength(0)
    expect(state.commands).toEqual([
      {
        companyId: COMPANY_ID,
        groupJid: OFFICE_GROUP,
        groupName: 'Escritório',
        now: new Date(state.commands[0]?.now ?? 0),
        requesterPhone: ANA,
        text: 'emitir 1520-1522',
      },
    ])
  })

  test('sem `officeGroups` o comportamento é o de hoje: o grupo do escritório é desconhecido e o do motorista segue', async () => {
    const { receive, state } = setup({ withoutOffice: true })

    expect(await receive(message())).toBe('unknown_group')
    expect(await receive(message({ groupJid: DRIVER_GROUP }))).toBe('admitted')
    expect(state.driverHandled).toHaveLength(1)
    expect(state.commands).toHaveLength(0)
    expect(state.claims).toHaveLength(0)
  })

  test('grupo de motorista com `officeGroups` ligado segue pelo caminho do motorista, sem despachante', async () => {
    const { receive, state } = setup()

    expect(await receive(message({ groupJid: DRIVER_GROUP }))).toBe('admitted')

    expect(state.driverHandled).toHaveLength(1)
    expect(state.commands).toHaveLength(0)
    expect(state.claims).toHaveLength(0)
  })

  test('grupo que não é de ninguém continua desconhecido', async () => {
    const { receive } = setup()

    expect(await receive(message({ groupJid: '120363111111111111@g.us' }))).toBe('unknown_group')
  })
})

describe('grupo do escritório: admissão e efeitos', () => {
  test('a mensagem admitida grava o claim ANTES do despachante e responde uma mensagem marcando quem pediu', async () => {
    const { receive, state } = setup()

    await receive(message())

    expect(state.order).toEqual(['claim', 'command', 'reply'])
    expect(state.claims).toEqual([{ providerMessageId: 'M1', senderNumber: ANA, via: 'mention' }])
    expect(state.replies).toEqual([{ mentionNumber: ANA, texts: ['resposta do escritório'] }])
  })

  test('resposta que não marca ninguém (ajuda) sai sem mentionNumber; sem resposta nada sai', async () => {
    const help = setup({ reply: { mentionRequester: false, text: 'ajuda' } })
    await help.receive(message())
    expect(help.state.replies).toEqual([{ texts: ['ajuda'] }])

    const silent = setup({ reply: null })
    expect(await silent.receive(message())).toBe('admitted')
    expect(silent.state.replies).toHaveLength(0)
  })

  test('mensagem repetida (reentrega do Evolution) não gera efeito', async () => {
    const { receive, state } = setup()

    expect(await receive(message())).toBe('admitted')
    expect(await receive(message())).toBe('duplicate')

    expect(state.commands).toHaveLength(1)
    expect(state.replies).toHaveLength(1)
  })

  test('mensagem não endereçada ao bot é ignorada sem claim: nem toda conversa do grupo vira linha', async () => {
    const { receive, state } = setup()

    expect(await receive(message({ mentionedJids: [], text: 'bom dia pessoal' }))).toBe(
      'not_addressed',
    )

    expect(state.claims).toHaveLength(0)
    expect(state.commands).toHaveLength(0)
  })

  test('o próprio número do bot não é atendido', async () => {
    const { receive, state } = setup()

    expect(await receive(message({ participant: BOT }))).toBe('own_number')
    expect(state.claims).toHaveLength(0)
  })

  test('mensagem do próprio número é ignorada antes de tudo', async () => {
    const { receive, state } = setup()

    expect(await receive(message({ fromMe: true }))).toBe('from_me')
    expect(state.connections).toBe(0)
    expect(state.claims).toHaveLength(0)
  })
})

describe('grupo do escritório: identidade recusada antes de qualquer efeito', () => {
  test('@lid que o Evolution não traduz: identity_unavailable, sem claim, comando nem resposta', async () => {
    const { receive, state } = setup()

    const outcome = await receive(message({ participant: '' }), { senderLid: '99999999999999' })

    expect(outcome).toBe('identity_unavailable')
    expect(state.claims).toHaveLength(0)
    expect(state.commands).toHaveLength(0)
    expect(state.replies).toHaveLength(0)
  })

  test('@lid traduzido para um número válido é aceito', async () => {
    const { receive, state } = setup()

    expect(await receive(message({ participant: '' }), { senderLid: ANA_LID })).toBe('admitted')
    expect(state.commands[0]?.requesterPhone).toBe(ANA)
  })

  test('remetente sem 10 a 15 dígitos (curto, longo, vazio) é recusado, mesmo marcando o bot', async () => {
    for (const participant of ['12345', SHORT, '5516988887777123456', '']) {
      const { receive, state } = setup()
      const lid = participant === SHORT ? SHORT_LID : null

      expect(
        await receive(message({ participant: participant === SHORT ? '' : participant }), {
          senderLid: lid,
        }),
      ).toBe('identity_unavailable')
      expect(state.claims).toHaveLength(0)
      expect(state.commands).toHaveLength(0)
      expect(state.replies).toHaveLength(0)
    }
  })

  test('mídia, áudio, edição e protocolo (sem texto) viram no_text sem chamar o Evolution nem gravar nada', async () => {
    const { receive, state } = setup()

    expect(
      await receive(message({ text: null }), {
        media: { caption: null, kind: 'image', mimeType: 'image/jpeg' },
      }),
    ).toBe('no_text')
    expect(
      await receive(message({ text: null }), {
        audio: { mimeType: 'audio/ogg', quotedParticipant: null, seconds: 3 },
      }),
    ).toBe('no_text')
    expect(await receive(message({ text: null }))).toBe('no_text')
    expect(await receive(message({ text: '   ' }))).toBe('no_text')

    expect(state.connections).toBe(0)
    expect(state.claims).toHaveLength(0)
    expect(state.commands).toHaveLength(0)
  })
})

describe('grupo do escritório: falha de banco na admissão (revisão final item 4)', () => {
  test.each([
    ['a consulta do pedido aberto', 'lookup'],
    ['o claim da mensagem', 'claim'],
  ] as const)(
    'erro em %s: identity_unavailable, sem comando nem resposta e o log leva só o nome',
    async (_, failWith) => {
      const { receive, state } = setup({ failWith, openRequestFor: [ANA] })

      const outcome = await receive(message())

      expect(outcome).toBe('identity_unavailable')
      expect(state.commands).toHaveLength(0)
      expect(state.replies).toHaveLength(0)
      expect(state.logs).toHaveLength(1)
      expect(state.logs[0]?.fields).toEqual({
        companyId: COMPANY_ID,
        errorName: 'DrizzleQueryError',
      })
      const serialized = JSON.stringify(state.logs)
      expect(serialized).not.toContain(ANA)
      expect(serialized).not.toContain(OFFICE_GROUP)
      expect(serialized).not.toContain('Failed query')
    },
  )
})

describe('grupo do escritório: dono do pedido aberto', () => {
  test('quem tem pedido aberto responde sem marcar o bot (owner_reply)', async () => {
    const { receive, state } = setup({ openRequestFor: [ANA] })

    expect(await receive(message({ mentionedJids: [], text: 'sim K7M2' }))).toBe('admitted')

    expect(state.claims[0]?.via).toBe('owner_reply')
    expect(state.commands[0]?.text).toBe('sim K7M2')
  })

  test('outra pessoa, sem pedido aberto, não confirma sem marcar o bot', async () => {
    const { receive, state } = setup({ openRequestFor: [ANA] })

    expect(await receive(message({ mentionedJids: [], participant: BIA, text: 'sim K7M2' }))).toBe(
      'not_addressed',
    )

    expect(state.claims).toHaveLength(0)
    expect(state.commands).toHaveLength(0)
  })

  test('sem a consulta de pedido aberto (dependência ausente) ninguém responde sem marcar', async () => {
    const { receive, state } = setup({ openRequestFor: [ANA], withoutOpenLookup: true })

    expect(await receive(message({ mentionedJids: [], text: 'sim K7M2' }))).toBe('not_addressed')
    expect(state.commands).toHaveLength(0)
  })

  test('grupo desligado: ninguém é dono de pedido; só a marcação chega ao despachante, que decide a resposta', async () => {
    const { receive, state } = setup({ enabled: false, openRequestFor: [ANA] })

    expect(await receive(message({ mentionedJids: [], text: 'sim K7M2' }))).toBe('not_addressed')
    expect(state.commands).toHaveLength(0)

    expect(await receive(message({ externalMessageId: 'M2', text: `@${BOT} sim K7M2` }))).toBe(
      'admitted',
    )
    expect(state.commands).toHaveLength(1)
  })
})
