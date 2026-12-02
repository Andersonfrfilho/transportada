/* Copyright (c) 2026 Ada Technology. MIT License. */
import {
  NFE_DOCUMENTS_PATH,
  ROUTE_SUGGESTIONS_PATH,
  SCAN_LOOKUP_LIMIT,
  TRIP_ERROR,
  TRIPS_PATH,
  TRIP_CARGO_LAYOUTS_PATH,
  TRIP_DOCUMENT_REVIEWS_PATH,
  TRIP_FIELD_OCCURRENCE_TYPES_PATH,
  type OccurrenceQuantityUnit,
} from './trip.constant'
import {
  isFieldDeliveryOcrDocumentsResponse,
  TRIP_FIELD_DELIVERY_DOCUMENTS_PATH,
  type FieldDeliveryOcrDocument,
} from './fieldDeliveryOcrDocuments.service'
import {
  canhotoMoveBody,
  canhotoMoveResultFromApi,
  type CanhotoMoveProofInput,
  type CanhotoMoveResult,
} from './canhotoMove.service'
import {
  canhotoReviewResultFromApi,
  type CanhotoReviewProofInput,
  type CanhotoReviewResult,
} from './canhotoReviewResult.service'
import { createTripReviewAdapters } from './tripReview.validation'
import { parseCrewTransfer } from './tripCrewTransfer.validation'
import { parseDocumentLinkAfterDispatch } from './tripDocumentLink.validation'
import type {
  LinkDocumentsAfterDispatchInput,
  LinkDocumentsAfterDispatchResult,
} from './tripDocumentLink.types'
import type { CrewTransferResult, TransferTripCrewInput } from './tripCrewTransfer.types'
import type {
  TripDocumentReview,
  TripDocumentReviewStatus,
  TripReviewPreview,
  TripReviewPreviewInput,
  TripReviewRelease,
  TripSwapSuggestions,
} from './tripReview.types'
import {
  acceptedMultiVehicleSuggestionFromApi,
  multiVehicleProposalFromApi,
  multiVehicleSuggestionFromApi,
} from './multiVehicleSuggestion.validation'
import type {
  AcceptedMultiVehicleSuggestion,
  AttachFieldProofInput,
  CreateMultiVehicleSuggestionInput,
  MultiVehicleProposal,
  MultiVehicleSuggestion,
  TripCandidateDocumentPage,
  BatchStatusInput,
  BatchStatusResult,
  CancelTripResult,
  ChangeTripCrewInput,
  CreateTripBody,
  DeliveryAddressHistoryInput,
  DeliveryAddressOverride,
  DispatchTripInput,
  DispatchTripResult,
  FieldDeliverDocumentInput,
  FieldOccurrenceType,
  FieldReportIdResult,
  FieldReturnDocumentInput,
  FieldSettlementResult,
  FieldTripStepResult,
  FindNfeDocumentByAccessKeyInput,
  RegisterFieldOccurrencesInput,
  LinkTripDocumentInput,
  LinkTripDocumentsBatchInput,
  LinkTripDocumentsBatchResult,
  OverrideDeliveryAddressInput,
  PlanTripRouteResult,
  ReadTripAllowedActionsInput,
  AutoOrderTripStopsInput,
  AutoOrderTripStopsResult,
  ReorderTripStopsInput,
  ReorderTripStopsResult,
  ReportFieldDeliveryInput,
  ReportFieldDeliveryResult,
  ReportStopArrivalInput,
  ReportStopOccurrenceInput,
  ScannedNfeDocument,
  StartFieldTripInput,
  TransitionTripDocumentInput,
  TransitionTripDocumentResult,
  TripCteBatchResult,
  TripDetail,
  SetTripMdfeRequirementInput,
  SetTripTrailerInput,
  TripFiscalReadiness,
  TripMdfeRequirement,
  TripDocument,
  TripDocumentActionInput,
  RegisteredOccurrence,
  CancelTripOccurrenceInput,
  CorrectTripOccurrenceItemsInput,
  OccurrenceWriteResult,
  TripDocumentProduct,
  TripOccurrence,
  TripListInput,
  TripPage,
  TripCargoPreview,
  TripCargoLayoutPoll,
  TripTimelinePage,
} from './trip.types'
import { parseTripAllowedActions, type TripAllowedActions } from './tripAllowedActions.validation'
import type { TripDeliveryProof } from './canhotoBatchSelection.service'
import type { DeliveryProof } from './deliveryProof.service'
import {
  DELIVERY_PROOF_CONTRACTOR_OVERRIDES_PATH,
  DELIVERY_PROOF_OVERRIDES_PATH,
  DELIVERY_PROOF_SETTINGS_PATH,
  FIELD_DELIVERY_SETTINGS_PATH,
  isCompanyDeliveryProofSettings,
  hasGainFields,
  normalizeCompanyDeliveryProofSettings,
  normalizeDeliveryProofFieldSettings,
  isDeliveryProofSettingsContractorOverride,
  isDeliveryProofSettingsOverride,
  isFieldDeliverySettings,
  type CompanyDeliveryProofSettings,
  type DeliveryProofFieldSettings,
  type DeliveryProofSettingsContractorOverride,
  type DeliveryProofSettingsOverride,
  type FieldDeliverySettings,
} from './deliveryProofSettings.service'
import {
  contractorSummariesFromApi,
  readContractorNextCursor,
  type ContractorSummary,
} from './contractorSummary.service'
import type { RouteChoice, RouteGeometry } from './routeGeometry.service'
import {
  CONTRACTOR_DIRECTORY_MAX_PAGES,
  type OccurrenceAttachmentOverrides,
  type OccurrenceAttachmentOverridesByType,
  type OccurrenceType,
} from './occurrence.constant'
import {
  isSettingsResolutionView,
  SETTINGS_RESOLUTION_PATH,
  type SettingsResolutionView,
} from './settingsResolution.service'
import {
  readOccurrenceAttachmentOverrides,
  readOccurrenceAttachmentOverridesBatch,
} from './occurrenceAttachmentOverrides.validation'
import type { OccurrenceTypeSaveInput } from './occurrenceTypeUpdate.service'
import { isRecord, isString } from './tripGuards.validation'

/** Spec 079: a configuração é da empresa, não da viagem — ligar vale para toda viagem. */
const OCCURRENCE_TYPES_PATH = '/company-settings/occurrence-types'
/** Spec 218 RF-B3: exceções do `attachmentMode` de um tipo, por contratante e por destinatário. */
const OCCURRENCE_TYPE_ATTACHMENT_OVERRIDES_BATCH_PATH = `${OCCURRENCE_TYPES_PATH}/attachment-overrides`
const occurrenceTypeAttachmentOverridesPath = (occurrenceTypeId: string): string =>
  `${OCCURRENCE_TYPES_PATH}/${occurrenceTypeId}/attachment-overrides`
/** Spec 218 T10/T11: o mesmo seletor de contratante do painel de contatos, sem importar o módulo. */
const CONTRACTORS_PATH = '/contractors'
const CONTRACTOR_DIRECTORY_PAGE_SIZE = 100
import { createTripResponseAdapters } from './tripResponse.validation'

type ClientDependencies = Readonly<{
  apiUrl: string
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  getAccessToken: () => Promise<string>
}>

