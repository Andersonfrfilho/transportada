/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 348 T6 (D7–D11): o bot responde à contratante pelo WhatsApp, em conversa direta, só com o que o portal
 * mostraria, pelos vínculos da conta, e só com modelo versionado.
 */
import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'

import type { ContractorDelivery } from '../../src/contractor-portal/application/contractor-portal.types.js'
import {
  type ContractorWhatsAppQueryAudit,
  createContractorWhatsAppQueries,
} from '../../src/contractor-portal/application/contractor-whatsapp-query.service.js'
import { ContractorNotBoundError } from '../../src/contractor-portal/domain/contractor-portal.error.js'
import {
  CONTRACTOR_WHATSAPP_RATE_LIMIT,
  findContractorDeliveriesByQuery,
  formatContractorWhatsAppDateTime,
  parseContractorWhatsAppQuery,
  selectContractorDeliveriesForToday,
  toContractorDeliveryStage,
} from '../../src/contractor-portal/domain/contractor-whatsapp-query.policy.js'
import {
  assessContractorWhatsAppTemplate,
  CONTRACTOR_WHATSAPP_TEMPLATE_KEY,
  renderContractorWhatsAppTemplate,
} from '../../src/contractor-portal/domain/contractor-whatsapp-template.policy.js'
import { createRateLimiter } from '../../src/http/rate-limiter.service.js'
import type { CompanyContext } from '../../src/identity/domain/tenant-context.js'
import { readContractorWhatsAppTemplateFiles } from '../../src/occurrence-conversation/application/occurrence-mail-templates-publish.service.js'
import type { ApiLogger } from '../../src/shared/api.types.js'
import type { ResolveWhatsAppActorResult } from '../../src/whatsapp-commands/application/resolve-whatsapp-actor.use-case.js'

const COMPANY_ID = '00000000-0000-4000-8000-000000000001'
const USER_ID = '00000000-0000-4000-8000-000000000002'
const PHONE = '5516999998888'
const NOW = new Date('2026-12-01T15:00:00.000Z') // 12:00 em Brasília
const TEMPLATES_DIR = new URL(
  '../../src/contractor-portal/contractor-whatsapp-templates/',
  import.meta.url,
)

function delivery(overrides: Partial<ContractorDelivery> = {}): ContractorDelivery {
  return {
    accessKey: '35261212345678000190550010000482131000482131',
    arrivalToDeliveryMinutes: null,
    arrivedAt: null,
    separatedAt: null,
    deliveredAt: null,
    destinationCity: null,
    destinationState: null,
    documentId: 'doc-48213',
    estimatedArrivalAt: null,
    issuedAt: '2026-11-30T10:00:00.000Z',
    number: '48213',
    recipientName: null,
    returnReason: null,
    separationStatus: null,
    series: '1',
    tripStatus: null,
    vehicleCategory: 'unknown',
    destinationPoint: null,
    lastEvent: null,
    loadedAt: null,
    totalValue: '1530.40',
    ...overrides,
  }
}

describe('spec 348 T6: o que a contratante perguntou', () => {
  test.each([
    ['cadê a nota 48213?', { kind: 'note', number: '48213', series: null }],
    ['Cadê a NF 48213/1', { kind: 'note', number: '48213', series: '1' }],
    ['nf-e nº 48213', { kind: 'note', number: '48213', series: null }],
    ['situação da nota fiscal 48213-2', { kind: 'note', number: '48213', series: '2' }],
    ['onde está a 48213?', { kind: 'note', number: '48213', series: null }],
    ['previsão da 0048213', { kind: 'note', number: '0048213', series: null }],
    ['minhas entregas de hoje', { kind: 'today' }],
    ['quais as nossas notas?', { kind: 'today' }],
    ['menu', { kind: 'help' }],
    ['Ajuda!', { kind: 'help' }],
  ])('"%s" é pergunta de entrega', (text, expected) => {
    expect(parseContractorWhatsAppQuery(text)).toEqual(expected as never)
  })

  test('chave de acesso de 44 dígitos, com espaços, vira consulta pela chave', () => {
    expect(
      parseContractorWhatsAppQuery('3526 1212 3456 7800 0190 5500 1000 0482 1310 0048 2131'),
    ).toEqual({ accessKey: '35261212345678000190550010000482131000482131', kind: 'access_key' })
  })

  test.each([
    'obrigado, recebi o boleto',
    'oi',
    '48213',
    'pode entregar dia 05/12?',
    'onde fica o galpão de vocês?',
    'me liga no 16 99999-8888',
    '',
  ])('"%s" não é pergunta de entrega e segue para o escritório', (text) => {
    expect(parseContractorWhatsAppQuery(text)).toBeNull()
  })
})

