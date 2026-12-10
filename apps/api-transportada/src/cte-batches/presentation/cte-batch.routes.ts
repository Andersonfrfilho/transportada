/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { defineRoute } from '../../http/router.service.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import {
  API_CTE_BATCHES_PATH,
  API_CTE_BATCH_ITEMS_PATH,
  API_CTE_BATCH_ITEMS_SUMMARY_PATH,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import {
  type CteBatchItemListFilters,
  parseAppendCteBatchItemsRequest,
  parseCreateCteBatchRequest,
  parseCteBatchItemList,
  parseCteBatchItemSummary,
  parseCteBatchList,
  parseEmptyJsonRequest,
  parseIdempotencyKey,
  parsePreviewCteBatchRequest,
  parseUuidPathIdentifier,
} from './cte-batch.schema.js'

const CTE_MANAGE_POLICY = { permission: 'cte.manage', scope: 'company' } as const
const CTE_SUBMIT_POLICY = { permission: 'cte.submit', scope: 'company' } as const

type CteBatchListInput = {
  readonly cursor: string | null
  readonly filters?: {
    readonly createdFrom?: string
    readonly createdUntil?: string
    readonly itemCountEq?: string
    readonly itemCountGt?: string
    readonly itemCountGte?: string
    readonly itemCountLt?: string
    readonly itemCountLte?: string
    readonly itemCountNe?: string
    readonly nameContains?: string
    readonly statusEq?: 'draft' | 'submitted' | 'in_flight' | 'done' | 'error' | 'cancelled'
    readonly statusNe?: 'draft' | 'submitted' | 'in_flight' | 'done' | 'error' | 'cancelled'
    readonly updatedFrom?: string
    readonly updatedUntil?: string
    readonly versionEq?: string
    readonly versionGt?: string
    readonly versionGte?: string
    readonly versionLt?: string
    readonly versionLte?: string
    readonly versionNe?: string
  }
  readonly limit: number
}

type CreateCteBatchInput = {
  readonly correlationId: string
  readonly documentIds: readonly string[]
  readonly emissionProfileId?: string
  readonly groupingMode?: 'per_invoice' | 'sender_recipient'
  readonly idempotencyKey: string
  readonly name: string
}

type PreviewCteBatchInput = {
  readonly documentIds: readonly string[]
  readonly emissionProfileId?: string
  readonly groupingMode?: 'per_invoice' | 'sender_recipient'
}

type BatchIdentifierInput = {
  readonly batchId: string
}

type AppendCteBatchItemsInput = BatchIdentifierInput & {
  readonly correlationId: string
  readonly documentIds: readonly string[]
  readonly emissionProfileId?: string
  readonly groupingMode?: 'per_invoice' | 'sender_recipient'
  readonly idempotencyKey: string
}

type SubmitCteBatchInput = BatchIdentifierInput & {
  readonly correlationId: string
  readonly idempotencyKey: string
}

type CancelCteBatchInput = BatchIdentifierInput & {
  readonly correlationId: string
}

type RemoveCteBatchItemInput = BatchIdentifierInput & {
  readonly correlationId: string
  readonly itemId: string
}

type CteBatchEventsInput = BatchIdentifierInput & CteBatchListInput

type CteBatchSummary = Readonly<Record<string, unknown>>
type WithContext<TInput> = TInput & {
  readonly context: CompanyContext
}

type CteBatchPage = {
  readonly items: readonly CteBatchSummary[]
  readonly nextCursor: string | null
}

type CteBatchEventPage = {
  readonly items: readonly CteBatchSummary[]
  readonly nextCursor: string | null
}

/** A tela do lote lê os itens inteiros; a listagem paginada da empresa é `/cte-batch-items`. */
type CteBatchItemPage = {
  readonly items: readonly CteBatchSummary[]
}

type CompanyCteItemListInput = {
  readonly cursor: string | null
  readonly filters?: CteBatchItemListFilters
  readonly limit: number
}