export type TripClient = Readonly<{
  batchStatus: (input: BatchStatusInput) => Promise<BatchStatusResult>
  cancelTrip: (input: Readonly<{ tripId: string }>) => Promise<CancelTripResult>
  /** Spec 156 T8c: `reason` é obrigatório só quando a viagem tem nota em aberto (a tela decide). */
  closeTrip: (input: Readonly<{ reason: string | null; tripId: string }>) => Promise<TripDetail>
  createTrip: (input: CreateTripBody) => Promise<TripDetail>
  /** Spec 217 (RF4/RF6): `PATCH /trips/:id/crew` — troca motorista(s) e/ou veículo. */
  changeTripCrew: (input: ChangeTripCrewInput) => Promise<TripDetail>
  /** Spec 249: `POST /trips/:id/crew-transfers` — a viagem que já saiu muda de tripulação, sem veículo. */
  transferTripCrew: (input: TransferTripCrewInput) => Promise<CrewTransferResult>
  /** Spec 257 D2: `POST /trips/:id/documents/after-dispatch` — notas soltas para a viagem que já saiu. */
  linkDocumentsAfterDispatch: (
    input: LinkDocumentsAfterDispatchInput,
  ) => Promise<LinkDocumentsAfterDispatchResult>
  /**
   * Spec 110 D5a: `vehicleIds` ausente aceita a proposta inteira — o corpo de sempre. Com a lista,
   * só os marcados viram viagem, e o que sobra volta ao maço porque nunca saiu dele.
   */
  acceptMultiVehicleSuggestion: (
    input: Readonly<{
      /** A ordem escolhida à mão, por veículo. Ausente é a ordem do roteirizador. */
      stopOrderByVehicle?: readonly Readonly<{
        orderedAddressKeys: readonly string[]
        vehicleId: string
      }>[]
      suggestionId: string
      vehicleIds?: readonly string[]
      /** Spec 148 T7: as plantas da prévia de onde soltar as notas que não couberam. */
      releaseUnplacedFromLayoutIds?: readonly string[]
      /**
       * Spec 153 D7/D2: a rota vista por caminhão, identificada por critério e assinatura — ausente
       * é o critério padrão do servidor.
       */
      routeChoiceByVehicle?: readonly Readonly<{ routeChoice: RouteChoice; vehicleId: string }>[]
    }>,
  ) => Promise<AcceptedMultiVehicleSuggestion>
  createMultiVehicleSuggestion: (
    input: CreateMultiVehicleSuggestionInput,
  ) => Promise<MultiVehicleSuggestion>
  readMultiVehicleSuggestion: (
    input: Readonly<{ suggestionId: string }>,
  ) => Promise<MultiVehicleSuggestion>
  /**
   * Spec 108: a mesma rota da leitura, **com as paradas** — é o que a prévia mostra antes de existir
   * viagem nenhuma. A leitura sem paradas continua servindo ao poll, que só olha o estado.
   */
  readMultiVehicleProposal: (
    input: Readonly<{ suggestionId: string }>,
  ) => Promise<MultiVehicleProposal>
  listNfeDocuments: (
    input: Readonly<{ cursor: null | string; limit: number; signal?: AbortSignal }>,
  ) => Promise<TripCandidateDocumentPage>
  /**
   * Spec 156 T8b, ADR-0067: entrega com autoria pelo escritório, `trip.report-on-behalf`.
   * Multipart — a foto entra só na T11 (`FieldDeliveryWizard`).
   */
  fieldDeliverDocument: (input: FieldDeliverDocumentInput) => Promise<FieldSettlementResult>
  /** Spec 156 T8b, ADR-0067: devolução com autoria pelo escritório, `trip.report-on-behalf`. */
  fieldReturnDocument: (input: FieldReturnDocumentInput) => Promise<FieldSettlementResult>
  dispatchTrip: (input: DispatchTripInput) => Promise<DispatchTripResult>
  readDeliveryProofs: (input: TripDocumentActionInput) => Promise<readonly DeliveryProof[]>
  /** Spec 222 RF-A1: os comprovantes da viagem inteira, cada um com o `documentId` da nota. */
  readTripDeliveryProofs: (
    input: Readonly<{ tripId: string }>,
  ) => Promise<readonly TripDeliveryProof[]>
  /** Spec 220 T7.9: `PATCH .../proof/review`, `trip.manage`. Idempotente por desenho: sem chave. */
  canhotoReviewProof: (input: CanhotoReviewProofInput) => Promise<CanhotoReviewResult>
  /** Spec 344 T5c (D9): `POST .../proof/move`, `trip.manage` — a foto passa para a NF certa. */
  canhotoMoveProof: (input: CanhotoMoveProofInput) => Promise<CanhotoMoveResult>
  readRouteGeometry: (input: Readonly<{ tripId: string }>) => Promise<RouteGeometry>
  /** A carga antes de a viagem existir: notas, veículo e a ordem que o operador montou no mapa. */
  previewCargo: (
    input: Readonly<{
      /** Spec 100: quem amarra a carga empilha até o teto — o desenho depende de quem dirige. */
      driverIds: readonly string[]
      nfeDocumentIds: readonly string[]
      stopOrder: readonly string[]
      vehicleId: string
    }>,
  ) => Promise<TripCargoPreview>
  /** Spec 145 T11: pergunta de novo pela planta enquanto ela está `pending`. */
  readCargoLayout: (
    input: Readonly<{ layoutId: string; signal?: AbortSignal }>,
  ) => Promise<TripCargoLayoutPoll>
  /** Spec 148 T7: a fila das notas que não couberam, por viagem de origem. */
  listTripDocumentReviews: (
    input: Readonly<{ status?: TripDocumentReviewStatus; tripId: string }>,
  ) => Promise<readonly TripDocumentReview[]>
  /** D10: o botão "Tirar do caminhão as N notas que não couberam". Repetir devolve as mesmas. */
  releaseUnplacedDocuments: (
    input: Readonly<{ layoutId: string; tripId: string }>,
  ) => Promise<TripReviewRelease>
  readSwapSuggestions: (input: Readonly<{ reviewId: string }>) => Promise<TripSwapSuggestions>
  previewReviewChange: (input: TripReviewPreviewInput) => Promise<TripReviewPreview>
  moveReview: (
    input: Readonly<{ reviewId: string; targetTripId: string; validatedLayoutId: string }>,
  ) => Promise<TripDocumentReview>
  swapReview: (
    input: Readonly<{ outTripDocumentId: string; reviewId: string; validatedLayoutId: string }>,
  ) => Promise<Readonly<{ review: TripDocumentReview; swappedOut: TripDocumentReview }>>
  readPointsRouteGeometry: (
    input: Readonly<{
      points: readonly Readonly<{ latitude: number; longitude: number }>[]
      /** Spec 090 T7: sem veículo escolhido não há eixo a contar — o pedágio vem `null`. */
      vehicleId: null | string
    }>,
  ) => Promise<RouteGeometry>
  readTripOccurrences: (input: TripDocumentActionInput) => Promise<readonly TripOccurrence[]>
  /** Spec 158 D4: `GET /trips/:id/timeline`, paginada por cursor `(occurredAt, id)`. */
  readTripTimeline: (
    input: Readonly<{
      cursor: null | string
      /** Spec 233 T5.1: só os eventos desta nota e os da parada dela — o filtro é do servidor. */
      documentId?: string
      limit: number
      tripId: string
    }>,
  ) => Promise<TripTimelinePage>
  listOccurrenceTypes: () => Promise<readonly OccurrenceType[]>
  readDeliveryProofSettings: () => Promise<CompanyDeliveryProofSettings>
  /** Spec 156 T13: o assistente de baixa do escritório lê só o interruptor da leitura do canhoto. */
  readFieldDeliverySettings: () => Promise<FieldDeliverySettings>
  /** Spec 156 T14: a chave de acesso de cada nota, para o OCR do canhoto casar pela chave inteira. */
  readFieldDeliveryDocuments: (
    input: Readonly<{ tripId: string }>,
  ) => Promise<readonly FieldDeliveryOcrDocument[]>
  saveDeliveryProofSettings: (
    input: CompanyDeliveryProofSettings,
  ) => Promise<CompanyDeliveryProofSettings>
  /**
   * Spec 156 T14, ADR-0069 §6: liga/desliga o interruptor. O `PUT` exige os cinco modos sempre —
   * só os cinco parâmetros de pontualidade e o interruptor são opcionais (ausente não mexe) — por
   * isso o corpo carrega os cinco modos correntes junto do `canhotoOcrEnabled` novo.
   */
  saveCanhotoOcrEnabled: (
    input: DeliveryProofFieldSettings & Readonly<{ canhotoOcrEnabled: boolean }>,
  ) => Promise<CompanyDeliveryProofSettings>
  listDeliveryProofOverrides: () => Promise<readonly DeliveryProofSettingsOverride[]>
  replaceDeliveryProofOverrides: (
    input: Readonly<{ overrides: readonly DeliveryProofSettingsOverride[] }>,
  ) => Promise<readonly DeliveryProofSettingsOverride[]>
  /** Spec 218 RF-C1/RF-C4: o par irmão, por contratante. */
  listDeliveryProofContractorOverrides: () => Promise<
    readonly DeliveryProofSettingsContractorOverride[]
  >
  replaceDeliveryProofContractorOverrides: (
    input: Readonly<{ overrides: readonly DeliveryProofSettingsContractorOverride[] }>,
  ) => Promise<readonly DeliveryProofSettingsContractorOverride[]>
  /**
   * Spec 218 T10/T11/T14: `GET /contractors` (seguindo o cursor até o teto) — mesmo seletor de
   * `delivery-clients/shared/contractorContactsClient.service.ts`, aqui para não cruzar módulo
   * (`web.md` §1).
   */
  listContractors: () => Promise<readonly ContractorSummary[]>
  /**
   * Spec 218 RF-E1/T14: a tela de verificação — pelo menos um dos dois, resolvido no servidor
   * (RF-D1). Nenhuma precedência é recalculada aqui.
   */
  readSettingsResolution: (
    input: Readonly<{ contractorId: null | string; recipientTaxId: null | string }>,
  ) => Promise<SettingsResolutionView>
  /** Spec 218 RF-B3: as duas exceções do `attachmentMode` de um tipo, por contratante/destinatário. */
  listOccurrenceAttachmentOverrides: (
    input: Readonly<{ occurrenceTypeId: string }>,
  ) => Promise<OccurrenceAttachmentOverrides>
  /**
   * Spec 246 RF11c: as exceções de TODOS os tipos numa consulta só. API anterior à rota (404) é
   * lista vazia, nunca erro — o catálogo segue editável.
   */
  listOccurrenceAttachmentOverridesBatch: () => Promise<OccurrenceAttachmentOverridesByType>
  replaceOccurrenceAttachmentOverrides: (
    input: OccurrenceAttachmentOverrides & Readonly<{ occurrenceTypeId: string }>,
  ) => Promise<OccurrenceAttachmentOverrides>
  saveOccurrenceType: (input: OccurrenceTypeSaveInput) => Promise<OccurrenceType>
  /** Spec 247 RF4: o e-mail do tipo renderizado pelo servidor, com dados de exemplo — nada é gravado. */
  correctGeocodedAddress: (
    input: Readonly<{ addressKey: string; latitude: string; longitude: string }>,
  ) => Promise<void>
  /**
   * Spec 161 T6/T22 (RF29/RF31): registro multipart — `file` é sempre exigido (uma foto por
   * ocorrência), `thumbnail` é opcional (RF29b: falha na miniatura não impede o original).
   */
  registerTripOccurrence: (
    input: TripDocumentActionInput & {
      readonly file: Blob
      readonly idempotencyKey: string
      readonly note: string
      readonly occurrenceTypeId: string
      /** Lista vazia é a nota inteira. O `productCode` legado sai junto, ver o cliente. */
      readonly productCodes: readonly string[]
      /**
       * Spec 166 RF4/RF7: alinhadas por índice a `productCodes`. Ausente ou item vazio é "sem
       * contagem" — a quantidade nunca é obrigatória.
       */
      readonly productQuantities?: readonly (null | string)[]
      readonly productQuantityUnits?: readonly (null | OccurrenceQuantityUnit)[]
      readonly thumbnail?: Blob
    },
  ) => Promise<RegisteredOccurrence>
  /** Spec 240 RF1/RF2: `PATCH .../occurrences/:id/items` — substitui o conjunto inteiro de itens. */
  correctTripOccurrenceItems: (
    input: CorrectTripOccurrenceItemsInput,
  ) => Promise<OccurrenceWriteResult>
  /** Spec 240 RF1/RF3: `POST .../occurrences/:id/cancellation` — cancela com motivo, nunca apaga. */
  cancelTripOccurrence: (input: CancelTripOccurrenceInput) => Promise<OccurrenceWriteResult>
  /** Spec 161 T7/T22 (RF6/RF31): a 2ª a 5ª foto de uma ocorrência já registrada. */
  attachOccurrencePhoto: (
    input: TripDocumentActionInput & {
      readonly file: Blob
      readonly idempotencyKey: string
      readonly occurrenceId: string
      readonly thumbnail?: Blob
    },
  ) => Promise<Readonly<{ id: string; position: number }>>
  readTripDocumentProducts: (
    input: TripDocumentActionInput,
  ) => Promise<readonly TripDocumentProduct[]>
  findNfeDocumentByAccessKey: (
    input: FindNfeDocumentByAccessKeyInput,
  ) => Promise<null | ScannedNfeDocument>
  createTripCteBatch: (
    input: Readonly<{ tripDocumentIds?: readonly string[]; tripId: string }>,
  ) => Promise<TripCteBatchResult>
  getTrip: (input: Readonly<{ tripId: string }>) => Promise<TripDetail>
  readFiscalReadiness: (input: Readonly<{ tripId: string }>) => Promise<TripFiscalReadiness>
  setTripMdfeRequirement: (input: SetTripMdfeRequirementInput) => Promise<TripMdfeRequirement>
  /** Spec 147 D3/RF5: troca ou solta a carreta — mesmo portão de estado de vincular/desvincular nota. */
  setTripTrailer: (input: SetTripTrailerInput) => Promise<TripDetail>
  linkTripDocument: (input: LinkTripDocumentInput) => Promise<TripDocument>
  linkTripDocumentsBatch: (
    input: LinkTripDocumentsBatchInput,
  ) => Promise<LinkTripDocumentsBatchResult>
  listDeliveryAddressHistory: (
    input: DeliveryAddressHistoryInput,
  ) => Promise<readonly DeliveryAddressOverride[]>
  listTrips: (input: TripListInput) => Promise<TripPage>
  overrideDeliveryAddress: (input: OverrideDeliveryAddressInput) => Promise<DeliveryAddressOverride>
  /** Spec 153: `routeChoice` ausente é o critério padrão do servidor — e aí o corpo não vai. */
  planTripRoute: (
    input: Readonly<{ routeChoice?: RouteChoice; tripId: string }>,
  ) => Promise<PlanTripRouteResult>
  releaseTripDocument: (input: TripDocumentActionInput) => Promise<TripDocument>
  /** Spec 323 RF4: "Ordenar paradas" — a API ordena pela estrada, inclusive refazendo a ordem manual. */
  autoOrderTripStops: (input: AutoOrderTripStopsInput) => Promise<AutoOrderTripStopsResult>
  reorderTripStops: (input: ReorderTripStopsInput) => Promise<ReorderTripStopsResult>
  /** Spec 156 T7.2: rota própria, fora do detalhe (t7-design §2.4, ressalva M1). */
  readTripAllowedActions: (input: ReadTripAllowedActionsInput) => Promise<TripAllowedActions>
  /** Spec 156 T5: `POST /trips/:id/stops/:stopId/arrive`. */
  reportStopArrival: (input: ReportStopArrivalInput) => Promise<FieldReportIdResult>
  /** Spec 156 T5: `POST /trips/:id/stops/:stopId/occurrences`. */
  reportStopOccurrence: (input: ReportStopOccurrenceInput) => Promise<FieldReportIdResult>
  /** Spec 156 T5: `POST /trips/:id/start-route` — leva a viagem a `on_delivery_route`. */
  startFieldTrip: (input: StartFieldTripInput) => Promise<FieldTripStepResult>
  /** Spec 156 T9: `GET /trips/occurrence-types/field` — o catálogo do lote de ocorrência de nota. */
  readFieldOccurrenceTypes: (
    input?: Readonly<{ documentIds?: readonly string[] }>,
  ) => Promise<readonly FieldOccurrenceType[]>
  /**
   * Spec 270 (R6): `GET /trips/:tripId/documents/:documentId/occurrence-types` — os tipos do galpão para
   * uma nota; o servidor filtra pela contratante dela (`trip.manage`).
   */
  listSeparationOccurrenceTypes: (
    input: Readonly<{ documentId: string; tripId: string }>,
  ) => Promise<readonly OccurrenceType[]>
  /**
   * Spec 156 T7.3/T7b/T9: `POST /trips/:id/documents/field-occurrences` — ocorrência de campo para
   * uma ou várias notas (até 50), multipart, com foto opcional para o lote inteiro.
   */
  registerFieldOccurrences: (
    input: RegisterFieldOccurrencesInput,
  ) => Promise<
    readonly Readonly<{ documentId: string; existingOccurrenceId?: string; id: string }>[]
  >
  /**
   * Spec 156 T12: `POST /trips/:id/documents/:documentId/field-delivery` — uma chamada por nota,
   * multipart, com a própria `Idempotency-Key` (T6 evidence: `deliveredAt`, `receiverName`,
   * `receiverDocument`, `driverId` opcionais, `file` sempre presente nesta tela).
   */
  reportFieldDelivery: (input: ReportFieldDeliveryInput) => Promise<ReportFieldDeliveryResult>
  /**
   * Spec 184 D5: `POST /trips/:id/documents/:documentId/field-proof` — anexa a uma entrega já
   * feita. É por aqui que a foto da carga do assistente sobe, depois da baixa confirmada.
   */
  attachFieldProof: (input: AttachFieldProofInput) => Promise<FieldReportIdResult>
  transitionTripDocument: (
    input: TransitionTripDocumentInput,
  ) => Promise<TransitionTripDocumentResult>
}>