describe('spec 348 T6: a situação é a do portal', () => {
  test.each([
    [{ separationStatus: 'returned' }, 'returned'],
    [{ deliveredAt: '2026-12-01T13:00:00.000Z' }, 'delivered'],
    [{ separationStatus: 'delivered' }, 'delivered'],
    [{ tripStatus: 'dispatched' }, 'transit'],
    [{ separationStatus: 'loaded', tripStatus: 'in_transit' }, 'transit'],
    [{ separationStatus: 'separating', tripStatus: 'separating' }, 'separating'],
    [{}, 'received'],
  ] as const)('%j → %s (mesma tabela de toDeliveryView)', (overrides, stage) => {
    expect(toContractorDeliveryStage(delivery(overrides))).toBe(stage)
  })

  test('a hora sai em Brasília, no formato curto', () => {
    expect(formatContractorWhatsAppDateTime('2026-12-01T17:30:00.000Z')).toBe('01/12 14:30')
    expect(formatContractorWhatsAppDateTime(null)).toBe('')
  })

  test('acha pelo número sem zeros à esquerda, e pela série quando ela foi dita', () => {
    const list = [delivery(), delivery({ documentId: 'doc-2', series: '2' })]
    expect(
      findContractorDeliveriesByQuery(list, { kind: 'note', number: '0048213', series: null }),
    ).toHaveLength(2)
    expect(
      findContractorDeliveriesByQuery(list, { kind: 'note', number: '48213', series: '2' }).map(
        (item) => item.documentId,
      ),
    ).toEqual(['doc-2'])
  })

  test('"hoje" é o que está a caminho, previsto para hoje ou entregue hoje (dia de Brasília)', () => {
    const list = [
      delivery({ documentId: 'parada' }),
      delivery({ documentId: 'amanha', estimatedArrivalAt: '2026-12-02T15:00:00.000Z' }),
      delivery({ documentId: 'prevista', estimatedArrivalAt: '2026-12-01T20:00:00.000Z' }),
      delivery({ documentId: 'caminho', tripStatus: 'in_transit' }),
      delivery({ documentId: 'entregue', deliveredAt: '2026-12-01T11:00:00.000Z' }),
      // 01/12 01:00 UTC ainda é 30/11 em Brasília.
      delivery({ documentId: 'ontem', deliveredAt: '2026-12-01T01:00:00.000Z' }),
      delivery({ documentId: 'devolvida', separationStatus: 'returned' }),
    ]
    expect(selectContractorDeliveriesForToday(list, NOW).map((item) => item.documentId)).toEqual([
      'caminho',
      'prevista',
      'entregue',
    ])
  })
})

describe('spec 348 T6: os modelos versionados (D10)', () => {
  test('cada arquivo é uma chave conhecida, sem HTML e só com as variáveis dela', () => {
    const files = readdirSync(TEMPLATES_DIR).filter((name) => name.endsWith('.txt'))
    expect(files.map((name) => `entregas.${name.slice(0, -4)}`).sort()).toEqual(
      Object.values(CONTRACTOR_WHATSAPP_TEMPLATE_KEY).toSorted(),
    )
    for (const name of files) {
      const body = readFileSync(new URL(name, TEMPLATES_DIR), 'utf8')
      expect({
        name,
        problems: assessContractorWhatsAppTemplate({ body, key: `entregas.${name.slice(0, -4)}` }),
      }).toEqual({ name, problems: [] })
    }
  })

  test('o publicador lê os cinco como WhatsApp, chave entregas.<arquivo>', () => {
    expect(
      readContractorWhatsAppTemplateFiles()
        .map(({ channel, key }) => ({ channel, key }))
        .toSorted((left, right) => left.key.localeCompare(right.key)),
    ).toEqual(
      Object.values(CONTRACTOR_WHATSAPP_TEMPLATE_KEY)
        .toSorted((left, right) => left.localeCompare(right))
        .map((key) => ({ channel: 'whatsapp', key })),
    )
  })

  test('a régua recusa variável fora da lista, HTML e chave desconhecida', () => {
    expect(
      assessContractorWhatsAppTemplate({
        body: 'Motorista {{motorista}} placa {{placa}}',
        key: CONTRACTOR_WHATSAPP_TEMPLATE_KEY.note,
      }),
    ).toEqual([{ code: 'unknown_variables', variables: ['motorista', 'placa'] }])
    expect(
      assessContractorWhatsAppTemplate({
        body: '<b>oi</b>',
        key: CONTRACTOR_WHATSAPP_TEMPLATE_KEY.help,
      }),
    ).toContainEqual({ code: 'html_not_allowed' })
    expect(assessContractorWhatsAppTemplate({ body: 'x', key: 'entregas.outra' })).toEqual([
      { code: 'unknown_key' },
    ])
  })

  test('a linha cujas variáveis saíram vazias some inteira', () => {
    expect(
      renderContractorWhatsAppTemplate('Nota {{numeroNota}}\nPrevisão: {{previsao}}\nFim', {
        numeroNota: '48213',
        previsao: '',
      }),
    ).toBe('Nota 48213\nFim')
  })
})

