/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.8: o despachante do comando do grupo do escritório. Texto (já sem a marcação do bot) entra, uma resposta
 * (ou nenhuma) sai: nunca lança por erro de negócio, nunca devolve telefone, e o erro inesperado só vai a log pelo nome.
 */
import { describe, expect, test } from 'bun:test'

import type {
  OfficeGroupConfirm,
  OfficeGroupConfirmOutcome,
} from '../../src/whatsapp-commands/application/office-group-confirm.use-case.js'
import type {
  OfficeGroupPreview,
  OfficeGroupPreviewInput,
  OfficeGroupPreviewOutcome,
} from '../../src/whatsapp-commands/application/office-group-preview.use-case.js'
import {
  createOfficeGroupCommandService,
  type OfficeGroupCommandInput,
} from '../../src/whatsapp-commands/application/office-group-command.service.js'
import {
  speakOfficeGroupBill,
  speakOfficeGroupCancel,
  speakOfficeGroupCommandHint,
  speakOfficeGroupConfirm,
  speakOfficeGroupPreview,
  speakOfficeGroupProcessingFailed,
  speakOfficeGroupRateLimited,
} from '../../src/whatsapp-commands/domain/office-group-speech.policy.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000000001'
const RESPONSIBLE_ID = '00000000-0000-4000-8000-0000000000a1'
const GROUP = '120363025246125486@g.us'
const PHONE = '5516988887777'
const OTHER_PHONE = '5516977776666'
const NOW = new Date('2026-12-11T15:00:00.000Z')
const EMPTY_VOLUMETRY = {
  blocked: [],
  blockedCount: 0,
  cte: 2,
  nfse: 0,
  noProfile: [],
  noProfileCount: 0,
  total: 2,
}
const PREVIEW: OfficeGroupPreviewOutcome = {
  expiresAt: new Date('2026-12-11T15:15:00.000Z'),
  kind: 'preview',
  outside: { alreadyIssued: [], ambiguous: [], nfse: [], notFound: [] },
  requestId: '00000000-0000-4000-8000-000000003801',
  shortCode: 'K7M2',
  volumetry: EMPTY_VOLUMETRY,
}
const CONFIRMED: OfficeGroupConfirmOutcome = {
  failures: [],
  issued: 2,
  kind: 'confirmed',
  requestId: PREVIEW.kind === 'preview' ? PREVIEW.requestId : '',
}

function harness(
  options: {
    confirmOutcome?: OfficeGroupConfirmOutcome
    enabled?: boolean
    group?: 'none' | 'present'
    previewError?: Error
    withBill?: boolean
    cancelResult?: boolean
  } = {},
) {
  const calls = {
    bill: [] as unknown[],
    cancel: [] as unknown[],
    confirm: [] as unknown[],
    preview: [] as OfficeGroupPreviewInput[],
  }
  const logs: { readonly fields: unknown; readonly name: string }[] = []
  const preview: OfficeGroupPreview = async (input) => {
    calls.preview.push(input)
    if (options.previewError !== undefined) throw options.previewError
    return PREVIEW
  }
  const confirm: OfficeGroupConfirm = async (input) => {
    calls.confirm.push(input)
    return options.confirmOutcome ?? CONFIRMED
  }
  const service = createOfficeGroupCommandService({
    ...(options.withBill === true
      ? {
          bill: async (input: unknown) => {
            calls.bill.push(input)
            return { kind: 'offer_expired' as const }
          },
        }
      : {}),
    cancel: async (input) => {
      calls.cancel.push(input)
      return options.cancelResult ?? true
    },
    confirm,
    findGroup: async () =>
      options.group === 'none'
        ? null
        : { enabled: options.enabled ?? true, responsibleUserId: RESPONSIBLE_ID },
    logger: { warn: (name: string, fields?: unknown) => void logs.push({ fields, name }) },
    preview,
  })
  const send = (text: string, overrides: Partial<OfficeGroupCommandInput> = {}) =>
    service.handle({
      companyId: COMPANY_ID,
      groupJid: GROUP,
      now: NOW,
      requesterPhone: PHONE,
      text,
      ...overrides,
    })
  return { calls, logs, send }
}