/**
 * M13a (spec 156 T15): carrega o status HTTP junto com o código de negócio — sem ele, quem recebe
 * o erro não distingue uma falha transitória (rede/5xx/429, reenviável) de uma terminal (400/422).
 * Spec 185 RF8: `details` carrega `error.details[]` quando o servidor manda (`TripHasUnscheduledStopsError`,
 * `TripStateTransitionNotAllowedError`) — é o que deixa a tela nomear a parada, em vez do genérico.
 */
export type TripRequestError = Error & {
  readonly details?: readonly Readonly<{ field: string; message: string }>[]
  readonly status?: number
}

function requestError(
  code: string,
  status?: number,
  details?: readonly Readonly<{ field: string; message: string }>[],
): TripRequestError {
  const error = new Error(code) as TripRequestError
  return Object.assign(
    error,
    status === undefined ? {} : { status },
    details === undefined ? {} : { details },
  )
}

/** Lê o status HTTP de um erro lançado por este cliente — `undefined` cobre falha de rede (nunca
 * chegou a ter resposta) e qualquer erro que não veio daqui. */
export function readTripRequestErrorStatus(error: unknown): number | undefined {
  if (!(error instanceof Error) || !('status' in error)) return undefined
  const status = (error as TripRequestError).status
  return typeof status === 'number' ? status : undefined
}

function readErrorCode(payload: unknown): string {
  if (isRecord(payload) && isRecord(payload.error) && isString(payload.error.code)) {
    return payload.error.code
  }
  return TRIP_ERROR.REQUEST_FAILED
}

/** Spec 185 RF8: `[{field, message}]` quando o servidor manda; ausente ou malformado vira `undefined`. */
function readErrorDetails(
  payload: unknown,
): readonly Readonly<{ field: string; message: string }>[] | undefined {
  if (!isRecord(payload) || !isRecord(payload.error) || !Array.isArray(payload.error.details)) {
    return undefined
  }
  const details: readonly unknown[] = payload.error.details
  const isDetail = (detail: unknown): detail is Readonly<{ field: string; message: string }> =>
    isRecord(detail) && isString(detail.field) && isString(detail.message)
  return details.every(isDetail) ? details : undefined
}

async function requestJson(
  input: Readonly<{ fetch: ClientDependencies['fetch']; request: Request }>,
): Promise<unknown> {
  let response: Response
  try {
    response = await input.fetch(input.request)
  } catch (cause) {
    // Cancelamento não é falha de rede: o separador bipa rápido, e a leitura nova aborta a anterior.
    if (input.request.signal.aborted) throw cause
    throw requestError(TRIP_ERROR.REQUEST_FAILED)
  }
  const rawBody = await response.text()
  let payload: unknown
  try {
    payload = rawBody.length === 0 ? {} : (JSON.parse(rawBody) as unknown)
  } catch {
    throw requestError(response.ok ? TRIP_ERROR.RESPONSE_INVALID : TRIP_ERROR.REQUEST_FAILED)
  }
  if (!response.ok) {
    throw requestError(readErrorCode(payload), response.status, readErrorDetails(payload))
  }
  return payload
}