function setup(
  options: {
    actor?: 'contractor' | 'denied' | 'staff'
    bound?: boolean
    deliveries?: readonly ContractorDelivery[]
    missingTemplates?: boolean
    portalUrl?: string
    sendFails?: boolean
  } = {},
) {
  const state = {
    audits: [] as ContractorWhatsAppQueryAudit[],
    logs: [] as { fields: unknown; message: string }[],
    reads: [] as CompanyContext[],
    sent: [] as { phone: string; text: string }[],
  }
  const templates = Object.fromEntries(
    readContractorWhatsAppTemplateFiles().map(({ body, key }) => [key, body]),
  )
  const actor = options.actor ?? 'contractor'
  const resolved: ResolveWhatsAppActorResult =
    actor === 'denied'
      ? { reason: 'unknown_phone', status: 'denied' }
      : {
          context: {
            identity: {} as never,
            scope: {
              companyId: COMPANY_ID,
              kind: 'company',
              membershipId: 'membership-1',
              permissions: new Set(
                actor === 'contractor' ? ['deliveries.track'] : ['trip.manage', 'fleet.read'],
              ),
              roles: [actor === 'contractor' ? 'contractor' : 'operator'],
              userId: USER_ID,
            } as unknown as CompanyContext,
          },
          status: 'authorized',
        }
  const logger = {
    error: (message: string, fields: unknown) => state.logs.push({ fields, message }),
    info: (message: string, fields: unknown) => state.logs.push({ fields, message }),
    warn: (message: string, fields: unknown) => state.logs.push({ fields, message }),
  } as unknown as ApiLogger
  const queries = createContractorWhatsAppQueries({
    audit: {
      async record(entry) {
        state.audits.push(entry)
      },
    },
    clock: () => NOW,
    async findTemplate({ key }) {
      return options.missingTemplates === true ? null : (templates[key] ?? null)
    },
    logger,
    portalUrl: options.portalUrl,
    rateLimiter: createRateLimiter(),
    async readDeliveries({ context }) {
      state.reads.push(context)
      if (options.bound === false) throw new ContractorNotBoundError()
      return options.deliveries ?? [delivery()]
    },
    async resolveActor() {
      return resolved
    },
    async send({ phone, text }) {
      if (options.sendFails === true) throw new Error('evolution fora')
      state.sent.push({ phone, text })
    },
  })
  const ask = (text: string) =>
    queries.answer({ companyId: COMPANY_ID, correlationId: 'corr-1', phone: PHONE, text })
  return { ask, state }
}

