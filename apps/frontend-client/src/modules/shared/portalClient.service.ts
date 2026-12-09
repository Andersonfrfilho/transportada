/* Copyright (c) 2026 Ada Technology. MIT License. */
import type {
  AddressChangeInput,
  AddressChangeRequest,
  AddressChangeState,
  ChargeBatch,
  ChargeDecision,
  Delivery,
  DeliveryEvents,
  DeliveryLocation,
  DeliveryPage,
  DeliveryRoute,
  DeliveryPeriodQuery,
  DeliveryProof,
  DeliveryProofImageSize,
  DeliverySchedule,
  DeliverySummaryCounts,
  GeoPoint,
  Occurrence,
  OccurrenceListFilter,
  OccurrenceDecisionInput,
  OccurrenceDecisionResult,
  PickupRequest,
  PickupRequestInput,
  PortalProfile,
  PortalConversation,
  PortalConversationMessageInput,
  PortalSupport,
  ProofExport,
  ProofExportBatch,
  ProofExportFilter,
  ProofExportLink,
  ProofExportPreview,
  ScheduleInput,
  WhatsAppPhoneState,
  WhatsAppVerification,
} from './portal.types'
import type { SavedProofFilter } from '@/modules/deliveries/shared/proofExportAdvancedFilter.service'
import { periodQueryString } from './deliveryPeriod.service'
import type { DeliveryBreakdowns } from './deliveryBreakdowns.types'
import type { OccurrenceStages, RecipientDwell } from './deliveryTiming.types'
import { toAssistantReply, toMyAssistantQuestions } from '@/modules/assistant/assistant.validation'
import type {
  AssistantQuestionInput,
  AssistantReply,
  MyAssistantQuestion,
} from '@/modules/assistant/assistant.types'
import { toDeliveryBreakdowns } from '@/modules/reports/deliveryBreakdowns.validation'
import { toOccurrenceStages, toRecipientDwell } from '@/modules/reports/deliveryTiming.validation'
import { toDeliveryRoutes } from '@/modules/deliveries/shared/deliveryRoutes.validation'
import {
  toCoverageCities,
  toPortalFeatures,
  toServedRecipients,
} from '@/modules/recommendations/recommendation.validation'
import type {
  CoverageCity,
  PortalFeatures,
  ServedRecipients,
  ServedRecipientsQuery,
} from './recommendation.types'
import {
  toPortalProfile,
  toWhatsAppPhoneState,
  toWhatsAppVerification,
  toAddressChangeRequest,
  toAddressChangeState,
  toChargeBatches,
  toConversation,
  toDeliveries,
  toDeliveryPage,
  toDeliverySummary,
  toDeliveryEvents,
  toDeliveryProofs,
  toDeliveryLocation,
  toDeliverySchedule,
  toDepotPoint,
  toOccurrenceDecisionResult,
  toOccurrences,
  toPickupRequests,
  toProofExport,
  toProofExportLink,
  toProofExportPreview,
  toProofExports,
  toSavedProofFilters,
  toSinglePickupRequest,
  toSupport,
  toSingleChargeBatch,
} from './portalResponse.validation'

const DELIVERIES_PATH = '/client/me/deliveries'
const DELIVERY_SUMMARY_PATH = '/client/me/delivery-summary'
const DELIVERY_BREAKDOWNS_PATH = '/client/me/delivery-breakdowns'
const OCCURRENCE_STAGES_PATH = `${DELIVERY_BREAKDOWNS_PATH}/occurrence-stages`
const RECIPIENT_DWELL_PATH = `${DELIVERY_BREAKDOWNS_PATH}/recipient-dwell`
const DEPOT_POINT_PATH = '/client/me/depot-point'
const DELIVERY_ROUTES_PATH = '/client/me/delivery-routes'
const PORTAL_FEATURES_PATH = '/client/me/portal-features'
const RECOMMENDATIONS_PATH = '/client/me/recommendations'
const ASSISTANT_QUESTIONS_PATH = '/client/me/assistant/questions'
const PROOF_EXPORTS_PATH = '/client/me/delivery-proof-exports'
const SAVED_PROOF_FILTERS_PATH = '/client/me/proof-export-filters'
const SUPPORT_PATH = '/client/me/support'
const BATCHES_PATH = '/client/me/extra-charge-batches'
const PICKUP_REQUESTS_PATH = '/client/me/pickup-requests'
const OCCURRENCES_PATH = '/client/me/occurrences'
/** Spec 348 T10: perfil da conta; foto e WhatsApp usam as rotas `/me/*` que o painel já usa. */
const PROFILE_PATH = '/client/me/profile'
const PICTURE_PATH = '/me/picture'
const WHATSAPP_PHONE_PATH = '/me/whatsapp-phone'
/** Spec 183 T653: a conversa é nomeada pela referência opaca que a listagem devolveu. */
const CONVERSATIONS_PATH = '/client/me/occurrence-conversations'

