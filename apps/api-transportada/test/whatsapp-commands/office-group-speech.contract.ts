/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.7 (D4–D6): os textos do bot no grupo do escritório, no padrão da spec 300 (`ícone *título*`, corpo,
 * `➡️ _Próximo passo:_`). Os textos esperados são escritos à mão. Propriedades: sem telefone, sem documento inteiro,
 * sem erro técnico, até 1500 caracteres, no máximo 10 números por motivo com "e mais K".
 */
import { describe, expect, test } from 'bun:test'

import type { OfficeGroupCommand } from '../../src/whatsapp-commands/domain/office-group-command.policy.js'
import type { OfficeGroupBillingOutcome } from '../../src/whatsapp-commands/application/office-group-billing.use-case.js'
import type { OfficeGroupConfirmOutcome } from '../../src/whatsapp-commands/application/office-group-confirm.use-case.js'
import type { OfficeGroupPreviewOutcome } from '../../src/whatsapp-commands/application/office-group-preview.use-case.js'
import type { IssuanceVolumetry } from '../../src/whatsapp-commands/domain/issuance-volumetry.policy.js'
import {
  speakOfficeGroupBill,
  speakOfficeGroupBilled,
  speakOfficeGroupBillingRefusal,
  speakOfficeGroupCancel,
  speakOfficeGroupCommandHint,
  speakOfficeGroupConfirm,
  speakOfficeGroupPreview,
  speakOfficeGroupProcessingFailed,
  speakOfficeGroupRateLimited,
  speakOfficeGroupSettlement,
} from '../../src/whatsapp-commands/domain/office-group-speech.policy.js'

const MAX_CHARS = 1500
const EXPIRES_AT = new Date('2026-12-11T15:15:00.000Z')

const EMPTY_VOLUMETRY: IssuanceVolumetry = {
  blocked: [],
  blockedCount: 0,
  cte: 0,
  nfse: 0,
  noProfile: [],
  noProfileCount: 0,
  total: 0,
}
const EMPTY_OUTSIDE = { alreadyIssued: [], ambiguous: [], nfse: [], notFound: [] }

function preview(
  overrides: Partial<Extract<OfficeGroupPreviewOutcome, { kind: 'preview' }>> = {},
): OfficeGroupPreviewOutcome {
  return {
    expiresAt: EXPIRES_AT,
    kind: 'preview',
    outside: EMPTY_OUTSIDE,
    requestId: '00000000-0000-4000-8000-000000003701',
    shortCode: 'K7M2',
    volumetry: { ...EMPTY_VOLUMETRY, cte: 9, total: 9 },
    ...overrides,
  }
}

function numbers(from: number, count: number): string[] {
  return Array.from({ length: count }, (_, index) => String(from + index))
}