describe('Spec 355 T3.8 — despachante do comando do grupo do escritório', () => {
  test('emitir: chama a prévia com o responsável do cadastro e fala a prévia, marcando quem pediu', async () => {
    const { calls, send } = harness()

    const { reply } = await send('emitir 1520-1522 serie 1 emitente 2')

    expect(calls.preview).toEqual([
      {
        command: { emitterIndex: 2, numbers: [1520, 1521, 1522], series: '1' },
        companyId: COMPANY_ID,
        groupJid: GROUP,
        requesterPhone: PHONE,
        responsibleUserId: RESPONSIBLE_ID,
      },
    ])
    expect(reply).toEqual(speakOfficeGroupPreview(PREVIEW))
    expect(reply?.mentionRequester).toBe(true)
  })

  test('sim CÓDIGO: confirma com o telefone de quem escreveu e fala o resultado', async () => {
    const { calls, send } = harness()

    const { reply } = await send('sim K7M2')

    expect(calls.confirm).toEqual([
      { code: 'K7M2', companyId: COMPANY_ID, groupJid: GROUP, now: NOW, requesterPhone: PHONE },
    ])
    expect(reply).toEqual(speakOfficeGroupConfirm(CONFIRMED))
  })

  test('sim de outro telefone vira a recusa do caso de uso, sem texto próprio', async () => {
    const { send } = harness({ confirmOutcome: { kind: 'not_requester' } })

    const { reply } = await send('sim K7M2', { requesterPhone: OTHER_PHONE })

    expect(reply).toEqual(speakOfficeGroupConfirm({ kind: 'not_requester' }))
  })

  test('sim sem código, prazo de fatura inválido e emitir inválido falam a dica e não chamam nada', async () => {
    const { calls, send } = harness()

    expect((await send('sim')).reply).toEqual(
      speakOfficeGroupCommandHint({ kind: 'confirm_without_code' }),
    )
    expect((await send('faturar K7M2 10')).reply).toEqual(
      speakOfficeGroupCommandHint({ kind: 'bill_invalid_days' }),
    )
    expect((await send('emitir')).reply?.text).toContain('Faltaram')
    expect(calls.preview).toHaveLength(0)
    expect(calls.confirm).toHaveLength(0)
  })

  test('faturar sem o tratador (T4.3) responde a ajuda; com o tratador, repassa e devolve a fala dele', async () => {
    const without = harness()
    expect((await without.send('faturar K7M2 15')).reply).toEqual(
      speakOfficeGroupCommandHint({ kind: 'help' }),
    )

    const withBill = harness({ withBill: true })
    const { reply } = await withBill.send('faturar K7M2 15')
    expect(withBill.calls.bill).toEqual([
      {
        code: 'K7M2',
        companyId: COMPANY_ID,
        dueDays: 15,
        groupJid: GROUP,
        now: NOW,
        requesterPhone: PHONE,
      },
    ])
    expect(reply).toEqual(speakOfficeGroupBill({ kind: 'offer_expired' }))
  })

  test('cancelar: expira só o pedido do próprio remetente; com e sem pedido, fala curto', async () => {
    const found = harness({ cancelResult: true })
    expect((await found.send('cancelar')).reply).toEqual(speakOfficeGroupCancel(true))
    expect(found.calls.cancel).toEqual([
      { companyId: COMPANY_ID, groupJid: GROUP, now: NOW, phone: PHONE },
    ])

    const withCode = harness({ cancelResult: false })
    expect((await withCode.send('cancelar K7M2')).reply).toEqual(speakOfficeGroupCancel(false))
    expect(withCode.calls.cancel).toEqual([
      { code: 'K7M2', companyId: COMPANY_ID, groupJid: GROUP, now: NOW, phone: PHONE },
    ])
  })

  test('ajuda e texto livre do grupo ligado respondem a ajuda', async () => {
    const { send } = harness()

    expect((await send('ajuda')).reply).toEqual(speakOfficeGroupCommandHint({ kind: 'help' }))
    expect((await send('bom dia pessoal')).reply).toEqual(
      speakOfficeGroupCommandHint({ kind: 'help' }),
    )
  })

  test('grupo desligado: só comando reconhecido ouve "desligada"; o resto fica em silêncio e nada é chamado', async () => {
    const { calls, send } = harness({ enabled: false })

    expect((await send('emitir 10')).reply).toEqual(
      speakOfficeGroupConfirm({ kind: 'group_disabled' }),
    )
    expect((await send('sim K7M2')).reply).toEqual(
      speakOfficeGroupConfirm({ kind: 'group_disabled' }),
    )
    expect((await send('bom dia')).reply).toBeNull()
    expect((await send('ajuda')).reply).toBeNull()
    expect(calls.preview).toHaveLength(0)
    expect(calls.confirm).toHaveLength(0)
    expect(calls.cancel).toHaveLength(0)
  })

  test('grupo que não está no cadastro: silêncio', async () => {
    const { calls, send } = harness({ group: 'none' })

    expect((await send('emitir 10')).reply).toBeNull()
    expect(calls.preview).toHaveLength(0)
  })

  test('limite: 5 emitir por remetente por minuto; o 6º recebe a calma, o resto da janela é silêncio', async () => {
    const { calls, send } = harness()

    for (let index = 0; index < 5; index += 1) {
      expect((await send(`emitir ${100 + index}`)).reply).toEqual(speakOfficeGroupPreview(PREVIEW))
    }
    expect((await send('emitir 200')).reply).toEqual(speakOfficeGroupRateLimited())
    expect((await send('emitir 201')).reply).toBeNull()
    expect((await send('emitir 202', { now: new Date(NOW.getTime() + 59_000) })).reply).toBeNull()
    expect(calls.preview).toHaveLength(5)
  })

  test('limite: outro remetente não é afetado, a janela reabre depois de 1 minuto e sim/emitir inválido não contam', async () => {
    const { calls, send } = harness()
    for (let index = 0; index < 6; index += 1) await send(`emitir ${100 + index}`)

    expect((await send('emitir 300', { requesterPhone: OTHER_PHONE })).reply).toEqual(
      speakOfficeGroupPreview(PREVIEW),
    )
    expect((await send('sim K7M2')).reply).toEqual(speakOfficeGroupConfirm(CONFIRMED))
    const later = new Date(NOW.getTime() + 60_001)
    expect((await send('emitir 301', { now: later })).reply).toEqual(
      speakOfficeGroupPreview(PREVIEW),
    )
    expect(calls.preview.map((input) => input.requesterPhone)).toContain(OTHER_PHONE)

    const fresh = harness()
    for (let index = 0; index < 10; index += 1) await fresh.send('emitir')
    expect((await fresh.send('emitir 1')).reply).toEqual(speakOfficeGroupPreview(PREVIEW))
  })

  test('erro inesperado: fala fixa de falha, sem lançar, e o log leva só o nome do erro (nunca a mensagem nem o telefone)', async () => {
    const boom = new Error(`Failed query: insert ... params: ${PHONE},${GROUP}`)
    boom.name = 'DrizzleQueryError'
    const { logs, send } = harness({ previewError: boom })

    const { reply } = await send('emitir 10')

    // Depois do claim a reentrega vira `duplicate`: o grupo recebe a fala fixa, nunca silêncio nem a mensagem do erro.
    expect(reply).toEqual(speakOfficeGroupProcessingFailed())
    expect(reply?.text).not.toContain(PHONE)
    expect(reply?.text).not.toContain('Failed query')
    expect(logs).toHaveLength(1)
    expect(logs[0]?.fields).toEqual({ companyId: COMPANY_ID, errorName: 'DrizzleQueryError' })
    const serialized = JSON.stringify(logs)
    expect(serialized).not.toContain(PHONE)
    expect(serialized).not.toContain(GROUP)
    expect(serialized).not.toContain('Failed query')
  })

  test('nenhuma resposta carrega o telefone de quem pediu', async () => {
    const { send } = harness()
    const texts = await Promise.all(
      ['emitir 10', 'sim K7M2', 'cancelar', 'ajuda', 'sim', 'faturar K7M2 15'].map(
        async (text) => (await send(text)).reply?.text ?? '',
      ),
    )

    for (const text of texts) expect(text).not.toContain(PHONE)
  })
})