type ClientDependencies = Readonly<{
  apiUrl: string
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  getAccessToken: () => Promise<string>
}>

export type PortalClient = Readonly<{
  /** `null` quando a conta ainda não tem foto (a API responde 404). */
  readPicture: () => Promise<Blob | null>
  readProfile: () => Promise<PortalProfile>
  readWhatsAppPhone: () => Promise<WhatsAppPhoneState>
  removePicture: () => Promise<void>
  replacePicture: (file: Blob) => Promise<void>
  requestWhatsAppVerification: (input: { readonly phone: string }) => Promise<WhatsAppVerification>
  unbindWhatsAppPhone: () => Promise<void>
  cancelPickupRequest: (id: string) => Promise<PickupRequest | null>
  createPickupRequest: (input: PickupRequestInput) => Promise<PickupRequest | null>
  listPickupRequests: () => Promise<readonly PickupRequest[]>
  decideBatch: (input: {
    readonly batchId: string
    readonly decisions: readonly ChargeDecision[]
  }) => Promise<ChargeBatch | null>
  decideOccurrence: (input: OccurrenceDecisionInput) => Promise<OccurrenceDecisionResult | null>
  listBatches: () => Promise<readonly ChargeBatch[]>
  listDeliveries: () => Promise<readonly Delivery[]>
  /** Spec 353: uma página da lista, no período pedido; `cursor` nulo abre a primeira. */
  listDeliveryPage: (input: {
    readonly cursor: string | null
    readonly period: DeliveryPeriodQuery
    /** Filtro de situação e busca feitos no servidor, antes da paginação. */
    readonly search?: string
    readonly status?: string
  }) => Promise<DeliveryPage>
  readDeliveryBreakdowns: (period: DeliveryPeriodQuery) => Promise<DeliveryBreakdowns>
  /** Spec 354 T6.7: tempo médio por etapa da ocorrência, por tipo. */
  readOccurrenceStages: (period: DeliveryPeriodQuery) => Promise<OccurrenceStages>
  /** Spec 354 T6.8: permanência da chegada à baixa, por cliente destinatário. */
  readRecipientDwell: (period: DeliveryPeriodQuery) => Promise<RecipientDwell>
  /** Spec 354 RF-B4: a rota numerada (ordem relativa) das viagens em rota do contratante. */
  readDeliveryRoutes: () => Promise<readonly DeliveryRoute[]>
  /** Spec 354 T6.11: onde a nota fica antes de sair (barracão geocodificado); `null` sem coordenada. */
  readDepotPoint: () => Promise<GeoPoint | null>
  readDeliverySummary: (period: DeliveryPeriodQuery) => Promise<DeliverySummaryCounts>
  /** Spec 354 T4.6: pergunta ao assistente (texto livre ou sugestão); corpo ilegível vira `RESPONSE_INVALID`. */
  askAssistant: (input: AssistantQuestionInput) => Promise<AssistantReply>
  listAssistantQuestions: () => Promise<readonly MyAssistantQuestion[]>
  markAssistantAnswerRead: (questionId: string) => Promise<void>
  /** Spec 354 B4: o que a empresa ligou para este portal. */
  readPortalFeatures: () => Promise<PortalFeatures>
  /** Spec 354 B1: clientes atendidos no período, com página, busca e ordenação feitas no servidor. */
  listServedRecipients: (input: {
    readonly period: DeliveryPeriodQuery
    readonly query: ServedRecipientsQuery
  }) => Promise<ServedRecipients>
  /** Spec 354 B2: cidades atendidas pela transportadora onde o contratante ainda não tem cliente. */
  listCoverageCities: () => Promise<readonly CoverageCity[]>
  listOccurrences: (filter?: OccurrenceListFilter) => Promise<readonly Occurrence[]>
  markConversationRead: (ref: string) => Promise<void>
  /** Spec 183 T702b: o PUT direto ao bucket, sem o token — a URL assinada já é a autorização. */
  putConversationUpload: (input: { readonly file: File; readonly url: string }) => Promise<void>
  readConversation: (ref: string) => Promise<PortalConversation>
  /** Spec 348 T4c: a janela da alteração de endereço e o último pedido da nota. */
  readAddressChange: (accessKey: string) => Promise<AddressChangeState>
  readEvents: (accessKey: string) => Promise<DeliveryEvents>
  /** Comprovantes da nota, na ordem em que chegaram; a imagem é pedida pela posição. */
  listDeliveryProofs: (accessKey: string) => Promise<readonly DeliveryProof[]>
  /** Bytes da imagem pela rota autenticada: a CSP não abre o bucket para `<img>` de comprovante. */
  readDeliveryProofImage: (input: {
    readonly accessKey: string
    readonly position: number
    readonly size: DeliveryProofImageSize
  }) => Promise<Blob>
  /** Spec 354: pede o PDF de comprovantes do período; a API gera em segundo plano e devolve o pedido. */
  requestProofExport: (
    period: DeliveryPeriodQuery,
    filter?: ProofExportFilter,
    batch?: ProofExportBatch,
  ) => Promise<ProofExport>
  /** Quantos comprovantes o filtro junta e em quantos PDFs (lotes) cabem; nada é gerado. */
  previewProofExport: (
    period: DeliveryPeriodQuery,
    filter: ProofExportFilter | undefined,
    batchSize: number,
  ) => Promise<ProofExportPreview>
  listProofExports: () => Promise<readonly ProofExport[]>
  /** Filtros salvos do usuário para o PDF de comprovantes (lista inteira, no servidor). */
  readSavedProofFilters: () => Promise<readonly SavedProofFilter[]>
  replaceSavedProofFilters: (
    filters: readonly SavedProofFilter[],
  ) => Promise<readonly SavedProofFilter[]>
  /** Link assinado de vida curta do PDF pronto. */
  /** Os PDFs prontos escolhidos num ZIP só (o servidor monta; no máximo 12 por arquivo). */
  downloadProofExportsArchive: (ids: readonly string[]) => Promise<Blob>
  readProofExportLink: (id: string) => Promise<ProofExportLink>
  retryProofExport: (id: string) => Promise<ProofExport>
  readLocation: (accessKey: string) => Promise<DeliveryLocation | null>
  /** Spec 348 T5: o número de WhatsApp da empresa, ou `null` quando não há. */
  readSupport: () => Promise<PortalSupport>
  /** Spec 183 T702b: a URL de subida do anexo, pela referência da conversa. */
  requestConversationUpload: (input: {
    readonly contentType: string
    readonly fileName: string
    readonly ref: string
    readonly sizeBytes: number
  }) => Promise<Readonly<{ uploadId: string; uploadUrl: string }>>
  requestAddressChange: (input: AddressChangeInput) => Promise<AddressChangeRequest | null>
  schedule: (input: ScheduleInput) => Promise<DeliverySchedule | null>
  sendConversationMessage: (input: PortalConversationMessageInput) => Promise<void>
}>