describe('Spec 355 T3.7 — a prévia do grupo do escritório', () => {
  test('só CT-e: contagem, código e a instrução com os 15 minutos', () => {
    expect(speakOfficeGroupPreview(preview())).toEqual({
      mentionRequester: true,
      text: [
        '📋 *Prévia da emissão*',
        '9 CT-e para emitir.',
        '',
        'Pedido *K7M2*',
        '➡️ _Próximo passo:_ responda `sim K7M2` em até 15 minutos. Só quem pediu confirma.',
      ].join('\n'),
    })
  })

  test('bloqueadas por motivo, sem perfil e as listas de fora, cada uma no seu balde', () => {
    const text = speakOfficeGroupPreview(
      preview({
        outside: {
          alreadyIssued: [1500],
          ambiguous: [],
          nfse: [
            { number: '1530', reason: 'nfse_via_panel' },
            { number: '1531', reason: 'nfse_via_panel' },
          ],
          notFound: [1599, 1600],
        },
        volumetry: {
          blocked: [{ numbers: ['1521'], reason: 'CTE_BATCH_DOCUMENT_MISSING_WEIGHT' }],
          blockedCount: 1,
          cte: 9,
          nfse: 0,
          noProfile: [{ numbers: ['1522', '1523'], reason: 'unmatched' }],
          noProfileCount: 2,
          total: 12,
        },
      }),
    ).text
    expect(text).toBe(
      [
        '📋 *Prévia da emissão*',
        '9 CT-e para emitir.',
        'Bloqueadas:',
        '• Sem peso da carga: 1521',
        'Sem perfil de emissão:',
        '• Nenhum perfil automático casa com a nota (perfil manual só se usa pelo painel): 1522, 1523',
        'Fora do pedido:',
        '• NFS-e (emita pelo painel): 1530, 1531',
        '• Não encontradas: 1599, 1600',
        '• Já emitidas: 1500',
        '',
        'Pedido *K7M2*',
        '➡️ _Próximo passo:_ responda `sim K7M2` em até 15 minutos. Só quem pediu confirma.',
      ].join('\n'),
    )
  })

  test('motivo sem rótulo cai no texto genérico, nunca no código', () => {
    const { text } = speakOfficeGroupPreview(
      preview({
        volumetry: {
          ...EMPTY_VOLUMETRY,
          blocked: [{ numbers: ['1521'], reason: 'CTE_ALGO_NOVO' }],
          blockedCount: 1,
          cte: 1,
          total: 2,
        },
      }),
    )
    expect(text).toContain('• Outro motivo — confira no painel: 1521')
    expect(text).not.toContain('CTE_ALGO_NOVO')
  })

  test('mais de 10 números por motivo viram "e mais K"', () => {
    const { text } = speakOfficeGroupPreview(
      preview({
        outside: { ...EMPTY_OUTSIDE, notFound: numbers(2000, 13).map(Number) },
      }),
    )
    expect(text).toContain(
      '• Não encontradas: 2000, 2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008, 2009 e mais 3',
    )
    expect(text).not.toContain('2010')
  })

  test('needs_emitter: lista numerada dos emitentes com os 4 últimos dígitos e o exemplo de reenvio', () => {
    expect(
      speakOfficeGroupPreview({
        ambiguous: [
          { candidates: [], number: 1520 },
          { candidates: [], number: 1521 },
        ],
        emitters: [
          { emitterKey: 'k1', index: 1, name: 'ACME *LTDA*', taxIdLast4: '1234' },
          { emitterKey: 'k2', index: 2, name: 'Beta Transportes', taxIdLast4: '5678' },
        ],
        kind: 'needs_emitter',
      }),
    ).toEqual({
      mentionRequester: true,
      text: [
        '🤔 *Esses números existem em mais de um emitente.*',
        'Números: 1520, 1521',
        '*1* - ACME LTDA · final 1234',
        '*2* - Beta Transportes · final 5678',
        '➡️ _Próximo passo:_ mande de novo com o emitente, por exemplo `emitir 1520-1540 emitente 2`.',
      ].join('\n'),
    })
  })

  test('needs_emitter com um número só fala no singular', () => {
    const { text } = speakOfficeGroupPreview({
      ambiguous: [{ candidates: [], number: 1520 }],
      emitters: [{ emitterKey: 'k1', index: 1, name: 'ACME', taxIdLast4: '1234' }],
      kind: 'needs_emitter',
    })
    expect(text.split('\n').slice(0, 2)).toEqual([
      '🤔 *Esse número existe em mais de um emitente.*',
      'Números: 1520',
    ])
  })

  test('nothing_to_issue conta os baldes', () => {
    expect(
      speakOfficeGroupPreview({
        kind: 'nothing_to_issue',
        outside: { ...EMPTY_OUTSIDE, nfse: [{ number: '1530', reason: 'nfse_via_panel' }] },
        volumetry: EMPTY_VOLUMETRY,
      }),
    ).toEqual({
      mentionRequester: true,
      text: [
        '🚫 *Nenhuma dessas notas pode ser emitida agora.*',
        'Fora do pedido:',
        '• NFS-e (emita pelo painel): 1530',
        '➡️ _Próximo passo:_ confira os números e mande `emitir` de novo.',
      ].join('\n'),
    })
  })

  test('invalid_emitter_index: o intervalo válido, ou o emitente único', () => {
    expect(speakOfficeGroupPreview({ emitterCount: 3, kind: 'invalid_emitter_index' }).text).toBe(
      [
        '🤔 *Esse emitente não existe.*',
        'Escolha de 1 a 3.',
        '➡️ _Próximo passo:_ mande de novo o comando com um emitente da lista.',
      ].join('\n'),
    )
    expect(speakOfficeGroupPreview({ emitterCount: 1, kind: 'invalid_emitter_index' }).text).toBe(
      [
        '🤔 *Esse emitente não existe.*',
        'Só existe 1 emitente: use `emitente 1`.',
        '➡️ _Próximo passo:_ mande de novo o comando com um emitente da lista.',
      ].join('\n'),
    )
  })

  test('responsible_invalid pede o administrador', () => {
    expect(speakOfficeGroupPreview({ kind: 'responsible_invalid' })).toEqual({
      mentionRequester: true,
      text: [
        '🔒 *Este grupo está sem responsável ativo.*',
        '➡️ _Próximo passo:_ avise o administrador.',
      ].join('\n'),
    })
  })
})

