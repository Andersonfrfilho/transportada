/* Copyright (c) 2026 Ada Technology. MIT License. */
import { describe, expect, test } from 'bun:test'

import type {
  PortalQuestionBulkItem,
  PortalQuestionRow,
} from '../../src/modules/portal-questions/shared/portalQuestions.types'
import {
  buildPortalQuestionsExportPath,
  buildPortalQuestionsListPath,
  createPortalQuestionsClient,
  PORTAL_QUESTIONS_FAILURE,
  PortalQuestionsRequestError,
} from '../../src/modules/portal-questions/shared/portalQuestionsClient.service'

const FILTER = { from: '2026-12-01', search: ' nota 123 ', status: 'pending', to: '' } as const
const QUERY = { ...FILTER, page: 2, perPage: 20 } as const
const ROW: PortalQuestionRow = {
  answer: null,
  answeredAt: null,
  askedAt: '2026-12-02T10:00:00.000Z',
  askerName: 'Maria',
  automationNote: null,
  contractorName: 'Contratante A',
  handledAt: null,
  id: 'q-1',
  status: 'pending',
  text: 'Onde está a minha carga?',
}
const GROUP = {
  count: 3,
  firstAskedAt: '2026-12-01T10:00:00.000Z',
  lastAskedAt: '2026-12-02T10:00:00.000Z',
  pendingCount: 2,
  pendingQuestionIds: ['q-1', 'q-2'],
  sampleText: 'Onde está a minha carga?',
  signature: 'onde carga',
}

function clientWith(respond: (request: Request) => Response) {
  const requests: Request[] = []
  const client = createPortalQuestionsClient({
    apiUrl: 'https://api.exemplo.com.br',
    fetch: (request) => {
      requests.push(request)
      return Promise.resolve(respond(request))
    },
    getAccessToken: () => Promise.resolve('token-1'),
  })

  return { client, requests }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status })
}

describe('cliente da fila de perguntas do portal (spec 354 T4.6)', () => {
  test('os caminhos levam só o filtro, a página e o agrupamento; busca aparada, vazio omitido', () => {
    expect(buildPortalQuestionsListPath({ grouped: false, query: QUERY })).toBe(
      '/contractor-portal/assistant-questions?page=2&perPage=20&search=nota+123&status=pending&from=2026-12-01',
    )
    expect(buildPortalQuestionsListPath({ grouped: true, query: QUERY })).toContain('grouped=true')
    expect(buildPortalQuestionsExportPath(FILTER)).toBe(
      '/contractor-portal/assistant-questions/export?search=nota+123&status=pending&from=2026-12-01',
    )
    expect(buildPortalQuestionsExportPath({ from: '', search: '', status: '', to: '' })).toBe(
      '/contractor-portal/assistant-questions/export',
    )
  })

  test('lista perguntas e grupos pelo token, com a paginação do servidor', async () => {
    const rows = clientWith(() =>
      json({ data: [ROW], pagination: { page: 2, perPage: 20, total: 41 } }),
    )
    const page = await rows.client.listQuestions(QUERY)
    expect(page).toEqual({ items: [ROW], page: 2, perPage: 20, total: 41 })
    expect(rows.requests[0]?.headers.get('authorization')).toBe('Bearer token-1')

    const groups = clientWith(() =>
      json({ data: [GROUP], pagination: { page: 1, perPage: 20, total: 1 } }),
    )
    expect((await groups.client.listGroups(QUERY)).items).toEqual([GROUP])
    expect(groups.requests[0]?.url).toContain('grouped=true')
  })

  test('resposta fora do formato é falha, nunca dado pela metade', async () => {
    const { client } = clientWith(() =>
      json({ data: [{ ...ROW, status: 'outro' }], pagination: { page: 1, perPage: 20, total: 1 } }),
    )
    const error = await client.listQuestions(QUERY).catch((caught: unknown) => caught)
    expect((error as PortalQuestionsRequestError).failure).toBe(PORTAL_QUESTIONS_FAILURE.FAILED)
  })

  test('responder manda só o texto; 409 é "já tratada", 403 e 404 têm nome próprio', async () => {
    const ok = clientWith(() => new Response(null, { status: 204 }))
    await ok.client.answer({ answer: 'Chega amanhã.', id: 'q-1' })
    expect(ok.requests[0]?.method).toBe('POST')
    expect(new URL(ok.requests[0]?.url ?? '').pathname).toBe(
      '/contractor-portal/assistant-questions/q-1/answer',
    )
    expect(await ok.requests[0]?.json()).toEqual({ answer: 'Chega amanhã.' })

    for (const [status, failure] of [
      [409, 'already_handled'],
      [403, 'forbidden'],
      [404, 'not_found'],
      [401, 'unauthenticated'],
      [500, 'failed'],
    ] as const) {
      const { client } = clientWith(() => json({}, status))
      const error = await client
        .answer({ answer: 'x', id: 'q-1' })
        .catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(PortalQuestionsRequestError)
      expect((error as PortalQuestionsRequestError).failure).toBe(failure)
    }
  })

  test('automação e descarte em massa levam os ids e devolvem o resumo por item', async () => {
    const items: readonly PortalQuestionBulkItem[] = [
      { id: 'q-1', outcome: 'done' },
      { id: 'q-2', outcome: 'already_handled' },
    ]
    const automate = clientWith(() => json({ data: items }))
    expect(await automate.client.automate({ ids: ['q-1', 'q-2'], note: 'virar atalho' })).toEqual(
      items,
    )
    expect(await automate.requests[0]?.json()).toEqual({
      ids: ['q-1', 'q-2'],
      note: 'virar atalho',
    })
    expect(new URL(automate.requests[0]?.url ?? '').pathname).toEndWith('/automations')

    const dismiss = clientWith(() => json({ data: items }))
    expect(await dismiss.client.dismiss(['q-1', 'q-2'])).toEqual(items)
    expect(new URL(dismiss.requests[0]?.url ?? '').pathname).toEndWith('/dismissals')
  })

  test('exportar todos do filtro devolve as linhas e o aviso de corte', async () => {
    const { client } = clientWith(() => json({ data: [ROW], truncated: true }))
    expect(await client.exportAll(FILTER)).toEqual({ rows: [ROW], truncated: true })
  })
})