describe('spec 348 T6: o bot responde à contratante verificada', () => {
  test('pergunta pela nota: situação e previsão, com o link do portal, e trilha de quem perguntou', async () => {
    const { ask, state } = setup({
      deliveries: [
        delivery({ estimatedArrivalAt: '2026-12-01T19:00:00.000Z', tripStatus: 'in_transit' }),
      ],
      portalUrl: 'https://cliente.exemplo.com.br',
    })

    expect(await ask('cadê a nota 48213?')).toBe('answered')
    expect(state.sent).toEqual([
      {
        phone: PHONE,
        text: [
          '📦 *Nota 48213/1*',
          '*Situação:* A caminho',
          '🕒 *Previsão de entrega:* 01/12 16:00',
          '🔗 Acompanhe pelo portal: https://cliente.exemplo.com.br',
        ].join('\n'),
      },
    ])
    expect(state.audits).toEqual([
      {
        actorUserId: USER_ID,
        companyId: COMPANY_ID,
        correlationId: 'corr-1',
        documentIds: ['doc-48213'],
        kind: 'note',
        requestedNumber: '48213',
      },
    ])
  })

  test('nota entregue mostra quando, sem previsão; sem portal configurado, sem a linha do link', async () => {
    const { ask, state } = setup({
      deliveries: [
        delivery({
          deliveredAt: '2026-12-01T13:10:00.000Z',
          estimatedArrivalAt: '2026-12-01T12:00:00.000Z',
        }),
      ],
    })

    await ask('nota 48213')
    expect(state.sent[0]?.text).toBe(
      ['📦 *Nota 48213/1*', '*Situação:* Entregue', '✅ *Entregue em:* 01/12 10:10'].join('\n'),
    )
  })

  test('nota de outro documento responde igual a nota que não existe (D8)', async () => {
    const { ask, state } = setup({ deliveries: [delivery({ number: '777' })] })

    expect(await ask('cadê a nota 48213?')).toBe('answered')
    expect(state.sent[0]?.text).toContain('Não encontrei a nota *48213*')
    expect(state.audits[0]).toMatchObject({ documentIds: [], requestedNumber: '48213' })
  })

  test('"minhas entregas de hoje" lista o dia', async () => {
    const { ask, state } = setup({
      deliveries: [
        delivery({
          documentId: 'a',
          estimatedArrivalAt: '2026-12-01T19:00:00.000Z',
          tripStatus: 'in_transit',
        }),
        delivery({
          deliveredAt: '2026-12-01T13:00:00.000Z',
          documentId: 'b',
          number: '50001',
          series: '0',
        }),
        delivery({ documentId: 'c', number: '60000' }),
      ],
    })

    expect(await ask('minhas entregas de hoje')).toBe('answered')
    expect(state.sent[0]?.text).toBe(
      [
        '🚚 *Suas entregas de hoje* (2)',
        '',
        '• NF 48213/1 — A caminho — previsão 01/12 16:00',
        '• NF 50001 — Entregue — entregue 01/12 10:00',
      ].join('\n'),
    )
    expect(state.audits[0]).toMatchObject({ documentIds: ['a', 'b'], kind: 'today' })
  })

  test('a consulta é a do portal, com o contexto da própria conta (nunca documento do texto)', async () => {
    const { ask, state } = setup()

    await ask('nota 48213')
    expect(state.reads).toHaveLength(1)
    expect(state.reads[0]).toMatchObject({ companyId: COMPANY_ID, userId: USER_ID })
  })

  test.each([
    ['telefone não verificado', { actor: 'denied' as const }],
    ['equipe sem deliveries.track', { actor: 'staff' as const }],
    ['conta sem vínculo de documento', { bound: false }],
    ['sem modelo publicado', { missingTemplates: true }],
    ['envio que falhou', { sendFails: true }],
  ])(
    '%s: não responde nada de nota e a mensagem segue para o escritório (D7/D10)',
    async (_, options) => {
      const { ask, state } = setup(options)

      expect(await ask('cadê a nota 48213?')).toBe('not_handled')
      expect(state.sent).toEqual([])
      expect(state.audits).toEqual([])
    },
  )

  test('mensagem que não é pergunta de entrega nem resolve o telefone', async () => {
    const { ask, state } = setup()

    expect(await ask('obrigado, recebi')).toBe('not_handled')
    expect(state.reads).toEqual([])
    expect(state.logs).toEqual([])
  })

  test('acima do teto por telefone, para de responder (D11)', async () => {
    const { ask, state } = setup()

    for (let index = 0; index < CONTRACTOR_WHATSAPP_RATE_LIMIT.maxRequests; index += 1) {
      expect(await ask('nota 48213')).toBe('answered')
    }
    expect(await ask('nota 48213')).toBe('not_handled')
    expect(state.sent).toHaveLength(CONTRACTOR_WHATSAPP_RATE_LIMIT.maxRequests)
  })

  test('log sem telefone, texto nem número da nota', async () => {
    const { ask, state } = setup({ actor: 'denied' })
    await ask('cadê a nota 48213?')
    const answered = setup()
    await answered.ask('cadê a nota 48213?')

    const logs = JSON.stringify([...state.logs, ...answered.state.logs])
    expect(logs).not.toContain(PHONE)
    expect(logs).not.toContain('48213')
    expect(logs).not.toContain('cadê')
  })
})