describe('Spec 355 T3.7 — a confirmação do grupo do escritório', () => {
  const REFUSALS: readonly [OfficeGroupConfirmOutcome['kind'], string][] = [
    [
      'not_requester',
      '🔒 *Só quem pediu a emissão pode confirmar.*\n➡️ _Próximo passo:_ peça a quem mandou o `emitir`, ou mande o seu.',
    ],
    [
      'expired',
      '⌛ *Esse pedido venceu.* A prévia vale 15 minutos.\n➡️ _Próximo passo:_ mande o comando `emitir` de novo.',
    ],
    [
      'group_disabled',
      '🔒 *A emissão por este grupo está desligada.*\n➡️ _Próximo passo:_ fale com o administrador.',
    ],
    [
      'responsible_invalid',
      '🔒 *Este grupo está sem responsável ativo.*\n➡️ _Próximo passo:_ avise o administrador.',
    ],
    [
      'responsible_changed',
      '⚠️ *O responsável do grupo mudou desde a prévia.* Nada foi emitido.\n➡️ _Próximo passo:_ mande o comando `emitir` de novo.',
    ],
    [
      'code_not_found',
      '🤔 *Não achei esse código.*\n➡️ _Próximo passo:_ confira o código da prévia, ou mande o comando `emitir` de novo.',
    ],
    [
      'changed',
      '⚠️ *As notas mudaram desde a prévia, e nada foi emitido.*\n➡️ _Próximo passo:_ mande o comando `emitir` de novo.',
    ],
    ['already_confirmed', '👍 *Esse pedido já foi enviado.*'],
    ['in_progress', '⏳ *Esse pedido já está sendo enviado.* Aviso aqui quando a SEFAZ responder.'],
  ]

  for (const [kind, expected] of REFUSALS) {
    test(`${kind}`, () => {
      expect(speakOfficeGroupConfirm({ kind } as OfficeGroupConfirmOutcome)).toEqual({
        mentionRequester: true,
        text: expected,
      })
    })
  }

  test('enviado: aviso quando a SEFAZ responder', () => {
    expect(
      speakOfficeGroupConfirm({ failures: [], issued: 2, kind: 'confirmed', requestId: 'r' }),
    ).toEqual({
      mentionRequester: true,
      text: '✅ *Enviado.* Aviso aqui quando a SEFAZ responder.',
    })
  })

  test('enviado com falha na criação: conta, sem o motivo técnico', () => {
    const { text } = speakOfficeGroupConfirm({
      failures: [
        { documentKind: 'cte_batch', label: 'Lote 1', reason: 'Error: ECONNRESET at node:net:12' },
      ],
      issued: 1,
      kind: 'confirmed',
      requestId: 'r',
    })
    expect(text).toBe(
      [
        '✅ *Enviado.* Aviso aqui quando a SEFAZ responder.',
        '⚠️ 1 documento não saiu. Confira no painel.',
      ].join('\n'),
    )
  })

  test('nada saiu', () => {
    const { text } = speakOfficeGroupConfirm({
      failures: [
        { documentKind: 'cte_batch', label: 'Lote 1', reason: 'x' },
        { documentKind: 'cte_batch', label: 'Lote 2', reason: 'y' },
      ],
      issued: 0,
      kind: 'confirmed',
      requestId: 'r',
    })
    expect(text).toBe(
      ['🚫 *Nenhum documento saiu.*', '➡️ _Próximo passo:_ confira no painel.'].join('\n'),
    )
  })
})