async function authorizedRequest(
  input: Readonly<{
    body?: string
    dependencies: ClientDependencies
    /** Multipart — nunca junto com `body`. O `content-type` (com a fronteira) é o próprio `fetch`. */
    form?: FormData
    idempotencyKey?: string
    method: 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT'
    path: string
    signal?: AbortSignal
  }>,
): Promise<unknown> {
  const accessToken = await input.dependencies.getAccessToken()
  const headers: Record<string, string> = { authorization: `Bearer ${accessToken}` }
  if (input.body !== undefined) headers['content-type'] = 'application/json'
  if (input.idempotencyKey !== undefined) headers['idempotency-key'] = input.idempotencyKey
  const requestInit: RequestInit = { cache: 'no-store', headers, method: input.method }
  if (input.body !== undefined) requestInit.body = input.body
  if (input.form !== undefined) requestInit.body = input.form
  if (input.signal !== undefined) requestInit.signal = input.signal

  return requestJson({
    fetch: input.dependencies.fetch,
    request: new Request(`${input.dependencies.apiUrl}${input.path}`, requestInit),
  })
}

function readDeliveryProofOverrides(input: unknown): readonly DeliveryProofSettingsOverride[] {
  if (!isRecord(input) || !Array.isArray(input.overrides)) {
    throw requestError(TRIP_ERROR.RESPONSE_INVALID)
  }
  if (!input.overrides.every(isDeliveryProofSettingsOverride)) {
    throw requestError(TRIP_ERROR.RESPONSE_INVALID)
  }
  return input.overrides.map(normalizeDeliveryProofFieldSettings)
}

/** Spec 218 RF-C1/RF-C4: o par irmão da leitura acima, por contratante. */
function readDeliveryProofContractorOverrides(
  input: unknown,
): readonly DeliveryProofSettingsContractorOverride[] {
  if (!isRecord(input) || !Array.isArray(input.overrides)) {
    throw requestError(TRIP_ERROR.RESPONSE_INVALID)
  }
  if (!input.overrides.every(isDeliveryProofSettingsContractorOverride)) {
    throw requestError(TRIP_ERROR.RESPONSE_INVALID)
  }
  return input.overrides.map(normalizeDeliveryProofFieldSettings)
}

function readOccurrenceAttachmentOverridesOrThrow(input: unknown): OccurrenceAttachmentOverrides {
  const overrides = readOccurrenceAttachmentOverrides(input)
  if (overrides === undefined) throw requestError(TRIP_ERROR.RESPONSE_INVALID)
  return overrides
}

function readEnvelopeData(input: unknown): unknown {
  if (!isRecord(input) || !('data' in input)) throw requestError(TRIP_ERROR.RESPONSE_INVALID)
  return input.data
}

/** Spec 156 T8b: a resposta comum de `field-delivery`/`field-return` (T6). */
function readFieldSettlementResult(response: unknown): FieldSettlementResult {
  const data = readEnvelopeData(response)
  if (
    !isRecord(data) ||
    typeof data.alreadySettled !== 'boolean' ||
    !isString(data.id) ||
    typeof data.stopCompleted !== 'boolean' ||
    typeof data.tripCompleted !== 'boolean'
  ) {
    throw requestError(TRIP_ERROR.RESPONSE_INVALID)
  }
  return {
    alreadySettled: data.alreadySettled,
    id: data.id,
    stopCompleted: data.stopCompleted,
    tripCompleted: data.tripCompleted,
  }
}

/**
 * Spec 156 T5: `confirm-load`, `start-route` e `arrive` levam corpo vazio ou só `driverId` — o
 * espalhamento condicional evita `body: undefined` explícito, que `exactOptionalPropertyTypes`
 * recusa mesmo quando o valor é o mesmo de "propriedade ausente".
 */
function officeDriverSelectionBody(driverId: string | undefined): Readonly<{ body?: string }> {
  return driverId === undefined ? {} : { body: JSON.stringify({ driverId }) }
}

function buildSearch(
  input: Readonly<{
    cursor: null | string
    direction?: 'backward' | 'forward'
    limit: number
    offset?: number
  }>,
  filters: Readonly<Record<string, string | undefined>>,
): string {
  const search = new URLSearchParams()
  if (input.cursor !== null) search.set('cursor', input.cursor)
  if (input.direction === 'backward') search.set('direction', 'backward')
  if (input.offset !== undefined) search.set('offset', String(input.offset))
  search.set('limit', String(input.limit))
  for (const key of Object.keys(filters).sort()) {
    const value = filters[key]
    if (value !== undefined && value.length > 0) search.set(key, value)
  }
  return search.toString()
}