type CompanyCteItemPage = {
  readonly items: readonly CteBatchSummary[]
  readonly nextCursor: string | null
}

type CompanyCteItemSummaryInput = {
  readonly filters?: CteBatchItemListFilters
}

type CompanyCteItemSummary = {
  readonly baseAmount: string
  readonly batchIds: readonly string[]
  readonly batchIdsTruncated: boolean
  readonly count: number
  readonly statusCounts: Readonly<Record<string, number>>
  readonly totalAmount: string
}

type Dependencies = {
  readonly cteBatches: {
    readonly appendItems: (input: WithContext<AppendCteBatchItemsInput>) => Promise<CteBatchSummary>
    readonly cancel: (input: WithContext<CancelCteBatchInput>) => Promise<CteBatchSummary>
    readonly create: (input: WithContext<CreateCteBatchInput>) => Promise<CteBatchSummary>
    readonly get: (input: WithContext<BatchIdentifierInput>) => Promise<CteBatchSummary>
    readonly removeItem: (input: WithContext<RemoveCteBatchItemInput>) => Promise<CteBatchSummary>
    readonly submit: (input: WithContext<SubmitCteBatchInput>) => Promise<CteBatchSummary>
  }
  readonly listBatches: {
    readonly execute: (input: WithContext<CteBatchListInput>) => Promise<CteBatchPage>
  }
  readonly listCompanyItems: {
    readonly execute: (input: WithContext<CompanyCteItemListInput>) => Promise<CompanyCteItemPage>
  }
  readonly summarizeCompanyItems: {
    readonly execute: (
      input: WithContext<CompanyCteItemSummaryInput>,
    ) => Promise<CompanyCteItemSummary>
  }
  readonly listEvents: {
    readonly execute: (input: WithContext<CteBatchEventsInput>) => Promise<CteBatchEventPage>
  }
  readonly listItems: {
    readonly execute: (input: WithContext<BatchIdentifierInput>) => Promise<CteBatchItemPage>
  }
  readonly previewBatches: {
    readonly execute: (input: WithContext<PreviewCteBatchInput>) => Promise<CteBatchSummary>
  }
}