describe('Spec 355 T3.7 — ajuda e comando mal formado', () => {
  type Hint = Parameters<typeof speakOfficeGroupCommandHint>[0]
  const emitInvalid = (reason: string, detail?: string): Hint =>
    ({ ...(detail === undefined ? {} : { detail }), kind: 'emit_invalid', reason }) as Hint

  test('help não marca ninguém e lista os comandos', () => {
    expect(speakOfficeGroupCommandHint({ kind: 'help' })).toEqual({
      mentionRequester: false,
      text: [
        '🤖 *Comandos do escritório*',
        '• `emitir 1520-1540` — prévia dos CT-e dessas notas (aceita lista: `1520, 1525`)',
        '• `sim CÓDIGO` — confirma a prévia',
        '• `faturar CÓDIGO 7`, `15` ou `30` — fatura os CT-e autorizados',
        '➡️ _Próximo passo:_ mande `emitir` e os números das notas.',
      ].join('\n'),
    })
  })

  test('sim sem código', () => {
    expect(speakOfficeGroupCommandHint({ kind: 'confirm_without_code' })).toEqual({
      mentionRequester: true,
      text: [
        '🤔 *Faltou o código do pedido.*',
        '➡️ _Próximo passo:_ responda `sim CÓDIGO`, com o código que veio na prévia.',
      ].join('\n'),
    })
  })

  test('faturar com prazo inválido', () => {
    expect(speakOfficeGroupCommandHint({ kind: 'bill_invalid_days' })).toEqual({
      mentionRequester: true,
      text: [
        '🤔 *Vencimento inválido.* Escolha 7, 15 ou 30 dias.',
        '➡️ _Próximo passo:_ responda `faturar CÓDIGO 15`, por exemplo.',
      ].join('\n'),
    })
  })

  const CASES: readonly [string, Hint, string][] = [
    [
      'empty',
      emitInvalid('empty'),
      '🤔 *Faltaram os números das notas.*\n➡️ _Próximo passo:_ mande `emitir 1520-1540` ou `emitir 1520, 1525`.',
    ],
    [
      'invalid_token com o trecho',
      emitInvalid('invalid_token', '15a2'),
      '🤔 *Não entendi `15a2`.* Use só números e faixas, como `1520-1540`.\n➡️ _Próximo passo:_ mande o comando `emitir` de novo.',
    ],
    [
      'invalid_token sem o trecho',
      emitInvalid('invalid_token'),
      '🤔 *Não entendi um dos itens.* Use só números e faixas, como `1520-1540`.\n➡️ _Próximo passo:_ mande o comando `emitir` de novo.',
    ],
    [
      'inverted_range',
      emitInvalid('inverted_range', '1540-1520'),
      '🤔 *A faixa `1540-1520` está invertida.* Escreva do menor para o maior.\n➡️ _Próximo passo:_ mande o comando `emitir` de novo.',
    ],
    [
      'range_too_large',
      emitInvalid('range_too_large', '1-9000'),
      '🤔 *A faixa `1-9000` passa de 500 notas.* Divida em comandos menores.\n➡️ _Próximo passo:_ mande o comando `emitir` de novo.',
    ],
    [
      'too_many',
      emitInvalid('too_many'),
      '🤔 *Mais de 500 notas num comando.* Divida em comandos menores.\n➡️ _Próximo passo:_ mande o comando `emitir` de novo.',
    ],
    [
      'duplicate_keyword',
      emitInvalid('duplicate_keyword', 'emitente'),
      '🤔 *`emitente` apareceu duas vezes.*\n➡️ _Próximo passo:_ mande o comando `emitir` de novo.',
    ],
    [
      'invalid_emitter',
      emitInvalid('invalid_emitter', 'abc'),
      '🤔 *Emitente inválido: `abc`.* Use o número da lista, como `emitente 2`.\n➡️ _Próximo passo:_ mande o comando `emitir` de novo.',
    ],
    [
      'invalid_series',
      emitInvalid('invalid_series', 'xx'),
      '🤔 *Série inválida: `xx`.* Use só o número, como `serie 1`.\n➡️ _Próximo passo:_ mande o comando `emitir` de novo.',
    ],
  ]
  for (const [name, command, expected] of CASES) {
    test(`emit_invalid ${name}`, () => {
      expect(speakOfficeGroupCommandHint(command)).toEqual({
        mentionRequester: true,
        text: expected,
      })
    })
  }

  test('o trecho digitado perde marcador, arroba, mais e número comprido, e é cortado', () => {
    const { text } = speakOfficeGroupCommandHint(
      emitInvalid('invalid_token', '+5511987654321@lid*x*`y`_z_'),
    )
    expect(text).not.toMatch(/\+|@|\d{9,}|lid/)
    const long = speakOfficeGroupCommandHint(emitInvalid('invalid_token', 'a'.repeat(300))).text
    expect(long.length).toBeLessThan(300)
  })
})