export function createTripClient(dependencies: ClientDependencies): TripClient {
  const adapters = createTripResponseAdapters()
  const reviewAdapters = createTripReviewAdapters()
  /** Spec 352: só manda os ganhos no `PUT` depois de ler uma resposta que os trouxe (painel antes da API). */
  let isGainSupported = false

  function documentPath(input: TripDocumentActionInput): string {
    return `${TRIPS_PATH}/${input.tripId}/documents/${input.documentId}`
  }

  return {
    async batchStatus(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          action: input.action,
          documentIds: input.documentIds,
          note: input.note ?? null,
        }),
        dependencies,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/documents/batch-status`,
      })
      return adapters.batchStatusResultFromApi(readEnvelopeData(response))
    },
    async cancelTrip(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/cancel`,
      })
      return adapters.cancelTripResultFromApi(readEnvelopeData(response))
    },
    async closeTrip(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({ reason: input.reason }),
        dependencies,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/close`,
      })
      return adapters.tripDetailFromApi(readEnvelopeData(response))
    },
    async startFieldTrip(input) {
      const response = await authorizedRequest({
        ...officeDriverSelectionBody(input.driverId),
        dependencies,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/start-route`,
      })
      return adapters.fieldTripStepResultFromApi(readEnvelopeData(response))
    },
    async reportStopArrival(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({ arrivedAt: input.arrivedAt, driverId: input.driverId }),
        dependencies,
        idempotencyKey: input.idempotencyKey,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/stops/${input.stopId}/arrive`,
      })
      return adapters.fieldReportIdResultFromApi(readEnvelopeData(response))
    },
    async reportStopOccurrence(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          description: input.description,
          distanceMeters: input.distanceMeters,
          documentId: input.documentId,
          driverId: input.driverId,
          kind: input.kind,
        }),
        dependencies,
        idempotencyKey: input.idempotencyKey,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/stops/${input.stopId}/occurrences`,
      })
      return adapters.fieldReportIdResultFromApi(readEnvelopeData(response))
    },
    async readFieldOccurrenceTypes(input) {
      /** Spec 270 (D5): as notas do lote — o servidor lê a contratante de cada uma e oferece a interseção. */
      const documentIds = input?.documentIds ?? []
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path:
          documentIds.length === 0
            ? TRIP_FIELD_OCCURRENCE_TYPES_PATH
            : `${TRIP_FIELD_OCCURRENCE_TYPES_PATH}?${new URLSearchParams({ documentIds: documentIds.join(',') }).toString()}`,
      })
      return adapters.fieldOccurrenceTypesFromApi(readEnvelopeData(response))
    },
    async listSeparationOccurrenceTypes(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${TRIPS_PATH}/${input.tripId}/documents/${input.documentId}/occurrence-types`,
      })
      return adapters.occurrenceTypesFromApi(readEnvelopeData(response))
    },
    async registerFieldOccurrences(input) {
      const form = new FormData()
      for (const documentId of input.documentIds) form.append('documentIds', documentId)
      form.set('occurrenceTypeId', input.occurrenceTypeId)
      form.set('note', input.note)
      if (input.driverId !== undefined) form.set('driverId', input.driverId)
      if (input.file !== undefined) form.set('file', input.file)

      const response = await authorizedRequest({
        dependencies,
        form,
        idempotencyKey: input.idempotencyKey,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/documents/field-occurrences`,
      })
      return adapters.fieldOccurrenceBatchResultFromApi(readEnvelopeData(response))
    },
    async reportFieldDelivery(input) {
      const form = new FormData()
      form.set('deliveredAt', input.deliveredAt)
      form.set('file', input.imageBlob)
      if (input.thumbnailBlob !== undefined) form.set('thumbnail', input.thumbnailBlob)
      if (input.driverId !== undefined) form.set('driverId', input.driverId)
      if (input.receiverDocument !== undefined) form.set('receiverDocument', input.receiverDocument)
      if (input.receiverName !== undefined) form.set('receiverName', input.receiverName)

      const response = await authorizedRequest({
        dependencies,
        form,
        idempotencyKey: input.idempotencyKey,
        method: 'POST',
        path: `${documentPath(input)}/field-delivery`,
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      })
      return adapters.reportFieldDeliveryResultFromApi(readEnvelopeData(response))
    },
    async attachFieldProof(input) {
      const form = new FormData()
      form.set('file', input.imageBlob)
      form.set('kind', input.kind)
      if (input.thumbnailBlob !== undefined) form.set('thumbnail', input.thumbnailBlob)
      if (input.driverId !== undefined) form.set('driverId', input.driverId)
      if (input.receiverName !== undefined) form.set('receiverName', input.receiverName)
      if (input.receivedBy !== undefined) form.set('receivedBy', input.receivedBy)
      if (input.receivedByDetail !== undefined) form.set('receivedByDetail', input.receivedByDetail)
      if (input.replaceDriverProof !== undefined) {
        form.set('replaceDriverProof', 'true')
        form.set('replaceReason', input.replaceDriverProof.reason)
      }

      const response = await authorizedRequest({
        dependencies,
        form,
        idempotencyKey: input.idempotencyKey,
        method: 'POST',
        path: `${documentPath(input)}/field-proof`,
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      })
      return adapters.fieldReportIdResultFromApi(readEnvelopeData(response))
    },
    async readTripAllowedActions(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${TRIPS_PATH}/${input.tripId}/allowed-actions`,
      })
      return parseTripAllowedActions({
        trip: { documentIds: input.documentIds, stopIds: input.stopIds },
        value: readEnvelopeData(response),
      })
    },
    async createTrip(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          /** Spec 143 D4: ausente sugere pela duração — nunca `dailyAllowanceDays: undefined`. */
          ...(input.dailyAllowanceDays === undefined
            ? {}
            : { dailyAllowanceDays: input.dailyAllowanceDays }),
          driverIds: input.driverIds,
          /** Spec 149: só quando há ajudante — o corpo sem ele continua o de antes. */
          ...(input.helperIds === undefined || input.helperIds.length === 0
            ? {}
            : { helperIds: input.helperIds }),
          /** Spec 327: só com valor informado — o corpo sem ele continua o de antes. */
          ...(input.paidAmounts === undefined || Object.keys(input.paidAmounts).length === 0
            ? {}
            : { paidAmounts: input.paidAmounts }),
          vehicleId: input.vehicleId,
        }),
        dependencies,
        method: 'POST',
        path: TRIPS_PATH,
      })
      return adapters.tripDetailFromApi(readEnvelopeData(response))
    },
    async changeTripCrew(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          ...(input.driverIds === undefined ? {} : { driverIds: input.driverIds }),
          ...(input.helperIds === undefined ? {} : { helperIds: input.helperIds }),
          ...(input.vehicleId === undefined ? {} : { vehicleId: input.vehicleId }),
        }),
        dependencies,
        method: 'PATCH',
        path: `${TRIPS_PATH}/${input.tripId}/crew`,
      })
      return adapters.tripDetailFromApi(readEnvelopeData(response))
    },
    async transferTripCrew(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          driverIds: input.driverIds,
          helperIds: input.helperIds,
          reason: input.reason,
        }),
        dependencies,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/crew-transfers`,
      })
      const data = readEnvelopeData(response)
      if (!isRecord(data)) throw requestError(TRIP_ERROR.RESPONSE_INVALID)
      try {
        return {
          transfer: parseCrewTransfer(data.transfer),
          trip: adapters.tripDetailFromApi(data.trip),
        }
      } catch {
        throw requestError(TRIP_ERROR.RESPONSE_INVALID)
      }
    },
    async linkDocumentsAfterDispatch(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({ nfeDocumentIds: input.nfeDocumentIds, reason: input.reason }),
        dependencies,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/documents/after-dispatch`,
      })
      const data = readEnvelopeData(response)
      if (!isRecord(data)) throw requestError(TRIP_ERROR.RESPONSE_INVALID)
      try {
        return {
          link: parseDocumentLinkAfterDispatch(data.link),
          trip: adapters.tripDetailFromApi(data.trip),
        }
      } catch {
        throw requestError(TRIP_ERROR.RESPONSE_INVALID)
      }
    },
    async acceptMultiVehicleSuggestion(input) {
      const response = await authorizedRequest({
        /**
         * ⚠️ Sem seleção e sem ordem o corpo **não é enviado**: a rota lê corpo opcional pela
         * ausência de `content-type`, e mandar `{}` faria toda instalação anterior a esta spec
         * passar por um caminho novo sem precisar.
         */
        ...(input.vehicleIds === undefined &&
        input.stopOrderByVehicle === undefined &&
        input.releaseUnplacedFromLayoutIds === undefined &&
        input.routeChoiceByVehicle === undefined
          ? {}
          : {
              body: JSON.stringify({
                ...(input.releaseUnplacedFromLayoutIds === undefined
                  ? {}
                  : { releaseUnplacedFromLayoutIds: input.releaseUnplacedFromLayoutIds }),
                ...(input.routeChoiceByVehicle === undefined
                  ? {}
                  : { routeChoiceByVehicle: input.routeChoiceByVehicle }),
                ...(input.stopOrderByVehicle === undefined
                  ? {}
                  : { stopOrderByVehicle: input.stopOrderByVehicle }),
                ...(input.vehicleIds === undefined ? {} : { vehicleIds: input.vehicleIds }),
              }),
            }),
        dependencies,
        method: 'POST',
        path: `${ROUTE_SUGGESTIONS_PATH}/${input.suggestionId}/accept`,
      })
      return acceptedMultiVehicleSuggestionFromApi(readEnvelopeData(response))
    },
    async createMultiVehicleSuggestion(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          nfeDocumentIds: input.nfeDocumentIds,
          vehicles: input.vehicles,
        }),
        dependencies,
        method: 'POST',
        path: `${ROUTE_SUGGESTIONS_PATH}/multi-vehicle`,
      })
      return multiVehicleSuggestionFromApi(readEnvelopeData(response))
    },
    async readMultiVehicleProposal(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${ROUTE_SUGGESTIONS_PATH}/${input.suggestionId}`,
      })
      return multiVehicleProposalFromApi(readEnvelopeData(response))
    },
    async readMultiVehicleSuggestion(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${ROUTE_SUGGESTIONS_PATH}/${input.suggestionId}`,
      })
      return multiVehicleSuggestionFromApi(readEnvelopeData(response))
    },
    async fieldDeliverDocument(input) {
      const form = new FormData()
      form.set('deliveredAt', input.deliveredAt)
      if (input.driverId !== undefined) form.set('driverId', input.driverId)

      const response = await authorizedRequest({
        dependencies,
        form,
        idempotencyKey: input.idempotencyKey,
        method: 'POST',
        path: `${documentPath(input)}/field-delivery`,
      })
      return readFieldSettlementResult(response)
    },
    async fieldReturnDocument(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          driverId: input.driverId,
          reason: input.reason,
          returnedAt: input.returnedAt,
        }),
        dependencies,
        idempotencyKey: input.idempotencyKey,
        method: 'POST',
        path: `${documentPath(input)}/field-return`,
      })
      return readFieldSettlementResult(response)
    },
    async readTripDocumentProducts(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${documentPath(input)}/products`,
      })
      return adapters.documentProductsFromApi(readEnvelopeData(response))
    },
    async correctGeocodedAddress(input) {
      await authorizedRequest({
        body: JSON.stringify({ latitude: input.latitude, longitude: input.longitude }),
        dependencies,
        method: 'PATCH',
        /**
         * ⚠️ A chave **não é UUID** — é `cityCode|postalCode|number`. Sem `encodeURIComponent` o
         * pipe e a barra quebram o caminho, e o servidor responde 404 para um endereço que existe.
         */
        path: `/geocoded-addresses/${encodeURIComponent(input.addressKey)}`,
      })
    },
    async listOccurrenceTypes() {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: OCCURRENCE_TYPES_PATH,
      })
      return adapters.occurrenceTypesFromApi(readEnvelopeData(response))
    },
    async saveOccurrenceType(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          active: input.active,
          allowsMultipleItems: input.allowsMultipleItems,
          attachmentMode: input.attachmentMode,
          /** Spec 271: o bloco "E-mail à contratante" — só vai o que a edição muda; `null`/`[]` limpam. */
          ...(input.contractorNotificationTemplateKey === undefined
            ? {}
            : { contractorNotificationTemplateKey: input.contractorNotificationTemplateKey }),
          ...(input.contractorMailWatcherUserIds === undefined
            ? {}
            : { contractorMailWatcherUserIds: input.contractorMailWatcherUserIds }),
          ...(input.contractorMailRecipientContactIds === undefined
            ? {}
            : { contractorMailRecipientContactIds: input.contractorMailRecipientContactIds }),
          ...(input.emailsContractor === undefined
            ? {}
            : { emailsContractor: input.emailsContractor }),
          emailTemplateKey: input.emailTemplateKey,
          /** Spec 270: escopo e lista vão juntos — só quando a edição os muda. */
          ...(input.contractorScope === undefined || input.contractorIds === undefined
            ? {}
            : { contractorIds: input.contractorIds, contractorScope: input.contractorScope }),
          /** Spec 248 RF1: o retorno da contratante — só vai o que a edição muda. */
          ...(input.contractorReplyAlertIntervalMinutes === undefined
            ? {}
            : { contractorReplyAlertIntervalMinutes: input.contractorReplyAlertIntervalMinutes }),
          ...(input.contractorReplyAlertMaxCount === undefined
            ? {}
            : { contractorReplyAlertMaxCount: input.contractorReplyAlertMaxCount }),
          ...(input.contractorReplyAlertMode === undefined
            ? {}
            : { contractorReplyAlertMode: input.contractorReplyAlertMode }),
          ...(input.contractorReplyAttachmentKind === undefined
            ? {}
            : { contractorReplyAttachmentKind: input.contractorReplyAttachmentKind }),
          ...(input.contractorReplyMode === undefined
            ? {}
            : { contractorReplyMode: input.contractorReplyMode }),
          ...(input.contractorReplyAcknowledgementQuickReplyId === undefined
            ? {}
            : {
                contractorReplyAcknowledgementQuickReplyId:
                  input.contractorReplyAcknowledgementQuickReplyId,
              }),
          ...(input.contractorReplyResolveOnDelivery === undefined
            ? {}
            : { contractorReplyResolveOnDelivery: input.contractorReplyResolveOnDelivery }),
          ...(input.contractorReplyWaitHours === undefined
            ? {}
            : { contractorReplyWaitHours: input.contractorReplyWaitHours }),
          ...(input.driverReplyTemplate === undefined
            ? {}
            : { driverReplyTemplate: input.driverReplyTemplate }),
          ...(input.clientEmailType === undefined
            ? {}
            : { clientEmailType: input.clientEmailType }),
          ...(input.clientEmailSendMode === undefined
            ? {}
            : { clientEmailSendMode: input.clientEmailSendMode }),
          ...(input.clientChannel === undefined ? {} : { clientChannel: input.clientChannel }),
          ...(input.clientChannels === undefined ? {} : { clientChannels: input.clientChannels }),
          ...(input.asksClientContact === undefined
            ? {}
            : { asksClientContact: input.asksClientContact }),
          ...(input.asksNewDueDate === undefined ? {} : { asksNewDueDate: input.asksNewDueDate }),
          ...(input.showClientChargeSealToDriver === undefined
            ? {}
            : { showClientChargeSealToDriver: input.showClientChargeSealToDriver }),
          ...(input.blocksContractorNotice === undefined
            ? {}
            : { blocksContractorNotice: input.blocksContractorNotice }),
          ...(input.countsCargoOnPickupTrip === undefined
            ? {}
            : { countsCargoOnPickupTrip: input.countsCargoOnPickupTrip }),
          ...(input.createsCanhotoPickup === undefined
            ? {}
            : { createsCanhotoPickup: input.createsCanhotoPickup }),
          ...(input.duplicateRequestPolicy === undefined
            ? {}
            : { duplicateRequestPolicy: input.duplicateRequestPolicy }),
          ...(input.arrivalTimeMode === undefined
            ? {}
            : { arrivalTimeMode: input.arrivalTimeMode }),
          ...(input.locationMode === undefined ? {} : { locationMode: input.locationMode }),
          ...(input.minWaitAfterArrivalMinutes === undefined
            ? {}
            : { minWaitAfterArrivalMinutes: input.minWaitAfterArrivalMinutes }),
          ...(input.driverLockMinutes === undefined
            ? {}
            : { driverLockMinutes: input.driverLockMinutes }),
          ...(input.forwardToNoteRecipient === undefined
            ? {}
            : { forwardToNoteRecipient: input.forwardToNoteRecipient }),
          /** Spec 248 T4.7: o e-mail ao terceiro — a CHECK exige assunto e corpo juntos com qualquer envio ligado. */
          ...(input.forwardToInformedEmail === undefined
            ? {}
            : { forwardToInformedEmail: input.forwardToInformedEmail }),
          ...(input.forwardEmailSubject === undefined
            ? {}
            : { forwardEmailSubject: input.forwardEmailSubject }),
          ...(input.forwardEmailBody === undefined
            ? {}
            : { forwardEmailBody: input.forwardEmailBody }),
          /** Spec 218 (D1, RF-B5): ausente é "não mexe" — nunca manda `flow: undefined` no corpo. */
          ...(input.flow === undefined ? {} : { flow: input.flow }),
          /** Spec 241 RF4: mesma regra do `flow` — ausente é "não mexe". */
          ...(input.itemsMode === undefined ? {} : { itemsMode: input.itemsMode }),
          /** Spec 246 RF4: os cinco campos novos seguem a mesma regra — só vão quando a edição os muda. */
          ...(input.itemsMinimumCount === undefined
            ? {}
            : { itemsMinimumCount: input.itemsMinimumCount }),
          ...(input.iconName === undefined ? {} : { iconName: input.iconName }),
          leavesDocumentBehind: input.leavesDocumentBehind,
          ...(input.moments === undefined ? {} : { moments: input.moments }),
          name: input.name,
          ...(input.noteMode === undefined ? {} : { noteMode: input.noteMode }),
          notifies: input.notifies,
          occurrenceTypeId: input.occurrenceTypeId,
          ...(input.photoMinimumCount === undefined
            ? {}
            : { photoMinimumCount: input.photoMinimumCount }),
          redeliveryPolicy: input.redeliveryPolicy,
          ...(input.signatureMode === undefined ? {} : { signatureMode: input.signatureMode }),
          /** Spec 247 RF1: a devolução com somas — mesma regra, só vai o que a edição muda. */
          ...(input.referenceNumberMode === undefined
            ? {}
            : { referenceNumberMode: input.referenceNumberMode }),
          ...(input.referenceNumberLabel === undefined
            ? {}
            : { referenceNumberLabel: input.referenceNumberLabel }),
          ...(input.declaredAmountMode === undefined
            ? {}
            : { declaredAmountMode: input.declaredAmountMode }),
          ...(input.declaredAmountScope === undefined
            ? {}
            : { declaredAmountScope: input.declaredAmountScope }),
          ...(input.declaredAmountLabel === undefined
            ? {}
            : { declaredAmountLabel: input.declaredAmountLabel }),
          stage: input.stage,
        }),
        dependencies,
        method: 'PUT',
        path: OCCURRENCE_TYPES_PATH,
      })
      return adapters.occurrenceTypeFromApi(readEnvelopeData(response))
    },
    async listOccurrenceAttachmentOverrides(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: occurrenceTypeAttachmentOverridesPath(input.occurrenceTypeId),
      })
      return readOccurrenceAttachmentOverridesOrThrow(readEnvelopeData(response))
    },
    async listOccurrenceAttachmentOverridesBatch() {
      try {
        const response = await authorizedRequest({
          dependencies,
          method: 'GET',
          path: OCCURRENCE_TYPE_ATTACHMENT_OVERRIDES_BATCH_PATH,
        })
        const overrides = readOccurrenceAttachmentOverridesBatch(readEnvelopeData(response))
        if (overrides === undefined) throw requestError(TRIP_ERROR.RESPONSE_INVALID)
        return overrides
      } catch (error) {
        if (readTripRequestErrorStatus(error) === 404) return []
        throw error
      }
    },
    /** O corpo do `PUT` é o conjunto inteiro das duas listas — o que não veio sai. */
    async replaceOccurrenceAttachmentOverrides(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          contractorOverrides: input.contractorOverrides,
          recipientOverrides: input.recipientOverrides,
        }),
        dependencies,
        method: 'PUT',
        path: occurrenceTypeAttachmentOverridesPath(input.occurrenceTypeId),
      })
      return readOccurrenceAttachmentOverridesOrThrow(readEnvelopeData(response))
    },
    async listContractors() {
      const contractors: ContractorSummary[] = []
      let cursor: null | string = null
      for (let page = 0; page < CONTRACTOR_DIRECTORY_MAX_PAGES; page += 1) {
        // O cursor da próxima página só existe depois da resposta desta: não há o que paralelizar.
        const response: unknown = await authorizedRequest({
          dependencies,
          method: 'GET',
          path: `${CONTRACTORS_PATH}?limit=${String(CONTRACTOR_DIRECTORY_PAGE_SIZE)}${cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`}`,
        })
        contractors.push(...contractorSummariesFromApi(response))
        cursor = readContractorNextCursor(response)
        if (cursor === null) break
      }
      return contractors
    },
    async readSettingsResolution(input) {
      const search = new URLSearchParams()
      if (input.contractorId !== null) search.set('contractorId', input.contractorId)
      if (input.recipientTaxId !== null) search.set('recipientTaxId', input.recipientTaxId)

      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${SETTINGS_RESOLUTION_PATH}?${search.toString()}`,
      })
      const data = readEnvelopeData(response)
      if (!isSettingsResolutionView(data)) throw requestError(TRIP_ERROR.RESPONSE_INVALID)
      return { ...data, deliveryProof: normalizeDeliveryProofFieldSettings(data.deliveryProof) }
    },
    async readDeliveryProofSettings() {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: DELIVERY_PROOF_SETTINGS_PATH,
      })
      const data = readEnvelopeData(response)
      if (!isCompanyDeliveryProofSettings(data)) throw requestError(TRIP_ERROR.RESPONSE_INVALID)
      isGainSupported = hasGainFields(data)
      return normalizeCompanyDeliveryProofSettings(data)
    },
    async readFieldDeliverySettings() {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: FIELD_DELIVERY_SETTINGS_PATH,
      })
      const data = readEnvelopeData(response)
      if (!isFieldDeliverySettings(data)) throw requestError(TRIP_ERROR.RESPONSE_INVALID)
      return data
    },
    async readFieldDeliveryDocuments(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: TRIP_FIELD_DELIVERY_DOCUMENTS_PATH(input.tripId),
      })
      const data = readEnvelopeData(response)
      if (!isFieldDeliveryOcrDocumentsResponse(data))
        throw requestError(TRIP_ERROR.RESPONSE_INVALID)
      return data.documents
    },
    async saveDeliveryProofSettings(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          ...(isGainSupported
            ? {
                appDeliveryBonusPoints: input.appDeliveryBonusPoints,
                orderedFlowBonusPoints: input.orderedFlowBonusPoints,
                punctualPhotoBonusPoints: input.punctualPhotoBonusPoints,
                whatsappPunctualPhotoBonusPoints: input.whatsappPunctualPhotoBonusPoints,
              }
            : {}),
          latePenaltyPoints: input.latePenaltyPoints,
          missingAfterHours: input.missingAfterHours,
          missingPenaltyPoints: input.missingPenaltyPoints,
          photo: input.photo,
          proofRadiusMeters: input.proofRadiusMeters,
          proofWindowMinutes: input.proofWindowMinutes,
          receivedBy: input.receivedBy,
          receiverDocument: input.receiverDocument,
          receiverName: input.receiverName,
          signature: input.signature,
        }),
        dependencies,
        method: 'PUT',
        path: DELIVERY_PROOF_SETTINGS_PATH,
      })
      const data = readEnvelopeData(response)
      if (!isCompanyDeliveryProofSettings(data)) throw requestError(TRIP_ERROR.RESPONSE_INVALID)
      isGainSupported = hasGainFields(data)
      return normalizeCompanyDeliveryProofSettings(data)
    },
    async saveCanhotoOcrEnabled(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          canhotoOcrEnabled: input.canhotoOcrEnabled,
          photo: input.photo,
          receivedBy: input.receivedBy,
          receiverDocument: input.receiverDocument,
          receiverName: input.receiverName,
          signature: input.signature,
        }),
        dependencies,
        method: 'PUT',
        path: DELIVERY_PROOF_SETTINGS_PATH,
      })
      const data = readEnvelopeData(response)
      if (!isCompanyDeliveryProofSettings(data)) throw requestError(TRIP_ERROR.RESPONSE_INVALID)
      isGainSupported = hasGainFields(data)
      return normalizeCompanyDeliveryProofSettings(data)
    },
    async listDeliveryProofOverrides() {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: DELIVERY_PROOF_OVERRIDES_PATH,
      })
      return readDeliveryProofOverrides(readEnvelopeData(response))
    },
    /** O corpo do `PUT` é o conjunto inteiro — o que não veio sai. */
    async replaceDeliveryProofOverrides(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          overrides: input.overrides.map((override) => ({
            photo: override.photo,
            receivedBy: override.receivedBy,
            receiverDocument: override.receiverDocument,
            receiverName: override.receiverName,
            signature: override.signature,
            taxId: override.taxId,
          })),
        }),
        dependencies,
        method: 'PUT',
        path: DELIVERY_PROOF_OVERRIDES_PATH,
      })
      return readDeliveryProofOverrides(readEnvelopeData(response))
    },
    async listDeliveryProofContractorOverrides() {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: DELIVERY_PROOF_CONTRACTOR_OVERRIDES_PATH,
      })
      return readDeliveryProofContractorOverrides(readEnvelopeData(response))
    },
    /** O corpo do `PUT` é o conjunto inteiro — o que não veio sai. */
    async replaceDeliveryProofContractorOverrides(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          overrides: input.overrides.map((override) => ({
            contractorId: override.contractorId,
            photo: override.photo,
            receivedBy: override.receivedBy,
            receiverDocument: override.receiverDocument,
            receiverName: override.receiverName,
            signature: override.signature,
          })),
        }),
        dependencies,
        method: 'PUT',
        path: DELIVERY_PROOF_CONTRACTOR_OVERRIDES_PATH,
      })
      return readDeliveryProofContractorOverrides(readEnvelopeData(response))
    },
    async readTripOccurrences(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${documentPath(input)}/occurrences`,
      })
      return adapters.occurrencesFromApi(readEnvelopeData(response))
    },
    async readTripTimeline(input) {
      const search = buildSearch(
        { cursor: input.cursor, limit: input.limit },
        { documentId: input.documentId },
      )
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${TRIPS_PATH}/${encodeURIComponent(input.tripId)}/timeline?${search}`,
      })
      return adapters.tripTimelineFromApi(readEnvelopeData(response))
    },
    async registerTripOccurrence(input) {
      const form = new FormData()
      form.set('occurrenceTypeId', input.occurrenceTypeId)
      form.set('note', input.note)
      /**
       * Os dois campos saem juntos: `productCodes` é o contrato novo (repetido, um por item), e
       * `productCode` legado continua indo com o primeiro item para o bundle não quebrar contra
       * uma API que ainda não subiu — a API nova ignora o legado quando a lista vem.
       */
      /**
       * ⚠️ **Só a lista.** Mandar também o `productCode` antigo fazia a API responder `422`
       * (`OccurrenceProductSelectionConflictError`): com os dois preenchidos ninguém sabe qual
       * vale, e ela recusa em vez de escolher. Medido em staging em 23/09 com três itens marcados,
       * e a tela ainda traduzia o 422 para "sem conexão com o servidor".
       *
       * A linha do legado existia para sobreviver a uma API sem a lista; essa API não existe mais.
       */
      for (const productCode of input.productCodes) form.append('productCodes', productCode)
      /**
       * Spec 166 RF4/RF7: alinhadas por índice a `productCodes` — posição vazia é item sem
       * contagem. Sem a lista (chamador que não passa quantidade), cada posição sai em branco.
       */
      for (let index = 0; index < input.productCodes.length; index += 1) {
        form.append('productQuantities', input.productQuantities?.[index] ?? '')
        form.append('productQuantityUnits', input.productQuantityUnits?.[index] ?? '')
      }
      form.set('file', input.file)
      if (input.thumbnail !== undefined) form.set('thumbnail', input.thumbnail)

      const response = await authorizedRequest({
        dependencies,
        form,
        idempotencyKey: input.idempotencyKey,
        method: 'POST',
        path: `${documentPath(input)}/occurrences`,
      })
      return adapters.registeredOccurrenceFromApi(readEnvelopeData(response))
    },
    async correctTripOccurrenceItems(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          items: input.items,
          /** Spec 247 RF13: ausente mantém o gravado, `null` limpa — nunca manda `undefined` no corpo. */
          ...(input.declaredAmount === undefined ? {} : { declaredAmount: input.declaredAmount }),
          ...(input.referenceNumber === undefined
            ? {}
            : { referenceNumber: input.referenceNumber }),
        }),
        dependencies,
        idempotencyKey: input.idempotencyKey,
        method: 'PATCH',
        path: `${documentPath(input)}/occurrences/${input.occurrenceId}/items`,
      })
      return adapters.occurrenceWriteResultFromApi(readEnvelopeData(response))
    },
    async cancelTripOccurrence(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({ reason: input.reason }),
        dependencies,
        idempotencyKey: input.idempotencyKey,
        method: 'POST',
        path: `${documentPath(input)}/occurrences/${input.occurrenceId}/cancellation`,
      })
      return adapters.occurrenceWriteResultFromApi(readEnvelopeData(response))
    },
    async attachOccurrencePhoto(input) {
      const form = new FormData()
      form.set('file', input.file)
      if (input.thumbnail !== undefined) form.set('thumbnail', input.thumbnail)

      const response = await authorizedRequest({
        dependencies,
        form,
        idempotencyKey: input.idempotencyKey,
        method: 'POST',
        path: `${documentPath(input)}/occurrences/${input.occurrenceId}/attachments`,
      })
      return adapters.occurrenceAttachmentPositionFromApi(readEnvelopeData(response))
    },
    async readDeliveryProofs(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${documentPath(input)}/proof`,
      })
      return adapters.deliveryProofsFromApi(readEnvelopeData(response))
    },
    async readTripDeliveryProofs(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${TRIPS_PATH}/${input.tripId}/delivery-proofs`,
      })
      return adapters.tripDeliveryProofsFromApi(readEnvelopeData(response))
    },
    async canhotoReviewProof(input) {
      const response = await authorizedRequest({
        body: JSON.stringify(input.review),
        dependencies,
        method: 'PATCH',
        path: `${documentPath(input)}/proof/review`,
      })
      return canhotoReviewResultFromApi(readEnvelopeData(response))
    },
    async canhotoMoveProof(input) {
      const response = await authorizedRequest({
        body: JSON.stringify(canhotoMoveBody(input)),
        dependencies,
        method: 'POST',
        path: `${documentPath(input)}/proof/move`,
      })
      return canhotoMoveResultFromApi(readEnvelopeData(response))
    },
    /**
     * Consulta **própria**, fora do detalhe: a chamada ao OSRM custou 63 ms medidos, e o detalhe é
     * a leitura que abre a tela inteira. O mapa desenha as paradas e engrossa a linha depois.
     */
    async readRouteGeometry(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${TRIPS_PATH}/${input.tripId}/route-geometry`,
      })
      return adapters.routeGeometryFromApi(readEnvelopeData(response))
    },
    /**
     * A linha da estrada para pontos que ainda não são viagem — o mapa da montagem. Mesma resposta
     * da rota da viagem, e por isso o mesmo adaptador: `unavailable` com lista vazia quando o
     * roteirizador não responde, nunca uma reta devolvida como se fosse estrada.
     */
    async previewCargo(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          driverIds: input.driverIds,
          nfeDocumentIds: input.nfeDocumentIds,
          stopOrder: input.stopOrder,
          vehicleId: input.vehicleId,
        }),
        dependencies,
        method: 'POST',
        /**
         * ⚠️ **Com o prefixo `/trips`**, ao contrário de `/route-geometry` logo abaixo: a rota da
         * prévia mora em `${API_TRIPS_PATH}/cargo-preview` e a da geometria por pontos é de raiz.
         * Sem o prefixo o navegador levava 403 no preflight, a requisição falhava, `preview` ficava
         * `null` — e o painel de carga da montagem simplesmente não renderizava, sem erro na tela.
         */
        path: `${TRIPS_PATH}/cargo-preview`,
      })
      return adapters.tripCargoPreviewFromApi(readEnvelopeData(response))
    },
    async readCargoLayout(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${TRIP_CARGO_LAYOUTS_PATH}/${encodeURIComponent(input.layoutId)}`,
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      })
      return adapters.tripCargoLayoutPollFromApi(readEnvelopeData(response))
    },
    async listTripDocumentReviews(input) {
      const search = new URLSearchParams({
        status: input.status ?? 'pending',
        tripId: input.tripId,
      })
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${TRIP_DOCUMENT_REVIEWS_PATH}?${search.toString()}`,
      })
      return reviewAdapters.reviewsFromApi(readEnvelopeData(response))
    },
    async releaseUnplacedDocuments(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'POST',
        path: `${TRIPS_PATH}/${encodeURIComponent(input.tripId)}/cargo-layouts/${encodeURIComponent(input.layoutId)}/release-unplaced`,
      })
      return reviewAdapters.releaseFromApi(readEnvelopeData(response))
    },
    async readSwapSuggestions(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${TRIP_DOCUMENT_REVIEWS_PATH}/${encodeURIComponent(input.reviewId)}/swap-suggestions`,
      })
      return reviewAdapters.swapSuggestionsFromApi(readEnvelopeData(response))
    },
    async previewReviewChange(input) {
      const { reviewId, ...change } = input
      const response = await authorizedRequest({
        body: JSON.stringify(change),
        dependencies,
        method: 'POST',
        path: `${TRIP_DOCUMENT_REVIEWS_PATH}/${encodeURIComponent(reviewId)}/move-preview`,
      })
      return reviewAdapters.previewFromApi(readEnvelopeData(response))
    },
    async moveReview(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          targetTripId: input.targetTripId,
          validatedLayoutId: input.validatedLayoutId,
        }),
        dependencies,
        method: 'POST',
        path: `${TRIP_DOCUMENT_REVIEWS_PATH}/${encodeURIComponent(input.reviewId)}/move`,
      })
      return reviewAdapters.reviewFromApi(readEnvelopeData(response))
    },
    async swapReview(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          outTripDocumentId: input.outTripDocumentId,
          validatedLayoutId: input.validatedLayoutId,
        }),
        dependencies,
        method: 'POST',
        path: `${TRIP_DOCUMENT_REVIEWS_PATH}/${encodeURIComponent(input.reviewId)}/swap`,
      })
      const data = readEnvelopeData(response)
      if (typeof data !== 'object' || data === null) throw requestError(TRIP_ERROR.RESPONSE_INVALID)
      const swapped = data as { review?: unknown; swappedOut?: unknown }
      return {
        review: reviewAdapters.reviewFromApi(swapped.review),
        swappedOut: reviewAdapters.reviewFromApi(swapped.swappedOut),
      }
    },
    async readPointsRouteGeometry(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({ points: input.points, vehicleId: input.vehicleId }),
        dependencies,
        method: 'POST',
        path: '/route-geometry',
      })
      return adapters.routeGeometryFromApi(readEnvelopeData(response))
    },
    async dispatchTrip(input) {
      const response = await authorizedRequest({
        /**
         * Spec 185 RF4/RF9: `loadRemaining` e `force` são mutuamente exclusivos (400 do servidor
         * com os dois) — o escritório manda um ou outro, nunca os dois com valor.
         */
        body: JSON.stringify({
          ...(input.force === undefined ? {} : { force: input.force }),
          ...(input.forceReason === undefined ? {} : { forceReason: input.forceReason }),
          ...(input.loadRemaining === undefined ? {} : { loadRemaining: input.loadRemaining }),
        }),
        dependencies,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/dispatch`,
      })
      return adapters.dispatchTripResultFromApi(readEnvelopeData(response))
    },
    async findNfeDocumentByAccessKey(input) {
      const search = buildSearch(
        { cursor: null, limit: SCAN_LOOKUP_LIMIT },
        {
          accessKey: input.accessKey,
        },
      )
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${NFE_DOCUMENTS_PATH}?${search}`,
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      })
      return adapters.scannedNfeDocumentFromApi(response)
    },
    async linkTripDocumentsBatch(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({ nfeDocumentIds: input.nfeDocumentIds }),
        dependencies,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/documents/batch`,
      })
      return adapters.linkTripDocumentsBatchResultFromApi(readEnvelopeData(response))
    },
    async listNfeDocuments(input) {
      const search = buildSearch({ cursor: input.cursor, limit: input.limit }, {})
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${NFE_DOCUMENTS_PATH}?${search}`,
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      })
      return adapters.tripCandidateDocumentPageFromApi(response)
    },
    async getTrip(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${TRIPS_PATH}/${input.tripId}`,
      })
      return adapters.tripDetailFromApi(readEnvelopeData(response))
    },
    /**
     * Spec 065 D4bis: a chave de idempotência é do **clique**. Sem ela, dois toques com a rede lenta
     * criariam dois lotes para a mesma viagem — e lote de CT-e duplicado é emissão duplicada.
     */
    /**
     * Lista vazia é omitida: para a API, ausência e vazio são a viagem inteira, e mandar `[]` daria
     * a impressão de recorte onde não há.
     */
    async createTripCteBatch(input) {
      const chosen = input.tripDocumentIds ?? []
      const response = await authorizedRequest({
        ...(chosen.length === 0 ? {} : { body: JSON.stringify({ tripDocumentIds: [...chosen] }) }),
        dependencies,
        idempotencyKey: crypto.randomUUID(),
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/cte-batches`,
      })
      return adapters.tripCteBatchResultFromApi(readEnvelopeData(response))
    },
    /**
     * Spec 065 D4c: `null` é um dos três estados, e por isso o corpo o carrega por extenso — omitir
     * o campo faria o servidor recusar, que é o que se quer: ninguém adivinha exigência fiscal.
     */
    async setTripMdfeRequirement(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({ reason: input.reason, requiresMdfe: input.requiresMdfe }),
        dependencies,
        method: 'PUT',
        path: `${TRIPS_PATH}/${input.tripId}/mdfe-requirement`,
      })
      return adapters.tripMdfeRequirementFromApi(readEnvelopeData(response))
    },
    async setTripTrailer(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({ trailerVehicleId: input.trailerVehicleId }),
        dependencies,
        method: 'PUT',
        path: `${TRIPS_PATH}/${input.tripId}/trailer`,
      })
      return adapters.tripDetailFromApi(readEnvelopeData(response))
    },
    async readFiscalReadiness(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${TRIPS_PATH}/${input.tripId}/fiscal-readiness`,
      })
      return adapters.tripFiscalReadinessFromApi(readEnvelopeData(response))
    },
    async linkTripDocument(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          freightCalculationId: input.freightCalculationId,
          nfeDocumentId: input.nfeDocumentId,
        }),
        dependencies,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/documents`,
      })
      return adapters.tripDocumentFromApi(readEnvelopeData(response))
    },
    async listTrips(input) {
      const search = buildSearch(input, {
        createdFrom: input.filters?.createdFrom,
        createdUntil: input.filters?.createdUntil,
        driverIdIn: input.filters?.driverIdIn?.join(','),
        proofPendingEq:
          input.filters?.proofPendingEq === undefined
            ? undefined
            : String(input.filters.proofPendingEq),
        statusIn: input.filters?.statusIn?.join(','),
        vehicleIdIn: input.filters?.vehicleIdIn?.join(','),
      })
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${TRIPS_PATH}?${search}`,
      })
      return adapters.tripListFromApi(response)
    },
    async listDeliveryAddressHistory(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'GET',
        path: `${documentPath(input)}/delivery-address-history`,
      })
      return adapters.deliveryAddressHistoryFromApi(response)
    },
    async overrideDeliveryAddress(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({
          newAddress: input.newAddress,
          newLabel: input.newLabel,
          reason: input.reason,
          requestedBy: input.requestedBy,
        }),
        dependencies,
        method: 'POST',
        path: `${documentPath(input)}/delivery-address`,
      })
      return adapters.deliveryAddressOverrideFromApi(readEnvelopeData(response))
    },
    async planTripRoute(input) {
      const response = await authorizedRequest({
        ...(input.routeChoice === undefined
          ? {}
          : { body: JSON.stringify({ routeChoice: input.routeChoice }) }),
        dependencies,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/plan-route`,
      })
      return adapters.planTripRouteResultFromApi(readEnvelopeData(response))
    },
    async releaseTripDocument(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'DELETE',
        path: documentPath(input),
      })
      return adapters.tripDocumentFromApi(readEnvelopeData(response))
    },
    async autoOrderTripStops(input) {
      const response = await authorizedRequest({
        dependencies,
        method: 'POST',
        path: `${TRIPS_PATH}/${input.tripId}/stops/auto-order`,
      })
      return adapters.autoOrderTripStopsResultFromApi(readEnvelopeData(response))
    },
    async reorderTripStops(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({ stopIds: input.stopIds }),
        dependencies,
        method: 'PATCH',
        path: `${TRIPS_PATH}/${input.tripId}/stops/order`,
      })
      return adapters.reorderTripStopsResultFromApi(readEnvelopeData(response))
    },
    async transitionTripDocument(input) {
      const response = await authorizedRequest({
        body: JSON.stringify({ note: input.note ?? null }),
        dependencies,
        method: 'POST',
        path: `${documentPath(input)}/${input.action}`,
      })
      return adapters.transitionTripDocumentResultFromApi(readEnvelopeData(response))
    },
  }
}