export function createCteBatchRoutes(
  dependencies: Dependencies,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<CteBatchListInput>({
      async handle({ context, input }): Promise<Response> {
        const page = await dependencies.listBatches.execute({ context: context.scope, ...input })
        return jsonResponse({
          body: {
            data: page.items.map(serializeBatch),
            page: { nextCursor: page.nextCursor },
          },
          status: 200,
        })
      },
      method: 'GET',
      parse: ({ request }) => parseCteBatchList(new URL(request.url)),
      pathname: API_CTE_BATCHES_PATH,
      policy: CTE_SUBMIT_POLICY,
    }),
    defineRoute<CompanyCteItemListInput>({
      async handle({ context, input }): Promise<Response> {
        const page = await dependencies.listCompanyItems.execute({
          context: context.scope,
          ...input,
        })
        return jsonResponse({
          body: {
            data: page.items.map(serializeCompanyItem),
            page: { nextCursor: page.nextCursor },
          },
          status: 200,
        })
      },
      method: 'GET',
      parse: ({ request }) => parseCteBatchItemList(new URL(request.url)),
      pathname: API_CTE_BATCH_ITEMS_PATH,
      policy: CTE_SUBMIT_POLICY,
    }),
    defineRoute<CompanyCteItemSummaryInput>({
      async handle({ context, input }): Promise<Response> {
        const summary = await dependencies.summarizeCompanyItems.execute({
          context: context.scope,
          ...input,
        })
        return jsonResponse({ body: { data: summary }, status: 200 })
      },
      method: 'GET',
      parse: ({ request }) => parseCteBatchItemSummary(new URL(request.url)),
      pathname: API_CTE_BATCH_ITEMS_SUMMARY_PATH,
      policy: CTE_SUBMIT_POLICY,
    }),
    defineRoute<CreateCteBatchInput>({
      async handle({ context, input }): Promise<Response> {
        const batch = await dependencies.cteBatches.create({ context: context.scope, ...input })
        return jsonResponse({ body: { data: serializeBatch(batch) }, status: 201 })
      },
      method: 'POST',
      async parse({ correlationId, request }) {
        return {
          correlationId,
          idempotencyKey: parseIdempotencyKey(request.headers.get('idempotency-key')),
          ...(await parseCreateCteBatchRequest(request)),
        }
      },
      pathname: API_CTE_BATCHES_PATH,
      policy: CTE_MANAGE_POLICY,
    }),
    defineRoute<PreviewCteBatchInput>({
      async handle({ context, input }): Promise<Response> {
        const preview = await dependencies.previewBatches.execute({
          context: context.scope,
          ...input,
        })
        return jsonResponse({ body: { data: preview }, status: 200 })
      },
      method: 'POST',
      parse: ({ request }) => parsePreviewCteBatchRequest(request),
      pathname: `${API_CTE_BATCHES_PATH}/preview`,
      policy: CTE_MANAGE_POLICY,
    }),
    defineRoute<BatchIdentifierInput>({
      async handle({ context, input }): Promise<Response> {
        const batch = await dependencies.cteBatches.get({ context: context.scope, ...input })
        return jsonResponse({ body: { data: serializeBatch(batch) }, status: 200 })
      },
      method: 'GET',
      parse: ({ pathParameters }) => ({
        batchId: parseUuidPathIdentifier(pathParameters.id ?? ''),
      }),
      pathname: `${API_CTE_BATCHES_PATH}/:id`,
      policy: CTE_SUBMIT_POLICY,
    }),
    defineRoute<SubmitCteBatchInput>({
      async handle({ context, input }): Promise<Response> {
        const batch = await dependencies.cteBatches.submit({ context: context.scope, ...input })
        return jsonResponse({ body: { data: serializeBatch(batch) }, status: 202 })
      },
      method: 'POST',
      async parse({ correlationId, pathParameters, request }) {
        await parseEmptyJsonRequest(request)
        return {
          batchId: parseUuidPathIdentifier(pathParameters.id ?? ''),
          correlationId,
          idempotencyKey: parseIdempotencyKey(request.headers.get('idempotency-key')),
        }
      },
      pathname: `${API_CTE_BATCHES_PATH}/:id/submit`,
      policy: CTE_SUBMIT_POLICY,
    }),
    defineRoute<CancelCteBatchInput>({
      async handle({ context, input }): Promise<Response> {
        const batch = await dependencies.cteBatches.cancel({ context: context.scope, ...input })
        return jsonResponse({ body: { data: serializeBatch(batch) }, status: 200 })
      },
      method: 'POST',
      async parse({ correlationId, pathParameters, request }) {
        await parseEmptyJsonRequest(request)
        return {
          batchId: parseUuidPathIdentifier(pathParameters.id ?? ''),
          correlationId,
        }
      },
      pathname: `${API_CTE_BATCHES_PATH}/:id/cancel`,
      policy: CTE_MANAGE_POLICY,
    }),
    defineRoute<BatchIdentifierInput>({
      async handle({ context, input }): Promise<Response> {
        const page = await dependencies.listItems.execute({ context: context.scope, ...input })
        return jsonResponse({ body: { data: page.items.map(serializeItem) }, status: 200 })
      },
      method: 'GET',
      parse: ({ pathParameters }) => ({
        batchId: parseUuidPathIdentifier(pathParameters.id ?? ''),
      }),
      pathname: `${API_CTE_BATCHES_PATH}/:id/items`,
      policy: CTE_SUBMIT_POLICY,
    }),
    defineRoute<AppendCteBatchItemsInput>({
      async handle({ context, input }): Promise<Response> {
        const batch = await dependencies.cteBatches.appendItems({
          context: context.scope,
          ...input,
        })
        return jsonResponse({ body: { data: serializeBatch(batch) }, status: 200 })
      },
      method: 'POST',
      async parse({ correlationId, pathParameters, request }) {
        return {
          batchId: parseUuidPathIdentifier(pathParameters.id ?? ''),
          correlationId,
          idempotencyKey: parseIdempotencyKey(request.headers.get('idempotency-key')),
          ...(await parseAppendCteBatchItemsRequest(request)),
        }
      },
      pathname: `${API_CTE_BATCHES_PATH}/:id/items`,
      policy: CTE_MANAGE_POLICY,
    }),
    defineRoute<RemoveCteBatchItemInput>({
      async handle({ context, input }): Promise<Response> {
        const batch = await dependencies.cteBatches.removeItem({ context: context.scope, ...input })
        return jsonResponse({ body: { data: serializeBatch(batch) }, status: 200 })
      },
      method: 'DELETE',
      parse: ({ correlationId, pathParameters }) => ({
        batchId: parseUuidPathIdentifier(pathParameters.id ?? ''),
        correlationId,
        itemId: parseUuidPathIdentifier(pathParameters.itemId ?? ''),
      }),
      pathname: `${API_CTE_BATCHES_PATH}/:id/items/:itemId`,
      policy: CTE_MANAGE_POLICY,
    }),
    defineRoute<CteBatchEventsInput>({
      async handle({ context, input }): Promise<Response> {
        const page = await dependencies.listEvents.execute({ context: context.scope, ...input })
        return jsonResponse({
          body: {
            data: page.items.map(serializeEvent),
            page: { nextCursor: page.nextCursor },
          },
          status: 200,
        })
      },
      method: 'GET',
      parse: ({ pathParameters, request }) => ({
        batchId: parseUuidPathIdentifier(pathParameters.id ?? ''),
        ...parseCteBatchList(new URL(request.url)),
      }),
      pathname: `${API_CTE_BATCHES_PATH}/:id/events`,
      policy: CTE_SUBMIT_POLICY,
    }),
  ]
}