describe('Spec 355 T3.7 (Fase 4) — resumo, fatura e recusas', () => {
  test('resumo com oferta de fatura', () => {
    expect(
      speakOfficeGroupSettlement({
        authorized: 8,
        billingOffer: { code: 'K7M2' },
        pending: 1,
        rejected: [
          { number: '1520', reason: 'Rejeição 539: duplicidade de CT-e' },
          { number: '1521', reason: '' },
        ],
      }),
    ).toEqual({
      mentionRequester: true,
      text: [
        '📊 *Resumo da emissão*',
        '✅ 8 autorizados',
        '❌ 2 rejeitados:',
        '• NF 1520: Rejeição 539: duplicidade de CT-e',
        '• NF 1521: sem motivo informado',
        '⏳ 1 pendente: ainda sem resposta da SEFAZ',
        '',
        '💰 *Faturar os 8 CT-e autorizados?*',
        '➡️ _Próximo passo:_ responda `faturar K7M2 <7|15|30>`, com o vencimento em dias. Vale 24 horas.',
      ].join('\n'),
    })
  })

  test('resumo no singular e sem oferta: fatura pelo painel', () => {
    expect(speakOfficeGroupSettlement({ authorized: 1, pending: 0, rejected: [] }).text).toBe(
      [
        '📊 *Resumo da emissão*',
        '✅ 1 autorizado',
        '',
        '➡️ _Próximo passo:_ fature pelo painel.',
      ].join('\n'),
    )
  })

  test('resumo sem nenhum autorizado: sem oferta e sem fatura', () => {
    expect(
      speakOfficeGroupSettlement({
        authorized: 0,
        pending: 2,
        rejected: [{ number: '1520', reason: 'Rejeição 539' }],
      }).text,
    ).toBe(
      [
        '📊 *Resumo da emissão*',
        'Nenhum CT-e autorizado.',
        '❌ 1 rejeitado:',
        '• NF 1520: Rejeição 539',
        '⏳ 2 pendentes: ainda sem resposta da SEFAZ',
        '',
        '➡️ _Próximo passo:_ confira pelo painel.',
      ].join('\n'),
    )
  })

  test('rejeitados passam de 10: "e mais K" e motivo sem número comprido', () => {
    const { text } = speakOfficeGroupSettlement({
      authorized: 0,
      pending: 0,
      rejected: numbers(3000, 14).map((number) => ({
        number,
        reason: `chave 35261212345678000190570010000015201000015201 inválida`,
      })),
    })
    expect(text).toContain('❌ 14 rejeitados:')
    expect(text).toContain('• NF 3009: chave … inválida')
    expect(text).not.toContain('NF 3010')
    expect(text).toContain('• e mais 4')
  })

  test('fatura: número, tomador, valor em centavos e vencimento por fatura', () => {
    expect(
      speakOfficeGroupBilled({
        invoices: [
          { amountCents: 784064n, dueDate: '2026-12-26', number: '123', takerName: 'Cliente *A*' },
          { amountCents: 5n, dueDate: '2027-01-05', number: '124', takerName: 'Cliente B' },
        ],
      }),
    ).toEqual({
      mentionRequester: true,
      text: [
        '🧾 *Faturado.*',
        '• Fatura `123` · Cliente A · R$ 7.840,64 · vence em 26/12/2026',
        '• Fatura `124` · Cliente B · R$ 0,05 · vence em 05/01/2027',
        '➡️ _Próximo passo:_ confira as faturas no painel.',
      ].join('\n'),
    })
  })

  test('mais de 10 faturas: "e mais K"', () => {
    const { text } = speakOfficeGroupBilled({
      invoices: numbers(100, 12).map((number) => ({
        amountCents: 100n,
        dueDate: '2026-12-26',
        number,
        takerName: 'Cliente',
      })),
    })
    expect(text).toContain('• Fatura `109`')
    expect(text).not.toContain('`110`')
    expect(text).toContain('• e mais 2')
  })

  test('recusas da fatura', () => {
    expect(speakOfficeGroupBillingRefusal('already_billed')).toEqual({
      mentionRequester: true,
      text: '👍 *Esses CT-e já foram faturados.*\n➡️ _Próximo passo:_ confira as faturas no painel.',
    })
    expect(speakOfficeGroupBillingRefusal('offer_expired')).toEqual({
      mentionRequester: true,
      text: '⌛ *A oferta de fatura venceu.*\n➡️ _Próximo passo:_ fature pelo painel.',
    })
    expect(speakOfficeGroupBillingRefusal('forbidden')).toEqual({
      mentionRequester: true,
      text: '🔒 *O responsável do grupo não tem permissão para faturar.*\n➡️ _Próximo passo:_ fature pelo painel, ou avise o administrador.',
    })
  })
})