export class PortalRequestError extends Error {
  public constructor(
    public readonly code: string,
    public readonly status: number,
  ) {
    super(code)
    this.name = 'PortalRequestError'
  }
}

/**
 * ⚠️ Um cliente por app, como no painel — e aqui ele é **pequeno de propósito**, e
 * nenhuma delas aceita filtro por documento. A superfície que o portal alcança é a superfície que a
 * API publica em `/client/me/*`, e não há caminho neste arquivo para outra.
 */
function proofExportParameters(
  period: DeliveryPeriodQuery,
  filter: ProofExportFilter | undefined,
): URLSearchParams {
  const parameters = new URLSearchParams(periodQueryString(period))
  if (filter?.status !== undefined) parameters.set('status', filter.status)
  const search = filter?.search?.trim() ?? ''
  if (search !== '') parameters.set('q', search)
  if (filter?.advanced !== undefined) parameters.set('advanced', JSON.stringify(filter.advanced))
  if (filter?.numberFrom !== undefined) parameters.set('numberFrom', String(filter.numberFrom))
  if (filter?.numberTo !== undefined) parameters.set('numberTo', String(filter.numberTo))
  return parameters
}

export function createPortalClient(dependencies: ClientDependencies): PortalClient {
  async function request(input: {
    readonly body?: unknown
    readonly idempotencyKey?: string
    readonly method: string
    readonly path: string
  }): Promise<unknown> {
    const token = await dependencies.getAccessToken()
    const response = await dependencies.fetch(`${dependencies.apiUrl}${input.path}`, {
      ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
      headers: {
        authorization: `Bearer ${token}`,
        ...(input.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(input.idempotencyKey === undefined ? {} : { 'idempotency-key': input.idempotencyKey }),
      },
      method: input.method,
    })

    if (!response.ok) {
      throw new PortalRequestError(await readErrorCode(response), response.status)
    }

    return response.status === 204 ? null : response.json()
  }

  /** Corpo que não é JSON (a foto, em bytes e em formulário): só o token e a resposta crua. */
  async function rawRequest(input: {
    readonly body?: FormData
    readonly jsonBody?: unknown
    readonly method: string
    readonly path: string
  }): Promise<Response> {
    const token = await dependencies.getAccessToken()
    return dependencies.fetch(`${dependencies.apiUrl}${input.path}`, {
      ...(input.body === undefined ? {} : { body: input.body }),
      ...(input.jsonBody === undefined ? {} : { body: JSON.stringify(input.jsonBody) }),
      cache: 'no-store',
      headers: {
        authorization: `Bearer ${token}`,
        ...(input.jsonBody === undefined ? {} : { 'content-type': 'application/json' }),
      },
      method: input.method,
    })
  }

  return {
    async readPicture() {
      const response = await rawRequest({ method: 'GET', path: PICTURE_PATH })
      if (response.status === 404) return null
      if (!response.ok) throw new PortalRequestError(await readErrorCode(response), response.status)
      return response.blob()
    },
    async readProfile() {
      return toPortalProfile(await request({ method: 'GET', path: PROFILE_PATH }))
    },
    async readWhatsAppPhone() {
      return toWhatsAppPhoneState(await request({ method: 'GET', path: WHATSAPP_PHONE_PATH }))
    },
    async removePicture() {
      await request({ method: 'DELETE', path: PICTURE_PATH })
    },
    async replacePicture(file) {
      const form = new FormData()
      form.set('file', file, 'foto')
      const response = await rawRequest({ body: form, method: 'PUT', path: PICTURE_PATH })
      if (!response.ok) throw new PortalRequestError(await readErrorCode(response), response.status)
    },
    async requestWhatsAppVerification({ phone }) {
      return toWhatsAppVerification(
        await request({
          body: { phone },
          method: 'POST',
          path: `${WHATSAPP_PHONE_PATH}/verification`,
        }),
      )
    },
    async unbindWhatsAppPhone() {
      await request({ method: 'DELETE', path: WHATSAPP_PHONE_PATH })
    },
    async cancelPickupRequest(id) {
      return toSinglePickupRequest(
        await request({
          method: 'POST',
          path: `${PICKUP_REQUESTS_PATH}/${encodeURIComponent(id)}/cancel`,
        }),
      )
    },
    async createPickupRequest({ idempotencyKey, ...body }) {
      return toSinglePickupRequest(
        await request({ body, idempotencyKey, method: 'POST', path: PICKUP_REQUESTS_PATH }),
      )
    },
    async listPickupRequests() {
      return toPickupRequests(await request({ method: 'GET', path: PICKUP_REQUESTS_PATH }))
    },
    async decideOccurrence({ kind, note, occurrenceId }) {
      return toOccurrenceDecisionResult(
        await request({
          body: { kind, ...(note === undefined ? {} : { note }) },
          method: 'POST',
          path: `${OCCURRENCES_PATH}/${encodeURIComponent(occurrenceId)}/decision`,
        }),
      )
    },
    async decideBatch({ batchId, decisions }) {
      return toSingleChargeBatch(
        await request({
          body: { decisions },
          method: 'POST',
          path: `${BATCHES_PATH}/${batchId}/decisions`,
        }),
      )
    },
    async listBatches() {
      return toChargeBatches(await request({ method: 'GET', path: BATCHES_PATH }))
    },
    async listDeliveries() {
      return toDeliveries(await request({ method: 'GET', path: DELIVERIES_PATH }))
    },
    async listDeliveryPage({ cursor, period, search, status }) {
      const query = periodQueryString(period)
      const params = [
        query,
        status === undefined || status === 'all' ? '' : `status=${encodeURIComponent(status)}`,
        search === undefined || search.trim() === ''
          ? ''
          : `q=${encodeURIComponent(search.trim())}`,
        cursor === null ? '' : `cursor=${encodeURIComponent(cursor)}`,
      ]
        .filter((part) => part !== '')
        .join('&')

      return toDeliveryPage(
        await request({
          method: 'GET',
          path: params === '' ? DELIVERIES_PATH : `${DELIVERIES_PATH}?${params}`,
        }),
      )
    },
    async readDepotPoint() {
      return toDepotPoint(await request({ method: 'GET', path: DEPOT_POINT_PATH }))
    },
    async readDeliveryRoutes() {
      return toDeliveryRoutes(await request({ method: 'GET', path: DELIVERY_ROUTES_PATH }))
    },
    async readDeliveryBreakdowns(period) {
      const query = periodQueryString(period)

      return toDeliveryBreakdowns(
        await request({
          method: 'GET',
          path: query === '' ? DELIVERY_BREAKDOWNS_PATH : `${DELIVERY_BREAKDOWNS_PATH}?${query}`,
        }),
      )
    },
    async readOccurrenceStages(period) {
      const query = periodQueryString(period)

      return toOccurrenceStages(
        await request({
          method: 'GET',
          path: query === '' ? OCCURRENCE_STAGES_PATH : `${OCCURRENCE_STAGES_PATH}?${query}`,
        }),
      )
    },
    async readRecipientDwell(period) {
      const query = periodQueryString(period)

      return toRecipientDwell(
        await request({
          method: 'GET',
          path: query === '' ? RECIPIENT_DWELL_PATH : `${RECIPIENT_DWELL_PATH}?${query}`,
        }),
      )
    },
    async askAssistant(input) {
      const reply = toAssistantReply(
        await request({ body: input, method: 'POST', path: ASSISTANT_QUESTIONS_PATH }),
      )
      if (reply === null) throw new PortalRequestError('RESPONSE_INVALID', 200)
      return reply
    },
    async listAssistantQuestions() {
      return toMyAssistantQuestions(
        await request({ method: 'GET', path: ASSISTANT_QUESTIONS_PATH }),
      )
    },
    async markAssistantAnswerRead(questionId) {
      await request({
        method: 'POST',
        path: `${ASSISTANT_QUESTIONS_PATH}/${encodeURIComponent(questionId)}/read`,
      })
    },
    async readPortalFeatures() {
      return toPortalFeatures(await request({ method: 'GET', path: PORTAL_FEATURES_PATH }))
    },
    async listServedRecipients({ period, query }) {
      const parameters = new URLSearchParams(periodQueryString(period))
      parameters.set('page', String(query.page))
      parameters.set('perPage', String(query.perPage))
      parameters.set('sort', query.sort)
      parameters.set('direction', query.direction)
      if (query.onlyInactive) parameters.set('inactive', 'true')
      if (query.search.trim() !== '') parameters.set('q', query.search.trim())

      return toServedRecipients(
        await request({
          method: 'GET',
          path: `${RECOMMENDATIONS_PATH}/recipients?${parameters.toString()}`,
        }),
      )
    },
    async listCoverageCities() {
      return toCoverageCities(
        await request({ method: 'GET', path: `${RECOMMENDATIONS_PATH}/coverage-cities` }),
      )
    },
    async readDeliverySummary(period) {
      const query = periodQueryString(period)

      return toDeliverySummary(
        await request({
          method: 'GET',
          path: query === '' ? DELIVERY_SUMMARY_PATH : `${DELIVERY_SUMMARY_PATH}?${query}`,
        }),
      )
    },
    async listOccurrences(filter) {
      const parameters = new URLSearchParams(
        filter === undefined ? '' : periodQueryString(filter.period),
      )
      if (filter !== undefined) parameters.set('type', filter.typeName)
      const query = parameters.toString()

      return toOccurrences(
        await request({
          method: 'GET',
          path: query === '' ? OCCURRENCES_PATH : `${OCCURRENCES_PATH}?${query}`,
        }),
      )
    },
    async markConversationRead(ref) {
      await request({
        method: 'POST',
        path: `${CONVERSATIONS_PATH}/${encodeURIComponent(ref)}/read`,
      })
    },
    async readConversation(ref) {
      return toConversation(
        await request({ method: 'GET', path: `${CONVERSATIONS_PATH}/${encodeURIComponent(ref)}` }),
      )
    },
    async readEvents(accessKey) {
      return toDeliveryEvents(
        await request({
          method: 'GET',
          path: `${DELIVERIES_PATH}/${encodeURIComponent(accessKey)}/events`,
        }),
      )
    },
    async listDeliveryProofs(accessKey) {
      return toDeliveryProofs(
        await request({
          method: 'GET',
          path: `${DELIVERIES_PATH}/${encodeURIComponent(accessKey)}/proofs`,
        }),
      )
    },
    async readDeliveryProofImage({ accessKey, position, size }) {
      const response = await rawRequest({
        method: 'GET',
        path: `${DELIVERIES_PATH}/${encodeURIComponent(accessKey)}/proofs/${position}?size=${size}`,
      })
      if (!response.ok) throw new PortalRequestError(await readErrorCode(response), response.status)
      return response.blob()
    },
    async previewProofExport(period, filter, batchSize) {
      const parameters = proofExportParameters(period, filter)
      parameters.set('batchSize', String(batchSize))
      const preview = toProofExportPreview(
        await request({
          method: 'GET',
          path: `${PROOF_EXPORTS_PATH}/preview?${parameters.toString()}`,
        }),
      )
      if (preview === null) throw new PortalRequestError('INVALID_RESPONSE', 200)
      return preview
    },
    async requestProofExport(period, filter, batch) {
      const parameters = proofExportParameters(period, filter)
      if (batch !== undefined) {
        parameters.set('batch', String(batch.index))
        parameters.set('batchSize', String(batch.size))
      }
      const query = parameters.toString()
      const view = toProofExport(
        await request({
          method: 'POST',
          path: query === '' ? PROOF_EXPORTS_PATH : `${PROOF_EXPORTS_PATH}?${query}`,
        }),
      )
      if (view === null) throw new PortalRequestError('INVALID_RESPONSE', 200)
      return view
    },
    async readSavedProofFilters() {
      return toSavedProofFilters(await request({ method: 'GET', path: SAVED_PROOF_FILTERS_PATH }))
    },
    async replaceSavedProofFilters(filters) {
      return toSavedProofFilters(
        await request({ body: { filters }, method: 'PUT', path: SAVED_PROOF_FILTERS_PATH }),
      )
    },
    async listProofExports() {
      return toProofExports(await request({ method: 'GET', path: PROOF_EXPORTS_PATH }))
    },
    async downloadProofExportsArchive(ids) {
      const response = await rawRequest({
        jsonBody: { ids },
        method: 'POST',
        path: `${PROOF_EXPORTS_PATH}/archive`,
      })
      if (!response.ok) {
        throw new PortalRequestError(await readErrorCode(response), response.status)
      }
      return response.blob()
    },
    async readProofExportLink(id) {
      const link = toProofExportLink(
        await request({
          method: 'GET',
          path: `${PROOF_EXPORTS_PATH}/${encodeURIComponent(id)}/link`,
        }),
      )
      if (link === null) throw new PortalRequestError('INVALID_RESPONSE', 200)
      return link
    },
    async retryProofExport(id) {
      const view = toProofExport(
        await request({
          method: 'POST',
          path: `${PROOF_EXPORTS_PATH}/${encodeURIComponent(id)}/retry`,
        }),
      )
      if (view === null) throw new PortalRequestError('INVALID_RESPONSE', 200)
      return view
    },
    async readAddressChange(accessKey) {
      return toAddressChangeState(
        await request({
          method: 'GET',
          path: `${DELIVERIES_PATH}/${encodeURIComponent(accessKey)}/address-change`,
        }),
      )
    },
    async requestAddressChange({ accessKey, ...address }) {
      const payload = await request({
        body: address,
        method: 'POST',
        path: `${DELIVERIES_PATH}/${encodeURIComponent(accessKey)}/address-change`,
      })
      return toAddressChangeRequest(
        typeof payload === 'object' && payload !== null && 'data' in payload ? payload.data : null,
      )
    },
    async readSupport() {
      return toSupport(await request({ method: 'GET', path: SUPPORT_PATH }))
    },
    async readLocation(accessKey) {
      return toDeliveryLocation(
        await request({
          method: 'GET',
          path: `${DELIVERIES_PATH}/${encodeURIComponent(accessKey)}/location`,
        }),
      )
    },
    async schedule({ accessKey, notes, protocol, scheduledAt, status }) {
      return toDeliverySchedule(
        await request({
          body: {
            ...(notes === undefined ? {} : { notes }),
            ...(protocol === undefined ? {} : { protocol }),
            scheduledAt,
            status,
          },
          method: 'POST',
          path: `${DELIVERIES_PATH}/${encodeURIComponent(accessKey)}/schedule`,
        }),
      )
    },
    async putConversationUpload({ file, url }) {
      const response = await dependencies.fetch(url, {
        body: file,
        headers: { 'content-type': file.type },
        method: 'PUT',
      })
      if (!response.ok) throw new PortalRequestError('UPLOAD_FAILED', response.status)
    },
    async requestConversationUpload({ ref, ...declared }) {
      const payload = await request({
        body: declared,
        method: 'POST',
        path: `${CONVERSATIONS_PATH}/${encodeURIComponent(ref)}/uploads`,
      })
      const data: unknown =
        typeof payload === 'object' && payload !== null && 'data' in payload
          ? payload.data
          : undefined
      if (
        typeof data !== 'object' ||
        data === null ||
        !('uploadId' in data) ||
        !('uploadUrl' in data) ||
        typeof data.uploadId !== 'string' ||
        typeof data.uploadUrl !== 'string'
      ) {
        throw new PortalRequestError('RESPONSE_INVALID', 200)
      }
      const upload = { uploadId: data.uploadId, uploadUrl: data.uploadUrl }
      return { uploadId: upload.uploadId, uploadUrl: upload.uploadUrl }
    },
    async sendConversationMessage({ attachmentIds, body, idempotencyKey, ref }) {
      await request({
        body:
          attachmentIds === undefined || attachmentIds.length === 0
            ? { body }
            : { attachmentIds, body },
        idempotencyKey,
        method: 'POST',
        path: `${CONVERSATIONS_PATH}/${encodeURIComponent(ref)}/messages`,
      })
    },
  }
}

/**
 * O código do erro é o que a tela mostra — `CONTRACTOR_NOT_BOUND` vira "sua conta ainda não está
 * ligada a um CNPJ". Corpo ilegível vira código genérico: um `catch` que engolisse a resposta
 * deixaria a tela sem o que dizer.
 */
async function readErrorCode(response: Response): Promise<string> {
  try {
    const payload: unknown = await response.json()
    if (typeof payload === 'object' && payload !== null && 'error' in payload) {
      const { error } = payload
      if (typeof error === 'object' && error !== null && 'code' in error) {
        const { code } = error
        if (typeof code === 'string' && code !== '') return code
      }
    }
  } catch {
    /* corpo que não é JSON não muda o que a tela pode dizer */
  }

  return 'PORTAL_REQUEST_FAILED'
}