function jsonResponse(input: { readonly body: object; readonly status: number }): Response {
  return new Response(JSON.stringify(input.body), {
    headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
    status: input.status,
  })
}

function serializeBatch(batch: CteBatchSummary): object {
  return {
    correlationId: batch['correlationId'],
    createdAt: batch['createdAt'],
    id: batch['id'],
    hasUnbilledCtes: batch['hasUnbilledCtes'] ?? false,
    invoices: batch['invoices'] ?? [],
    itemCount: batch['itemCount'],
    name: batch['name'],
    status: batch['status'],
    updatedAt: batch['updatedAt'],
    version: batch['version'],
  }
}

function serializeItem(item: CteBatchSummary): object {
  return {
    accessKey: item['accessKey'],
    authorizationProtocol: item['authorizationProtocol'],
    authorizedAt: item['authorizedAt'],
    baseAmount: item['baseAmount'],
    billingInvoiceNumber: item['billingInvoiceNumber'],
    billingInvoicedAt: item['billingInvoicedAt'],
    billingStatus: item['billingStatus'],
    charges: item['charges'],
    documents: item['documents'],
    fiscalAmount: item['fiscalAmount'],
    fiscalDocumentId: item['fiscalDocumentId'],
    fiscalNumber: item['fiscalNumber'],
    fiscalNumberChange: item['fiscalNumberChange'],
    fiscalSeries: item['fiscalSeries'],
    id: item['id'],
    lastErrorCode: item['lastErrorCode'],
    position: item['position'],
    status: item['status'],
    totalAmount: item['totalAmount'],
  }
}

function serializeCompanyItem(item: CteBatchSummary): object {
  return {
    ...serializeItem(item),
    batchId: item['batchId'],
    batchName: item['batchName'],
    createdAt: item['createdAt'],
  }
}

function serializeEvent(event: CteBatchSummary): object {
  return {
    batchId: event['batchId'],
    createdAt: event['createdAt'],
    eventName: event['eventName'],
    id: event['id'],
    payload: event['payload'],
  }
}