describe('Spec 355 T3.7 — propriedades de todo texto do grupo', () => {
  const HOSTILE = 'Fulano +5511987654321 12345678000190 @lid'
  const TECHNICAL = 'Error: boom\n    at run (/app/src/x.ts:1:1)'
  const bigVolumetry: IssuanceVolumetry = {
    blocked: Object.keys({
      CTE_BATCH_DOCUMENT_ALREADY_LINKED: 1,
      CTE_BATCH_DOCUMENT_DUPLICATED: 1,
      CTE_BATCH_DOCUMENT_LINKED_TO_NFSE: 1,
      CTE_BATCH_DOCUMENT_MISSING_MUNICIPALITY: 1,
      CTE_BATCH_DOCUMENT_MISSING_PARTY: 1,
      CTE_BATCH_DOCUMENT_MISSING_TOTAL: 1,
      CTE_BATCH_DOCUMENT_MISSING_WEIGHT: 1,
      CTE_BATCH_DOCUMENT_MUNICIPAL_SERVICE: 1,
      CTE_BATCH_DOCUMENT_NOT_AUTHORIZED: 1,
      CTE_BATCH_DOCUMENT_OUTPUT_NFSE: 1,
      CTE_BATCH_DOCUMENT_SUMMARY_ONLY: 1,
      CTE_PROFILE_NFSE_PROFILE_NOT_ACTIVE: 1,
      CTE_PROFILE_RULE_NOT_IN_FORCE: 1,
      NFSE_CREDENTIAL_MISSING: 1,
      NFSE_FISCAL_SETTINGS_MISSING: 1,
    }).map((reason, index) => ({ numbers: numbers(100000 + index * 20, 20), reason })),
    blockedCount: 300,
    cte: 50,
    nfse: 0,
    noProfile: ['ambiguous', 'city_not_covered', 'not_cnpj', 'unmatched'].map((reason, index) => ({
      numbers: numbers(200000 + index * 20, 20),
      reason,
    })),
    noProfileCount: 80,
    total: 430,
  }

  const everyText = (): string[] => {
    const outcomes: OfficeGroupPreviewOutcome[] = [
      preview(),
      preview({
        outside: {
          alreadyIssued: numbers(1, 500).map(Number),
          ambiguous: [],
          nfse: numbers(600, 500).map((number) => ({ number, reason: 'nfse_via_panel' as const })),
          notFound: numbers(1200, 500).map(Number),
        },
        volumetry: bigVolumetry,
      }),
      {
        kind: 'nothing_to_issue',
        outside: {
          alreadyIssued: numbers(1, 500).map(Number),
          ambiguous: [],
          nfse: numbers(600, 500).map((number) => ({ number, reason: 'nfse_via_panel' as const })),
          notFound: numbers(1200, 500).map(Number),
        },
        volumetry: bigVolumetry,
      },
      {
        ambiguous: numbers(1, 500).map((number) => ({ candidates: [], number: Number(number) })),
        emitters: Array.from({ length: 40 }, (_, index) => ({
          emitterKey: `k${index}`,
          index: index + 1,
          name: `${HOSTILE} ${'Nome muito comprido '.repeat(5)}`,
          taxIdLast4: '1234',
        })),
        kind: 'needs_emitter',
      },
      { emitterCount: 30, kind: 'invalid_emitter_index' },
      { kind: 'responsible_invalid' },
    ]
    const confirms: OfficeGroupConfirmOutcome[] = [
      {
        failures: [{ documentKind: 'cte_batch', label: 'L', reason: TECHNICAL }],
        issued: 1,
        kind: 'confirmed',
        requestId: 'r',
      },
      ...(
        [
          'already_confirmed',
          'changed',
          'code_not_found',
          'expired',
          'group_disabled',
          'in_progress',
          'not_requester',
          'responsible_changed',
          'responsible_invalid',
        ] as const
      ).map((kind) => ({ kind }) as OfficeGroupConfirmOutcome),
    ]
    const hints: OfficeGroupCommand[] = [
      { kind: 'help' },
      { kind: 'confirm_without_code' },
      { kind: 'bill_invalid_days' },
      { detail: HOSTILE, kind: 'emit_invalid', reason: 'invalid_token' },
      { detail: HOSTILE, kind: 'emit_invalid', reason: 'invalid_series' },
    ]
    return [
      ...outcomes.map((outcome) => speakOfficeGroupPreview(outcome).text),
      ...confirms.map((outcome) => speakOfficeGroupConfirm(outcome).text),
      ...hints.map(
        (command) =>
          speakOfficeGroupCommandHint(command as Parameters<typeof speakOfficeGroupCommandHint>[0])
            .text,
      ),
      speakOfficeGroupSettlement({
        authorized: 3,
        billingOffer: { code: 'K7M2' },
        pending: 1,
        rejected: numbers(1, 40).map((number) => ({ number, reason: HOSTILE.repeat(5) })),
      }).text,
      speakOfficeGroupBilled({
        invoices: numbers(1, 40).map((number) => ({
          amountCents: 123456789012n,
          dueDate: '2026-12-26',
          number,
          takerName: `${HOSTILE} ${'Tomador '.repeat(20)}`,
        })),
      }).text,
      speakOfficeGroupBillingRefusal('already_billed').text,
      speakOfficeGroupBillingRefusal('offer_expired').text,
      speakOfficeGroupBillingRefusal('forbidden').text,
    ]
  }

  test('nenhum texto passa do limite seguro do WhatsApp', () => {
    for (const text of everyText()) expect(text.length).toBeLessThanOrEqual(MAX_CHARS)
  })

  test('nenhum texto traz telefone, documento inteiro, jid, erro ou stack', () => {
    for (const text of everyText()) {
      expect(text).not.toContain('+55')
      expect(text).not.toContain('@lid')
      expect(text).not.toContain('@s.whatsapp.net')
      expect(text).not.toContain('@g.us')
      expect(text).not.toMatch(/\d{11,}/)
      expect(text).not.toMatch(/\bError\b|\bat run\b|\.ts:\d/)
      expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)
    }
  })
})

describe('Spec 355 T3.8 — cancelar e limite de pedidos', () => {
  test('cancelar um pedido aberto: texto curto, marca quem pediu', () => {
    expect(speakOfficeGroupCancel(true)).toEqual({
      mentionRequester: true,
      text: '🛑 *Pedido cancelado.*',
    })
  })

  test('cancelar sem pedido aberto seu: texto curto, marca quem pediu', () => {
    expect(speakOfficeGroupCancel(false)).toEqual({
      mentionRequester: true,
      text: '🤔 *Não há pedido aberto seu aqui.*',
    })
  })

  test('limite de prévias por minuto: pede calma e diz o que fazer', () => {
    expect(speakOfficeGroupRateLimited()).toEqual({
      mentionRequester: true,
      text: '⏳ *Calma.* Muitos pedidos seguidos.\n➡️ _Próximo passo:_ espere 1 minuto e mande `emitir` de novo.',
    })
  })
})

describe('Spec 355 revisão final item 5 — a fala da falha inesperada', () => {
  test('texto fixo e tipado: diz para tentar de novo ou usar o painel, marca quem pediu', () => {
    expect(speakOfficeGroupProcessingFailed()).toEqual({
      mentionRequester: true,
      text: '⚠️ *Não consegui processar agora.*\n➡️ _Próximo passo:_ tente de novo em instantes ou use o painel.',
    })
  })
})

describe('Spec 355 T4.3 — a fala do resultado do `faturar`', () => {
  const invoice = {
    amountCents: 784064n,
    dueDate: '2026-12-26',
    number: '123',
    takerName: 'Cliente A',
  }

  test('billed fala as faturas; already_billed e as recusas reaproveitam a fala fixa', () => {
    expect(speakOfficeGroupBill({ invoices: [invoice], kind: 'billed' })).toEqual(
      speakOfficeGroupBilled({ invoices: [invoice] }),
    )
    expect(speakOfficeGroupBill({ invoices: [invoice], kind: 'already_billed' })).toEqual(
      speakOfficeGroupBillingRefusal('already_billed'),
    )
    expect(speakOfficeGroupBill({ kind: 'offer_expired' })).toEqual(
      speakOfficeGroupBillingRefusal('offer_expired'),
    )
    expect(speakOfficeGroupBill({ kind: 'no_billing_permission' })).toEqual(
      speakOfficeGroupBillingRefusal('forbidden'),
    )
  })

  test('as recusas de conferência usam a mesma fala do `sim`', () => {
    for (const kind of [
      'code_not_found',
      'group_disabled',
      'not_requester',
      'responsible_changed',
    ] as const) {
      expect(speakOfficeGroupBill({ kind })).toEqual(speakOfficeGroupConfirm({ kind }))
    }
  })

  test('partial lista o que saiu e diz quantos tomadores não; failed diz que nada saiu', () => {
    const partial = speakOfficeGroupBill({ failed: 2, invoices: [invoice], kind: 'partial' })
    expect(partial.text).toContain('• Fatura `123` · Cliente A · R$ 7.840,64 · vence em 26/12/2026')
    expect(partial.text).toContain('⚠️ 2 tomadores não foram faturados. Confira no painel.')
    expect(
      speakOfficeGroupBill({ failed: 1, invoices: [invoice], kind: 'partial' }).text,
    ).toContain('⚠️ 1 tomador não foi faturado. Confira no painel.')
    expect(speakOfficeGroupBill({ failed: 2, kind: 'failed' })).toEqual({
      mentionRequester: true,
      text: '🚫 *Nenhuma fatura saiu.*\n➡️ _Próximo passo:_ confira no painel, ou mande `faturar` de novo.',
    })
  })

  test('toda saída marca quem pediu, cabe no limite e não traz telefone nem jid', () => {
    const outcomes: OfficeGroupBillingOutcome[] = [
      { invoices: [invoice], kind: 'billed' },
      { failed: 1, invoices: [invoice], kind: 'partial' },
      { failed: 1, kind: 'failed' },
      { kind: 'offer_expired' },
    ]
    for (const outcome of outcomes) {
      const speech = speakOfficeGroupBill(outcome)
      expect(speech.mentionRequester).toBe(true)
      expect(speech.text.length).toBeLessThanOrEqual(1500)
      expect(speech.text).not.toContain('@g.us')
    }
  })
})
