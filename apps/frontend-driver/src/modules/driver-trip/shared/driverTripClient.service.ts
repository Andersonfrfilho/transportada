/* Cópia por valor de apps/frontend-transportada/src/modules/driver-trip/shared/driverTripClient.service.ts (ADR-0075 §7). */
/* Copyright (c) 2026 Ada Technology. MIT License. */
import { getDriverEnvironment } from '@/modules/shared/environment.config'
import {
  getKeycloakAuthProvider,
  isIdentityError,
} from '@/modules/shared/KeycloakAuthProvider.provider'

import {
  buildClockFields,
  computeClockOffsetMs,
  driverClockOffset,
  MAX_CLOCK_SAMPLE_ROUND_TRIP_MS,
  type ClockOffsetStore,
  type EventClockStamp,
  type StampedReport,
} from './clockOffset.service'
import {
  isDriverOccurrenceType,
  PROOF_PUNCTUALITY_VALUES,
  type DriverCorrectionLetterDetail,
  type DriverFieldReport,
  type DriverOccurrenceKind,
  type DriverOccurrencePhoto,
  type DriverOccurrenceTypesResult,
  type DriverTripSnapshot,
  type ProofPunctuality,
  type StopOccurrenceReportReference,
} from './driverTrip.types'
import { buildDeviceProfile } from './deviceProfile.service'
import type {
  DriverRouteOccurrence,
  DriverRouteOccurrenceDetail,
  RouteOccurrenceKind,
  RouteOccurrencesReadResult,
} from './driverRouteOccurrence.types'
import {
  toDriverRouteOccurrenceDetail,
  toDriverRouteOccurrenceList,
  toRouteOccurrenceFileUrl,
} from './driverRouteOccurrenceResponse.validation'
import {
  DriverTripResponseError,
  toCorrectionLetterDetail,
  toDriverTripSnapshot,
} from './driverTripResponse.validation'
import { LATE_REGISTRATION_FIELD_ENABLED } from './lateRegistration.constant'
import { shouldSendLateRegistration } from './lateRegistration.service'
import {
  EVENT_KIND_SEND_FAILED,
  EVENT_KIND_STEP_TIMING,
  STEP_REPORT_SEND,
  STEP_TRIP_OPEN,
  STEP_UPLOAD_CONFIRM,
  STEP_UPLOAD_PUT,
  STEP_UPLOAD_SLOT,
} from './clientDiagnostics.constant'
import { createClientDiagnostics, type ClientDiagnostics } from './clientDiagnostics.service'
import type {
  DiagnosticFailureKind,
  DiagnosticsBatch,
  DiagnosticsSendResult,
  DiagnosticInput,
} from './clientDiagnostics.types'
import type { AttachmentSendOutcome } from './offlineAttachments.service'
import {
  PROOF_ORIGINAL_MAX_BYTES,
  resolveProofUploadVariant,
  type ProofUploadVariant,
} from './proofPhotoReduction.service'
import {
  occurrenceProgressKey,
  proofUploadProgress,
  readProofProcessingState,
  type ProofProcessingState,
} from './proofUploadProgress.service'
import type { ProofUploadFailure } from './proofUploadProgress.service'
import { sendFormWithUploadProgress, type UploadProgress } from './xhrMultipartTransport.service'
import { parseFieldReportResponse, type FieldReportResponse } from './fieldReportResponse.service'
import { withLegacyLocation, type DriverTripErrorDetail } from './offlineQueue.service'

const CURRENT_TRIP_PATH = '/me/trips/current'
const LOCATION_CONSENT_PATH = '/me/location-consent'
const CLIENT_DIAGNOSTICS_PATH = '/me/client-diagnostics'
/** Rede presa (sinal fraco, portal cativo) não pode deixar o painel carregando para sempre. */
const OCCURRENCE_TYPES_TIMEOUT_MILLISECONDS = 10_000

/**
 * ⚠️ **Toda espera de rede tem teto, e a falta de um prendeu um comprovante em produção.** Numa
 * conexão presa — sinal fraco que abre o socket e não anda, portal cativo — o `fetch` do celular
 * nunca se resolve. A drenagem é uma mutação única com trava (`createDrainScheduler`): enquanto a
 * requisição não assenta, o `onSettled` não roda, a trava não abre, e **todo** envio seguinte é
 * engolido, inclusive o "Enviar agora" do motorista. A tela segue dizendo "aguardando envio" com a
 * rede já perfeita, e só recarregar o aplicativo destrava. Medido em 02/10: entrega registrada
 * (`POST .../deliver` 201 às 12:33:42) e nenhuma requisição ao `/proof` jamais saiu do aparelho.
 *
 * Estourar o teto é **rede que não respondeu** (`OFFLINE`), não recusa: o item fica na fila e vai
 * de novo na próxima drenagem, que é o que já acontece no subsolo.
 */
const REQUEST_TIMEOUT_MILLISECONDS = 20_000
/**
 * O multipart leva a foto do canhoto, com teto de 960 KiB (`PROOF_PHOTO_MAX_BYTES`): perto de um
 * minuto num 2G de beira de estrada. O teto é generoso de propósito — ele existe contra a conexão
 * parada, não contra a conexão lenta.
 */
const UPLOAD_TIMEOUT_MILLISECONDS = 90_000
/** Spec 265: o original (até 12 MiB) em 3G leva o que a foto reduzida não leva; o teto continua contra a conexão parada. */
const ORIGINAL_UPLOAD_TIMEOUT_MILLISECONDS = 240_000
/** Spec 265 RF13: o upload do comprovante deixa `step_timing`/`send_failed` neste passo, rotulado com este `reportKind`. */
const PROOF_UPLOAD_REPORT_KIND = 'proof'
/** O refresh do token precede a requisição: sem teto aqui, o teto de baixo nunca é alcançado. */
const ACCESS_TOKEN_TIMEOUT_MILLISECONDS = 15_000

/**
 * Spec 159 (T11): a API recusa `accuracyMeters` acima de 10 km com `400` (item 4 da revisão). O
 * cliente nunca manda um valor que a API já sabe que vai recusar — precisão fora disso vira
 * ausência, exatamente como GPS desligado (ADR-0045 §3). Vale para a captura nova **e** para o que
 * já estava parado na fila offline com o valor antigo, sem teto: os dois passam por aqui.
 */
export const MAX_PROOF_ACCURACY_METERS = 10_000

export function clampProofAccuracyMeters(accuracyMeters: number | undefined): number | undefined {
  if (accuracyMeters === undefined) return undefined
  return accuracyMeters > MAX_PROOF_ACCURACY_METERS ? undefined : accuracyMeters
}

export const DRIVER_TRIP_ERROR = {
  /** A rede não respondeu. É o caso do subsolo, e ele **não** tira o item da fila. */
  OFFLINE: 'OFFLINE',
  RESPONSE_INVALID: 'RESPONSE_INVALID',
  /** Spec 179: o storage recusou o `PUT` da foto (URL vencida, assinatura) — resposta, não rede. */
  UPLOAD_FAILED: 'OCCURRENCE_UPLOAD_FAILED',
} as const

export class DriverTripRequestError extends Error {
  public readonly code: string
  /**
   * Spec 206 D9/RF8b: o `409 TRIP_HAS_STOP_EN_ROUTE` que o drenar de um item ANTIGO devolve — a
   * tela não viu a parada a caminho (outro aparelho, ou item enfileirado antes do snapshot). Sem
   * isto, o motivo/atalho da fila (RF8b) não teria como nomear a parada certa nesse caso — o cálculo
   * local (`resolveEnRouteStopId`) não sabe do que aconteceu em outro aparelho.
   */
  public readonly details: readonly DriverTripErrorDetail[] | undefined
  /** `true` só quando a rede falhou — recusa do servidor é resposta, e resposta não se repete. */
  public readonly isOffline: boolean
  /** Spec 254: a rede falhou porque o teto de espera estourou — o diagnóstico separa de "caiu". */
  public readonly isTimeout: boolean
  /** O status HTTP da recusa — a tela de pendentes imprime `status + código` como causa legível. */
  public readonly status: number | undefined

  public constructor(input: {
    code: string
    details?: readonly DriverTripErrorDetail[]
    isOffline: boolean
    isTimeout?: boolean
    status?: number
  }) {
    super(input.code)
    this.code = input.code
    this.details = input.details
    this.isOffline = input.isOffline
    this.isTimeout = input.isTimeout ?? false
    this.status = input.status
    this.name = 'DriverTripRequestError'
  }
}

/**
 * Quem falhou foi o caminho, não o item: gateway fora (502/503/504), limite de taxa (429) e tempo
 * esgotado (408). ⚠️ O 500 fica de fora — `failed-network` para a drenagem inteira, e um item que
 * derruba o servidor travaria todos os de trás por até 7 dias.
 */
const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([408, 429, 502, 503, 504])

export function isRetryableStatus(status: number | undefined): boolean {
  return status !== undefined && RETRYABLE_STATUSES.has(status)
}

/**
 * O resultado de um envio da fila. Rede caída **e** erro de identidade (`IDENTITY_*`: refresh sem
 * transporte, sessão vencida) são "tente depois" — o item fica drenável, sem causa de recusa, e sobe
 * depois de a rede ou a sessão voltarem. Só a resposta do servidor recusa.
 */
export function toAttachmentSendOutcome(error: unknown): AttachmentSendOutcome {
  if (error instanceof DriverTripRequestError && error.isOffline) return { kind: 'failed-network' }
  if (error instanceof DriverTripRequestError && isRetryableStatus(error.status)) {
    return { kind: 'failed-network' }
  }
  if (isIdentityError(error)) return { kind: 'failed-network' }
  const cause =
    error instanceof DriverTripRequestError
      ? error.status !== undefined
        ? `${error.status} ${error.code}`
        : error.code
      : 'REQUEST_FAILED'
  const details = error instanceof DriverTripRequestError ? error.details : undefined
  return { cause, ...(details === undefined ? {} : { details }), kind: 'rejected' }
}

/**
 * Por que um envio da fila ficou para depois, em palavras que a tela traduz. Só descreve — quem
 * decide continua sendo `toAttachmentSendOutcome`. `undefined` quando o servidor recusou (não é "depois").
 */
export function describeAttachmentFailure(error: unknown): ProofUploadFailure | undefined {
  if (toAttachmentSendOutcome(error).kind !== 'failed-network') return undefined
  if (error instanceof DriverTripRequestError) {
    if (error.isTimeout) return { kind: 'timeout' }
    if (error.isOffline) return { kind: 'network' }
    return error.status === undefined
      ? { kind: 'network' }
      : { kind: 'server', status: error.status }
  }
  return { kind: 'session' }
}

/** O que a tela sabe do envio de uma ocorrência: começou, quantos bytes saíram, terminou, ou parou por quê. */
export type OccurrenceUploadObserver = Readonly<{
  done: (key: string) => void
  fail: (key: string, failure: ProofUploadFailure) => void
  progress: (key: string, progress: UploadProgress) => void
  start: (key: string) => void
}>

type ClientDependencies = Readonly<{
  apiUrl: string
  /** Spec 234 D1: onde cada resposta bem-sucedida deixa o desvio do relógio; ausente, não se mede. */
  clockOffset?: ClockOffsetStore
  /** Spec 254: só observa — nunca muda o resultado de um envio; ausente, não se mede. */
  diagnostics?: Pick<ClientDiagnostics, 'record'> | undefined
  /** Spec 265 RF12: fábrica do `XMLHttpRequest` do envio com progresso; ausente, o comprovante sobe por `fetch`. */
  createXhr?: () => XMLHttpRequest
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  /**
   * Acompanhamento do envio da ocorrência de nota (foto e assinatura sobem antes do registro): só observa —
   * nunca muda o resultado. `key` é a chave de idempotência do toque.
   */
  occurrenceUpload?: OccurrenceUploadObserver
  getAccessToken: () => Promise<string>
  /** Só o teste passa, para fixar a hora do aparelho; em produção vale o `Date.now`. */
  now?: () => number
  /** Só o teste passa, para provar o teto sem esperar por ele; em produção vale o deste arquivo. */
  timeouts?: Readonly<{
    accessTokenMilliseconds?: number
    requestMilliseconds?: number
    uploadMilliseconds?: number
  }>
}>

export type SendOptions = Readonly<{ attempt: number }>

export type DriverTripDocumentFile = Readonly<{ blob: Blob; fileName: string }>

export type DriverTripManifestDownload = Readonly<{
  accessKey: string
  downloadUrl: string
  expiresAt: string
}>

export type DriverTripClient = Readonly<{
  /**
   * O comprovante **não passa pela fila**: ele anexa a uma entrega que já foi confirmada, e falhar
   * aqui não desfaz nada. Enfileirar arquivo é outro problema — tamanho, expurgo, cota do aparelho —
   * e está declarado como pendência em vez de resolvido pela metade.
   */
  /**
   * Spec 321 T6 (D4b): a foto do canhoto da coleta — `POST .../canhoto-pickups/:pickupId/proof`, só `kind=photo`.
   * Vai direto (sem fila): a coleta já está encaixada e a falha volta como erro para a tela mandar de novo.
   */
  sendCanhotoPickupPhoto: (input: {
    capturedAt?: string
    clockOffsetMs?: number
    file: File
    pickupId: string
  }) => Promise<Readonly<{ stopClosed: boolean; tripCompleted: boolean }>>
  attachProof: (input: {
    /** Spec 159 RF3/RF5-RF6: posição lida no momento da captura — opcional, e nunca bloqueia o anexo. */
    accuracyMeters?: number
    /** Idempotência POR ANEXO: gerada na captura e reenviada igual — o servidor não duplica o blob. */
    attachmentKey?: string
    /** ISO — referência de horário da RF5; sem ele, a API usa o recebimento no servidor. */
    capturedAt?: string
    /** Spec 234 D2: o desvio do relógio medido quando a foto foi captada; ausente, a API usa o piso de hoje. */
    clockOffsetMs?: number
    documentId: string
    file: File
    kind: 'cargo' | 'photo' | 'signature'
    /** Pedido do usuário (25/09): mesma marca do `deliver`/`return`, atrás do mesmo interruptor. */
    lateRegistration?: boolean
    latitude?: number
    longitude?: number
    /**
     * Spec 265 RF12: bytes enviados / total, vindos do `XMLHttpRequest` (o `fetch` não reporta envio).
     * Sem este callback — ou sem `XMLHttpRequest` — o envio segue pelo `fetch`, como antes.
     */
    onUploadProgress?: (progress: UploadProgress) => void
    /**
     * Spec 265 RF3: `reduced` (cabe em 960 KiB) ou `original` (a redução estourou o orçamento de 8 s).
     * Ausente, sai do tamanho do arquivo; assinatura e PDF não declaram variante.
     */
    variant?: ProofUploadVariant
    /** Spec 193 D1: quem recebeu, em relação ao destinatário, e o detalhe curto. */
    receivedBy?: string
    receivedByDetail?: string
    receiverDocument?: string
    receiverName?: string
    /** Spec 294 RF26: o motorista confirmou trocar o canhoto que a nota já tem. */
    replaceCanhoto?: boolean
    /** Spec 220 RF17: a miniatura do comprovante — opcional, nunca condição para o anexo subir. */
    thumbnail?: File
  }) => Promise<
    Readonly<{
      /** Spec 294 RF26: a mesma imagem já tinha chegado — nada foi gravado de novo; `attachedAt` é quando chegou. */
      duplicate?: Readonly<{ attachedAt: string }>
      id: string
      /** Spec 265 RF6/RF10: só `received`/`processing` aparecem; `ready` e a API antiga (sem o campo) são `undefined`. */
      processingState?: ProofProcessingState
      punctuality: ProofPunctuality
    }>
  >
  /**
   * Os tipos de rua que a empresa cadastrou — o motorista escolhe entre eles.
   *
   * ⚠️ **Nunca lança.** Falha de rede, recusa do servidor ou corpo inválido viram `{ status:
   * 'failed' }` — quem chama decide o aviso, e entregar/devolver não dependem disto (spec 157 RF5).
   *
   * Spec 218 RF-B2 (follow-up): a exceção por contratante/destinatário já chega resolvida em
   * `DriverTripDocument.occurrenceTypes`, embutida no snapshot — esta rota continua servindo só a
   * lista geral da empresa (os tipos de parada, sem contratante/destinatário único para resolver
   * contra). Nunca manda CPF/CNPJ como parâmetro: security.md §3 proíbe dado pessoal em URL.
   */
  listOccurrenceTypes: () => Promise<DriverOccurrenceTypesResult>
  /** Spec 266: as ocorrências da viagem atual. `404` é viagem finalizada (decisão C) — estado, não exceção. */
  listRouteOccurrences: () => Promise<RouteOccurrencesReadResult<readonly DriverRouteOccurrence[]>>
  readRouteOccurrence: (
    input: Readonly<{ id: string; kind: RouteOccurrenceKind }>,
  ) => Promise<RouteOccurrencesReadResult<DriverRouteOccurrenceDetail>>
  /** O link assinado de 5 min de foto, assinatura ou anexo: pedido na hora de abrir, nunca guardado. */
  readRouteOccurrenceFileUrl: (
    input: Readonly<{ id: string; kind: RouteOccurrenceKind; objectId: string }>,
  ) => Promise<RouteOccurrencesReadResult<string>>
  /**
   * O DAMDFE vem como **bytes**, não como URL: numa barreira o motorista abre o papel, e uma URL
   * assinada de cinco minutos que expirou no bolso não abre nada.
   */
  readManifestDamdfe: (manifestId: string) => Promise<DriverTripDocumentFile>
  /** Spec 350: a carta de correção vigente da nota; `404 NFE_CORRECTION_LETTER_NOT_FOUND` sobe como `DriverTripRequestError`. */
  readCorrectionLetter: (documentId: string) => Promise<DriverCorrectionLetterDetail>
  /** Spec 350: o PDF da carta como bytes, pelo mesmo motivo do DAMDFE. */
  readCorrectionLetterPdf: (documentId: string) => Promise<DriverTripDocumentFile>
  /** Já o XML sai por URL assinada — ele existe para ser repassado, não para ser lido na tela. */
  readManifestXml: (manifestId: string) => Promise<DriverTripManifestDownload>
  readCurrent: () => Promise<DriverTripSnapshot>
  /**
   * Pedido do usuário (01/10): o canhoto que o servidor já tem, por URL assinada de 5 min. A
   * miniatura guardada no aparelho responde primeiro; esta leitura é a saída para a foto que não
   * passou por este celular, ou passou faz mais de 24 h.
   */
  readDeliveryProofs: (documentId: string) => Promise<readonly DriverDeliveryProof[]>
  /** Spec 189 T7.5: o consentimento de posição — `null` é "nunca consentiu" ou "retirou". */
  readLocationConsent: () => Promise<LocationConsent>
  /** `stamp` é o carimbo do item da fila (spec 234 D2); só os `kind` de `CLOCK_FIELD_REPORT_KINDS` o levam. */
  /** `attempt` (spec 254) só rotula o diagnóstico; não muda o envio. */
  /** Spec 294: devolve o que a API respondeu ao toque de campo (etapas marcadas junto); `undefined` nos demais itens. */
  send: (stamped: StampedReport, options?: SendOptions) => Promise<FieldReportResponse | undefined>
  /** Spec 254: sem diagnóstico sobre si mesmo — o envio do diagnóstico nunca passa pelo coletor. */
  sendClientDiagnostics: (batch: DiagnosticsBatch) => Promise<DiagnosticsSendResult>
  /** A posição ao vivo. Sem id de viagem: o servidor resolve a viagem do motorista (ADR-0050 §5). */
  sendLocation: (
    position: Readonly<{ latitude: string; longitude: string }>,
    signal: AbortSignal,
  ) => Promise<void>
  setLocationConsent: (accepted: boolean) => Promise<LocationConsent>
}>

/** O que a rua usa do comprovante: a imagem e o que ela é. Nada de quem recebeu — isso é do painel. */
export type DriverDeliveryProof = Readonly<{
  downloadUrl: string
  id: string
  kind: 'cargo' | 'photo' | 'signature'
  thumbnailUrl?: string
}>

export type LocationConsent = Readonly<{ acceptedAt: string | null }>

type DocumentOccurrenceReport = Extract<DriverFieldReport, { kind: 'documentOccurrence' }>
type StopOccurrencePhotoReport = Extract<DriverFieldReport, { kind: 'stopOccurrencePhoto' }>
/** Spec 317: a cobrança no recebimento — fotos por vaga e o corpo da cobrança num `POST` só. */
type StopOccurrenceChargeReport = Extract<DriverFieldReport, { kind: 'stopOccurrenceCharge' }>
/** Spec 193 D7: o PATCH `.../proof/receiver` — tem caminho e método próprios, fora do POST comum. */
type ProofReceiverReport = Extract<DriverFieldReport, { kind: 'proofReceiver' }>
/** Os relatos que são um `POST` JSON só — os que levam foto ou usam outro método têm caminho próprio. */
type JsonFieldReport = Exclude<
  DriverFieldReport,
  | DocumentOccurrenceReport
  | StopOccurrenceChargeReport
  | StopOccurrencePhotoReport
  | ProofReceiverReport
>

/** Spec 206: exportada — `stop-departure.contract.ts` prova o caminho de `depart`/`cancelDeparture`. */
export function reportPath(report: JsonFieldReport): string {
  switch (report.kind) {
    case 'arrive':
      return `${CURRENT_TRIP_PATH}/stops/${report.stopId}/arrive`
    case 'depart':
      return `${CURRENT_TRIP_PATH}/stops/${report.stopId}/depart`
    case 'cancelDeparture':
      return `${CURRENT_TRIP_PATH}/stops/${report.stopId}/cancel-departure`
    case 'dispatch':
      return `${CURRENT_TRIP_PATH}/dispatch`
    case 'deliver':
      return `${CURRENT_TRIP_PATH}/documents/${report.documentId}/deliver`
    case 'return':
      return `${CURRENT_TRIP_PATH}/documents/${report.documentId}/return`
    case 'occurrence':
      return `${CURRENT_TRIP_PATH}/stops/${report.stopId}/occurrences`
  }
}

/**
 * ⚠️ `lateRegistration` só entra quando `LATE_REGISTRATION_FIELD_ENABLED` ligar: a API ainda recusa
 * a chave (schemas `.strict()`, 400). Exportada para o contrato provar que o corpo sai igual ao de
 * hoje enquanto a constante estiver desligada.
 */
export function reportBody({ report, stamp }: StampedReport<JsonFieldReport>): string {
  const clockFields = buildClockFields({ kind: report.kind, stamp })
  switch (report.kind) {
    case 'arrive':
      return JSON.stringify({
        ...confirmationFields(report),
        location: report.location,
        ...clockFields,
      })
    case 'depart':
      return JSON.stringify({
        ...confirmationFields(report),
        location: report.location,
        tappedAt: report.tappedAt,
      })
    case 'cancelDeparture':
      return JSON.stringify({ location: report.location, tappedAt: report.tappedAt })
    case 'dispatch':
      return JSON.stringify({ location: report.location, tripId: report.tripId })
    case 'deliver':
      return JSON.stringify({
        ...clockFields,
        ...confirmationFields(report),
        location: report.location,
        ...(shouldSendLateRegistration({
          isFieldEnabled: LATE_REGISTRATION_FIELD_ENABLED,
          lateRegistration: report.lateRegistration,
        })
          ? { lateRegistration: true }
          : {}),
      })
    case 'return':
      return JSON.stringify({
        ...clockFields,
        ...confirmationFields(report),
        location: report.location,
        reason: report.reason,
        ...(report.returnToWarehouse === true ? { returnToWarehouse: true } : {}),
        ...(shouldSendLateRegistration({
          isFieldEnabled: LATE_REGISTRATION_FIELD_ENABLED,
          lateRegistration: report.lateRegistration,
        })
          ? { lateRegistration: true }
          : {}),
      })
    case 'occurrence':
      return JSON.stringify({
        ...clockFields,
        description: report.description,
        documentId: report.documentId,
        location: report.location,
        ...stopOccurrenceReference(report),
      })
  }
}

/** Spec 294 RF27: só entra o que o motorista confirmou; a API recusa a chave fora das quatro rotas da ordem. */
function confirmationFields(report: {
  readonly confirmOutOfOrder?: true
}): Readonly<{ confirmOutOfOrder: true }> | Record<string, never> {
  return report.confirmOutOfOrder === true ? { confirmOutOfOrder: true } : {}
}

/**
 * Spec 218 D2: o tipo do catálogo quando o item o tem; o item gravado antes da troca sai com o
 * valor fixo — a API aceita os dois, nunca os dois juntos.
 */
function stopOccurrenceReference(
  report: StopOccurrenceReportReference,
): Readonly<{ kind: DriverOccurrenceKind } | { occurrenceTypeId: string }> {
  return report.occurrenceTypeId === undefined
    ? { kind: report.occurrenceKind }
    : { occurrenceTypeId: report.occurrenceTypeId }
}

export function createDriverTripClient(dependencies: ClientDependencies): DriverTripClient {
  return {
    async attachProof(input) {
      const variant =
        input.variant ?? resolveProofUploadVariant({ file: input.file, kind: input.kind })
      /** Spec 265: acima do teto real do original a API recusa 422; o app recusa antes, sem gastar dados. */
      if (variant === 'original' && input.file.size > PROOF_ORIGINAL_MAX_BYTES) {
        throw new DriverTripRequestError({
          code: 'TRIP_DELIVERY_PROOF_TOO_LARGE',
          isOffline: false,
          status: 422,
        })
      }
      const form = new FormData()
      form.set('file', input.file)
      form.set('kind', input.kind)
      if (variant !== undefined) form.set('variant', variant)
      if (input.thumbnail !== undefined) form.set('thumbnail', input.thumbnail)
      if (input.attachmentKey !== undefined) form.set('attachmentKey', input.attachmentKey)
      // Spec 294 RF26/RF27: trocar o canhoto só com a confirmação do motorista (o 409 já foi perguntado).
      if (input.kind === 'photo' && input.replaceCanhoto === true)
        form.set('replaceCanhoto', 'true')
      if (input.receivedBy !== undefined) form.set('receivedBy', input.receivedBy)
      if (input.receivedByDetail !== undefined) form.set('receivedByDetail', input.receivedByDetail)
      if (input.receiverDocument !== undefined) form.set('receiverDocument', input.receiverDocument)
      if (input.receiverName !== undefined) form.set('receiverName', input.receiverName)
      if (input.latitude !== undefined) form.set('latitude', String(input.latitude))
      if (input.longitude !== undefined) form.set('longitude', String(input.longitude))
      const accuracyMeters = clampProofAccuracyMeters(input.accuracyMeters)
      if (accuracyMeters !== undefined) form.set('accuracyMeters', String(accuracyMeters))
      if (input.capturedAt !== undefined) form.set('capturedAt', input.capturedAt)
      if (input.clockOffsetMs !== undefined) form.set('clockOffsetMs', String(input.clockOffsetMs))
      if (
        shouldSendLateRegistration({
          isFieldEnabled: LATE_REGISTRATION_FIELD_ENABLED,
          lateRegistration: input.lateRegistration,
        })
      ) {
        form.set('lateRegistration', 'true')
      }

      const payload = await traceStep({
        context: {
          photoBytes: input.file.size,
          reportKind: PROOF_UPLOAD_REPORT_KIND,
          ...(input.attachmentKey === undefined ? {} : { attachmentKey: input.attachmentKey }),
        },
        dependencies,
        run: () =>
          request({
            dependencies,
            form,
            method: 'POST',
            ...(input.onUploadProgress === undefined
              ? {}
              : { onUploadProgress: input.onUploadProgress }),
            path: `${CURRENT_TRIP_PATH}/documents/${input.documentId}/proof`,
            ...(variant === 'original'
              ? { timeoutMilliseconds: ORIGINAL_UPLOAD_TIMEOUT_MILLISECONDS }
              : {}),
          }),
        step: STEP_UPLOAD_PUT,
      })
      return toProofAttachResult(payload)
    },
    async sendCanhotoPickupPhoto(input) {
      const form = new FormData()
      form.set('file', input.file)
      form.set('kind', 'photo')
      if (input.capturedAt !== undefined) form.set('capturedAt', input.capturedAt)
      if (input.clockOffsetMs !== undefined) form.set('clockOffsetMs', String(input.clockOffsetMs))
      const payload = await request({
        dependencies,
        form,
        method: 'POST',
        path: `${CURRENT_TRIP_PATH}/canhoto-pickups/${input.pickupId}/proof`,
      })
      const data = ((payload as { readonly data?: unknown } | null)?.data ?? {}) as {
        readonly stopClosed?: unknown
        readonly tripCompleted?: unknown
      }
      return { stopClosed: data.stopClosed === true, tripCompleted: data.tripCompleted === true }
    },
    async listOccurrenceTypes() {
      /**
       * ⚠️ Falha vira **estado**, nunca exceção: rede fora do ar, recusa do servidor e corpo
       * inválido contam a mesma história para quem chama — "não sabemos os tipos agora" —, e é a
       * tela que decide como avisar. Lista vazia de verdade (empresa sem tipo de rua ativo) é um
       * fato diferente e chega como `{ status: 'loaded', types: [] }`.
       */
      try {
        const body = await request({
          dependencies,
          method: 'GET',
          path: `${CURRENT_TRIP_PATH}/occurrence-types`,
          timeoutMilliseconds: OCCURRENCE_TYPES_TIMEOUT_MILLISECONDS,
        })
        const data = (body as { readonly data?: unknown }).data
        if (!Array.isArray(data) || !data.every(isDriverOccurrenceType)) return { status: 'failed' }
        return { status: 'loaded', types: data }
      } catch {
        return { status: 'failed' }
      }
    },
    async listRouteOccurrences() {
      return readRouteOccurrencesOrFinished({
        parse: toDriverRouteOccurrenceList,
        send: () =>
          request({ dependencies, method: 'GET', path: `${CURRENT_TRIP_PATH}/route-occurrences` }),
      })
    },
    async readRouteOccurrence({ id, kind }) {
      return readRouteOccurrencesOrFinished({
        parse: toDriverRouteOccurrenceDetail,
        send: () =>
          request({
            dependencies,
            method: 'GET',
            path: `${CURRENT_TRIP_PATH}/route-occurrences/${kind}/${id}`,
          }),
      })
    },
    async readRouteOccurrenceFileUrl({ id, kind, objectId }) {
      return readRouteOccurrencesOrFinished({
        parse: toRouteOccurrenceFileUrl,
        send: () =>
          request({
            dependencies,
            method: 'GET',
            path: `${CURRENT_TRIP_PATH}/route-occurrences/${kind}/${id}/attachments/${objectId}/url`,
          }),
      })
    },
    async readManifestDamdfe(manifestId) {
      return requestFile({
        dependencies,
        fallbackFileName: 'damdfe.pdf',
        path: `${CURRENT_TRIP_PATH}/manifests/${manifestId}/damdfe`,
      })
    },
    async readCorrectionLetter(documentId) {
      const payload = await request({
        dependencies,
        method: 'GET',
        path: `${CURRENT_TRIP_PATH}/documents/${documentId}/correction-letter`,
      })
      return toCorrectionLetterDetail(payload)
    },
    async readCorrectionLetterPdf(documentId) {
      return requestFile({
        dependencies,
        fallbackFileName: 'carta-de-correcao.pdf',
        path: `${CURRENT_TRIP_PATH}/documents/${documentId}/correction-letter/pdf`,
      })
    },
    async readManifestXml(manifestId) {
      const payload = await request({
        dependencies,
        method: 'GET',
        path: `${CURRENT_TRIP_PATH}/manifests/${manifestId}`,
      })
      return toManifestDownload(payload)
    },
    async readCurrent() {
      const payload = await traceStep({
        context: {},
        dependencies,
        run: () => request({ dependencies, method: 'GET', path: CURRENT_TRIP_PATH }),
        step: STEP_TRIP_OPEN,
      })
      return toDriverTripSnapshot(payload)
    },
    async readDeliveryProofs(documentId) {
      const payload = await request({
        dependencies,
        method: 'GET',
        path: `${CURRENT_TRIP_PATH}/documents/${documentId}/proof`,
      })
      return toDriverDeliveryProofs(payload)
    },
    async readLocationConsent() {
      const payload = await request({ dependencies, method: 'GET', path: LOCATION_CONSENT_PATH })
      return toLocationConsent(payload)
    },
    async sendLocation(position, signal) {
      await request({
        body: JSON.stringify(position),
        dependencies,
        method: 'POST',
        path: `${CURRENT_TRIP_PATH}/location`,
        signal,
      })
    },
    async setLocationConsent(accepted) {
      const payload = await request({
        body: JSON.stringify({ accepted }),
        dependencies,
        method: 'PUT',
        path: LOCATION_CONSENT_PATH,
      })
      return toLocationConsent(payload)
    },
    async sendClientDiagnostics(batch) {
      try {
        await request({
          body: JSON.stringify(batch),
          dependencies: withoutDiagnostics(dependencies),
          method: 'POST',
          path: CLIENT_DIAGNOSTICS_PATH,
        })
        return { status: 204 }
      } catch (error) {
        if (error instanceof DriverTripRequestError && error.status !== undefined) {
          return { status: error.status }
        }
        throw error
      }
    },
    send(stamped, options) {
      return traceStep({
        context: {
          attempt: options?.attempt,
          idempotencyKey: stamped.report.idempotencyKey,
          reportKind: stamped.report.kind,
        },
        dependencies,
        run: () => sendReport({ dependencies, options, stamped }),
        step: STEP_REPORT_SEND,
      })
    },
  }
}

async function sendReport(input: {
  readonly dependencies: ClientDependencies
  readonly options: SendOptions | undefined
  readonly stamped: StampedReport
}): Promise<FieldReportResponse | undefined> {
  const { dependencies, options, stamped } = input
  const { report: queuedReport, stamp } = stamped
  const report = withLegacyLocation(queuedReport)
  if (report.kind === 'documentOccurrence') {
    return sendDocumentOccurrence({
      dependencies,
      diagnostics: {
        attempt: options?.attempt,
        idempotencyKey: report.idempotencyKey,
        reportKind: report.kind,
      },
      report,
      stamp,
    })
  }
  if (report.kind === 'stopOccurrencePhoto') {
    await sendStopOccurrencePhoto({
      dependencies,
      diagnostics: {
        attempt: options?.attempt,
        idempotencyKey: report.occurrenceKey,
        reportKind: report.kind,
      },
      report,
      stamp,
    })
    return undefined
  }
  if (report.kind === 'stopOccurrenceCharge') {
    await sendStopOccurrenceCharge({
      dependencies,
      diagnostics: {
        attempt: options?.attempt,
        idempotencyKey: report.idempotencyKey,
        reportKind: report.kind,
      },
      report,
      stamp,
    })
    return undefined
  }
  if (report.kind === 'proofReceiver') {
    await request({
      body: JSON.stringify(report.fields),
      dependencies,
      idempotencyKey: report.idempotencyKey,
      method: 'PATCH',
      path: `${CURRENT_TRIP_PATH}/documents/${report.documentId}/proof/receiver`,
    })
    return undefined
  }
  const payload = await request({
    body: reportBody({ report, stamp }),
    dependencies,
    idempotencyKey: report.idempotencyKey,
    method: 'POST',
    path: reportPath(report),
  })
  return parseFieldReportResponse(payload)
}

/**
 * Spec 179 (RF2/T303): a foto sobe **antes** do registro, no mesmo `send` — a API recusa tipo
 * `required` sem anexo. Rede caída em qualquer passo é "tente depois": o item fica na fila e o
 * reenvio pede uma URL nova (a anterior vence em minutos); o registro casa pela chave do toque.
 */
async function sendDocumentOccurrence(input: {
  readonly dependencies: ClientDependencies
  readonly diagnostics: StepContext
  readonly report: DocumentOccurrenceReport
  readonly stamp: EventClockStamp | undefined
}): Promise<FieldReportResponse | undefined> {
  const { dependencies, diagnostics, report, stamp } = input
  const observer = dependencies.occurrenceUpload
  const key = report.idempotencyKey
  const photos = listDocumentOccurrencePhotos(report)
  const blobs = [
    ...photos.map((photo) => photo.blob),
    ...(report.signature ? [report.signature.blob] : []),
  ]
  const totalBytes = blobs.reduce((sum, blob) => sum + blob.size, 0)
  /** Bytes já enviados por arquivo: a barra é a soma de todos, não a do último que reportou. */
  const loadedByIndex = new Map<number, number>()
  function reportProgress(index: number, progress: UploadProgress): void {
    loadedByIndex.set(index, Math.min(progress.loaded, blobs[index]?.size ?? progress.loaded))
    let loaded = 0
    for (const value of loadedByIndex.values()) loaded += value
    observer?.progress(key, { loaded, total: totalBytes })
  }
  observer?.start(key)
  try {
    const response = await sendDocumentOccurrenceBody({
      dependencies,
      diagnostics,
      report,
      reportProgress,
      stamp,
    })
    observer?.done(key)
    return response
  } catch (error) {
    const failure = describeAttachmentFailure(error)
    if (failure !== undefined) observer?.fail(key, failure)
    else observer?.done(key)
    throw error
  }
}

async function sendDocumentOccurrenceBody(input: {
  readonly dependencies: ClientDependencies
  readonly diagnostics: StepContext
  readonly report: DocumentOccurrenceReport
  readonly reportProgress: (index: number, progress: UploadProgress) => void
  readonly stamp: EventClockStamp | undefined
}): Promise<FieldReportResponse | undefined> {
  const { dependencies, diagnostics, report, reportProgress, stamp } = input
  const uploadsPath = `${CURRENT_TRIP_PATH}/documents/${report.documentId}/occurrence-uploads`
  const photos = listDocumentOccurrencePhotos(report)
  /** Spec 246: fotos e assinatura sobem pelo mesmo par de upload, em paralelo — a ordem das fotos é a da lista. */
  const [attachmentObjectIds, signatureObjectId] = await Promise.all([
    Promise.all(
      photos.map((photo, index) =>
        uploadOccurrencePhoto({
          dependencies,
          diagnostics,
          onProgress: (progress) => reportProgress(index, progress),
          photo: photo.blob,
          uploadsPath,
        }),
      ),
    ),
    report.signature === undefined
      ? Promise.resolve(undefined)
      : uploadOccurrencePhoto({
          dependencies,
          diagnostics,
          onProgress: (progress) => reportProgress(photos.length, progress),
          photo: report.signature.blob,
          uploadsPath,
        }),
  ])

  const payload = await request({
    body: JSON.stringify({
      ...buildAttachmentFields(attachmentObjectIds),
      /** Spec 320: a API retém a ocorrência cujo toque foi de outro dia (`202 held`, que `request` já trata como sucesso). */
      ...buildClockFields({ kind: report.kind, stamp }),
      ...(report.declaredAmount === undefined ? {} : { declaredAmount: report.declaredAmount }),
      ...(report.items === undefined ? {} : { items: report.items }),
      location: report.location,
      ...(report.newDueDate === undefined ? {} : { newDueDate: report.newDueDate }),
      note: report.note,
      occurrenceTypeId: report.occurrenceTypeId,
      productCode: report.productCode,
      ...(report.referenceNumber === undefined ? {} : { referenceNumber: report.referenceNumber }),
      ...(signatureObjectId === undefined ? {} : { signatureObjectId }),
    }),
    dependencies,
    idempotencyKey: report.idempotencyKey,
    method: 'POST',
    path: `${CURRENT_TRIP_PATH}/documents/${report.documentId}/occurrences`,
  })
  return parseFieldReportResponse(payload)
}

/** As fotos do item, na ordem: a primeira (`photo`) e as demais (`extraPhotos`, spec 246). */
function listDocumentOccurrencePhotos(
  report: DocumentOccurrenceReport,
): readonly DriverOccurrencePhoto[] {
  return [...(report.photo === null ? [] : [report.photo]), ...(report.extraPhotos ?? [])]
}

/**
 * Spec 246 (T2.7): uma foto sai como o campo único de sempre — a API antiga e o item gravado antes
 * continuam valendo —, e mais de uma como a lista. A API recusa mandar os dois juntos.
 */
function buildAttachmentFields(
  attachmentObjectIds: readonly string[],
): Record<string, string | readonly string[]> {
  if (attachmentObjectIds.length === 0) return {}
  const [first] = attachmentObjectIds
  if (attachmentObjectIds.length === 1 && first !== undefined) return { attachmentObjectId: first }
  return { attachmentObjectIds }
}

/**
 * Spec 209 (D2): a foto do "Deu problema" sobe pela rota da parada e **reenvia a ocorrência** com a
 * chave dela e o anexo — a API completa o anexo da ocorrência que já subiu sem ele, uma vez. Nada
 * aqui passa pelo comprovante de entrega da nota (`/documents/:id/proof`).
 */
async function sendStopOccurrencePhoto(input: {
  readonly dependencies: ClientDependencies
  readonly diagnostics: StepContext
  readonly report: StopOccurrencePhotoReport
  readonly stamp: EventClockStamp | undefined
}): Promise<void> {
  const { dependencies, diagnostics, report, stamp } = input
  const stopPath = `${CURRENT_TRIP_PATH}/stops/${report.stopId}`
  const attachmentObjectId = await uploadOccurrencePhoto({
    dependencies,
    diagnostics,
    onProgress: () => undefined,
    photo: report.photo.blob,
    uploadsPath: `${stopPath}/occurrence-uploads`,
  })

  await request({
    body: JSON.stringify({
      ...buildClockFields({ kind: report.kind, stamp }),
      attachmentObjectId,
      description: report.description,
      documentId: report.documentId,
      location: report.location,
      ...stopOccurrenceReference(report),
    }),
    dependencies,
    idempotencyKey: report.occurrenceKey,
    method: 'POST',
    path: `${stopPath}/occurrences`,
  })
}

/**
 * Spec 317 (RF3, RF4): a cobrança no recebimento. Cada foto sobe pela rota da parada (par `occurrence-uploads` +
 * `confirm`, sem o token no `PUT`), e só com **todas** confirmadas sai o `POST` único com `photos[{ slotKey, objectId }]`
 * e `receivingCharge`: a API cobra as vagas obrigatórias e grava ocorrência, fotos, linhas de Ressarcimentos e a marca do
 * cliente numa transação. A chave do item é a do registro — o reenvio da fila (queda no meio dos uploads) repete o `POST`
 * com a mesma chave e não duplica linha nem foto.
 */
async function sendStopOccurrenceCharge(input: {
  readonly dependencies: ClientDependencies
  readonly diagnostics: StepContext
  readonly report: StopOccurrenceChargeReport
  readonly stamp: EventClockStamp | undefined
}): Promise<void> {
  const { dependencies, diagnostics, report, stamp } = input
  const stopPath = `${CURRENT_TRIP_PATH}/stops/${report.stopId}`
  const photos: { objectId: string; slotKey: string }[] = []
  for (const entry of report.photos) {
    const objectId = await uploadOccurrencePhoto({
      dependencies,
      diagnostics,
      onProgress: () => undefined,
      photo: entry.photo.blob,
      uploadsPath: `${stopPath}/occurrence-uploads`,
    })
    photos.push({ objectId, slotKey: entry.slotKey })
  }

  await request({
    body: JSON.stringify({
      ...buildClockFields({ kind: report.kind, stamp }),
      description: report.description,
      location: report.location,
      photos,
      receivingCharge: report.receivingCharge,
      ...stopOccurrenceReference(report),
    }),
    dependencies,
    idempotencyKey: report.idempotencyKey,
    method: 'POST',
    path: `${stopPath}/occurrences`,
  })
}

/**
 * Pede a URL assinada, sobe o arquivo direto ao storage e confirma — devolve o id do objeto. O
 * caminho é da nota (179) ou da parada (209): o mecanismo é um só.
 */
async function uploadOccurrencePhoto(input: {
  readonly dependencies: ClientDependencies
  readonly diagnostics: StepContext
  readonly onProgress: (progress: UploadProgress) => void
  readonly photo: Blob
  readonly uploadsPath: string
}): Promise<string> {
  const { dependencies, uploadsPath } = input
  const context = { ...input.diagnostics, photoBytes: input.photo.size }
  const upload = await traceStep({
    context,
    dependencies,
    run: async () =>
      toOccurrenceUpload(
        await request({
          body: JSON.stringify({ mimeType: input.photo.type, sizeBytes: input.photo.size }),
          dependencies,
          method: 'POST',
          path: uploadsPath,
        }),
      ),
    step: STEP_UPLOAD_SLOT,
  })

  await traceStep({
    context,
    dependencies,
    run: () =>
      putOccurrencePhoto({
        dependencies,
        onProgress: input.onProgress,
        photo: input.photo,
        uploadUrl: upload.uploadUrl,
      }),
    step: STEP_UPLOAD_PUT,
  })

  const confirmed = await traceStep({
    context,
    dependencies,
    run: () =>
      request({
        dependencies,
        method: 'POST',
        path: `${uploadsPath}/${upload.id}/confirm`,
      }),
    step: STEP_UPLOAD_CONFIRM,
  })
  return readDataId(confirmed)
}

async function putOccurrencePhoto(input: {
  readonly dependencies: ClientDependencies
  readonly onProgress: (progress: UploadProgress) => void
  readonly photo: Blob
  readonly uploadUrl: string
}): Promise<void> {
  let response: Response
  try {
    const signal = abortSignalWithDeadline({ milliseconds: UPLOAD_TIMEOUT_MILLISECONDS })
    const { createXhr, occurrenceUpload } = input.dependencies
    // Sem `authorization`: o token da API não vai ao storage — a assinatura da URL é a credencial.
    response =
      createXhr !== undefined && occurrenceUpload !== undefined
        ? await sendFormWithUploadProgress({
            createXhr,
            form: input.photo,
            headers: { 'content-type': input.photo.type },
            method: 'PUT',
            onProgress: input.onProgress,
            signal,
            url: input.uploadUrl,
          })
        : await input.dependencies.fetch(
            new Request(input.uploadUrl, {
              body: input.photo,
              cache: 'no-store',
              headers: { 'content-type': input.photo.type },
              method: 'PUT',
              signal,
            }),
          )
  } catch (error) {
    throw offline({ isTimeout: isDeadlineError(error) })
  }
  if (!response.ok) {
    throw new DriverTripRequestError({
      code: DRIVER_TRIP_ERROR.UPLOAD_FAILED,
      isOffline: false,
      status: response.status,
    })
  }
}

/** Contexto do envio que rotula o evento — só campos da lista permitida (spec 254 RF4). */
type StepContext = Readonly<{
  attachmentKey?: string | undefined
  attempt?: number | undefined
  idempotencyKey?: string | undefined
  photoBytes?: number | undefined
  reportKind?: string | undefined
}>

type TraceStepParams<TResult> = Readonly<{
  context: StepContext
  dependencies: ClientDependencies
  run: () => Promise<TResult>
  step: DiagnosticInput['step']
}>

/**
 * Spec 254: observa o passo sem tocar no resultado — o que `run` devolve ou lança segue igual. Sem
 * coletor, é só `run()`.
 */
async function traceStep<TResult>(params: TraceStepParams<TResult>): Promise<TResult> {
  const { context, dependencies, step } = params
  const diagnostics = dependencies.diagnostics
  if (diagnostics === undefined) return params.run()
  const clock = dependencies.now ?? Date.now
  const startedAt = clock()
  try {
    const result = await params.run()
    diagnostics.record({
      ...context,
      durationMs: clock() - startedAt,
      eventKind: EVENT_KIND_STEP_TIMING,
      step,
    })
    return result
  } catch (error) {
    diagnostics.record({
      ...context,
      ...describeFailure(error),
      durationMs: clock() - startedAt,
      eventKind: EVENT_KIND_SEND_FAILED,
      step,
    })
    throw error
  }
}

function describeFailure(
  error: unknown,
): Readonly<{ failureKind: DiagnosticFailureKind; httpStatus?: number }> {
  if (error instanceof DriverTripRequestError) {
    if (error.status !== undefined) return { failureKind: 'http_status', httpStatus: error.status }
    if (error.isTimeout) return { failureKind: 'timeout' }
    if (error.isOffline) return { failureKind: 'network' }
    return { failureKind: 'http_status' }
  }
  return { failureKind: isIdentityError(error) ? 'identity' : 'network' }
}

const DEADLINE_ERROR_NAMES: ReadonlySet<string> = new Set(['TimeoutError', 'AbortError'])

function isDeadlineError(error: unknown): boolean {
  return error instanceof Error && DEADLINE_ERROR_NAMES.has(error.name)
}

function withoutDiagnostics(dependencies: ClientDependencies): ClientDependencies {
  return { ...dependencies, diagnostics: undefined }
}

function readData(payload: unknown): Record<string, unknown> {
  const data =
    typeof payload === 'object' && payload !== null
      ? (payload as { readonly data?: unknown }).data
      : undefined
  if (typeof data !== 'object' || data === null) throw invalidResponse()
  return data as Record<string, unknown>
}

function readDataId(payload: unknown): string {
  const id = readData(payload).id
  if (typeof id !== 'string') throw invalidResponse()
  return id
}

function toOccurrenceUpload(payload: unknown): Readonly<{ id: string; uploadUrl: string }> {
  const record = readData(payload)
  if (
    typeof record.id !== 'string' ||
    typeof record.uploadUrl !== 'string' ||
    !isSafeDownloadUrl(record.uploadUrl)
  ) {
    throw invalidResponse()
  }
  return { id: record.id, uploadUrl: record.uploadUrl }
}

/** Resposta que não se deixa ler é recusa, não rede: repetir não a conserta. */
function invalidResponse(): DriverTripRequestError {
  return new DriverTripRequestError({ code: DRIVER_TRIP_ERROR.RESPONSE_INVALID, isOffline: false })
}

/** Rede que não respondeu: o item fica na fila e tenta de novo. */
function offline(options?: Readonly<{ isTimeout: boolean }>): DriverTripRequestError {
  return new DriverTripRequestError({
    code: DRIVER_TRIP_ERROR.OFFLINE,
    isOffline: true,
    isTimeout: options?.isTimeout ?? false,
  })
}

/**
 * `keycloak.updateToken()` não aceita `AbortSignal`: na conexão presa ele fica pendente para
 * sempre, e quem o espera trava **antes** de qualquer requisição sair — por isso o aparelho fica
 * silencioso em vez de dar erro. O teto é nosso, por fora. Recusa de verdade (sessão expirada)
 * continua subindo como veio: é a tela que decide reautenticar.
 */
async function getAccessTokenWithinDeadline(dependencies: ClientDependencies): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      dependencies.getAccessToken(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(offline({ isTimeout: true })),
          dependencies.timeouts?.accessTokenMilliseconds ?? ACCESS_TOKEN_TIMEOUT_MILLISECONDS,
        )
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/**
 * `AbortSignal.any` só existe do Chrome 116 em diante, e o aparelho do campo roda o 115
 * (SamsungBrowser 23) — a união do sinal de quem chamou com o do teto é feita à mão.
 */
function abortSignalWithDeadline(
  input: Readonly<{ milliseconds: number; signal?: AbortSignal }>,
): AbortSignal {
  const deadline = AbortSignal.timeout(input.milliseconds)
  const caller = input.signal
  if (caller === undefined) return deadline

  const controller = new AbortController()
  for (const source of [caller, deadline]) {
    if (source.aborted) {
      controller.abort()
      return controller.signal
    }
    source.addEventListener('abort', () => controller.abort(), { once: true })
  }
  return controller.signal
}

function buildBaseDependencies(): ClientDependencies {
  return {
    apiUrl: getDriverEnvironment().apiBaseUrl,
    clockOffset: driverClockOffset,
    ...(typeof XMLHttpRequest === 'undefined' ? {} : { createXhr: () => new XMLHttpRequest() }),
    fetch: (input, init) => fetch(input, init),
    getAccessToken: () => getKeycloakAuthProvider().getAccessToken(),
    occurrenceUpload: {
      done: (key) => proofUploadProgress.clear(occurrenceProgressKey(key)),
      fail: (key, failure) => proofUploadProgress.fail(occurrenceProgressKey(key), failure),
      progress: (key, progress) => proofUploadProgress.report(occurrenceProgressKey(key), progress),
      start: (key) => proofUploadProgress.begin(occurrenceProgressKey(key)),
    },
  }
}

let sharedDiagnostics: ClientDiagnostics | undefined

/** Spec 254: um coletor por aparelho; o envio dele usa um cliente sem coletor, então não se mede. */
export function getDriverDiagnostics(): ClientDiagnostics {
  sharedDiagnostics ??= createClientDiagnostics({
    device: buildDeviceProfile({
      isStandalone: globalThis.matchMedia?.('(display-mode: standalone)').matches,
      navigator: globalThis.navigator,
    }),
    send: (batch) => createDriverTripClient(buildBaseDependencies()).sendClientDiagnostics(batch),
  })
  return sharedDiagnostics
}

export function getDriverTripClient(): DriverTripClient {
  return createDriverTripClient({
    ...buildBaseDependencies(),
    diagnostics: getDriverDiagnostics(),
  })
}

/** O nome do arquivo é o que o servidor mandou: é ele que carrega a chave de acesso. */
async function requestFile(
  input: Readonly<{
    dependencies: ClientDependencies
    fallbackFileName: string
    path: string
  }>,
): Promise<DriverTripDocumentFile> {
  const accessToken = await getAccessTokenWithinDeadline(input.dependencies)

  let response: Response
  try {
    response = await input.dependencies.fetch(
      new Request(`${input.dependencies.apiUrl}${input.path}`, {
        cache: 'no-store',
        headers: { authorization: `Bearer ${accessToken}` },
        method: 'GET',
        signal: abortSignalWithDeadline({ milliseconds: REQUEST_TIMEOUT_MILLISECONDS }),
      }),
    )
  } catch {
    throw offline()
  }

  if (!response.ok) {
    let payload: unknown = {}
    try {
      payload = JSON.parse(await response.text()) as unknown
    } catch {
      payload = {}
    }
    throw new DriverTripRequestError({ code: readErrorCode(payload), isOffline: false })
  }

  return {
    blob: await response.blob(),
    fileName: readFileName(response.headers.get('content-disposition'), input.fallbackFileName),
  }
}

function toProofAttachResult(payload: unknown): Readonly<{
  duplicate?: Readonly<{ attachedAt: string }>
  id: string
  processingState?: ProofProcessingState
  punctuality: ProofPunctuality
}> {
  const data =
    typeof payload === 'object' && payload !== null
      ? (payload as { readonly data?: unknown }).data
      : undefined
  if (typeof data !== 'object' || data === null) throw new DriverTripResponseError()

  const record = data as Record<string, unknown>
  if (
    typeof record.id !== 'string' ||
    typeof record.punctuality !== 'string' ||
    !(PROOF_PUNCTUALITY_VALUES as readonly string[]).includes(record.punctuality)
  ) {
    throw new DriverTripResponseError()
  }

  const processingState = readProofProcessingState(record.processingState)
  const duplicate = readCanhotoDuplicate(record.duplicate)
  return {
    ...(duplicate === undefined ? {} : { duplicate }),
    id: record.id,
    ...(processingState === undefined ? {} : { processingState }),
    punctuality: record.punctuality as ProofPunctuality,
  }
}

function readCanhotoDuplicate(value: unknown): Readonly<{ attachedAt: string }> | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const attachedAt = (value as { readonly attachedAt?: unknown }).attachedAt
  return typeof attachedAt === 'string' ? { attachedAt } : undefined
}

function readFileName(disposition: string | null, fallback: string): string {
  const match = disposition?.match(/filename="([^"]+)"/u)
  return match?.[1] ?? fallback
}

const PROOF_KINDS: ReadonlySet<string> = new Set(['cargo', 'photo', 'signature'])

/**
 * A lista do comprovante. Entrega sem canhoto é lista vazia — resposta legítima, nunca erro. Item
 * sem a forma esperada derruba a leitura inteira: meia lista mostraria a foto errada na nota.
 */
function toDriverDeliveryProofs(payload: unknown): readonly DriverDeliveryProof[] {
  const data =
    typeof payload === 'object' && payload !== null
      ? (payload as { readonly data?: unknown }).data
      : undefined
  if (!Array.isArray(data)) throw new DriverTripResponseError()

  return data.map((item) => {
    if (typeof item !== 'object' || item === null) throw new DriverTripResponseError()
    const record = item as Record<string, unknown>
    const { downloadUrl, id, kind, thumbnailUrl } = record
    if (typeof downloadUrl !== 'string' || typeof id !== 'string') {
      throw new DriverTripResponseError()
    }
    if (typeof kind !== 'string' || !PROOF_KINDS.has(kind)) throw new DriverTripResponseError()
    if (thumbnailUrl !== undefined && typeof thumbnailUrl !== 'string') {
      throw new DriverTripResponseError()
    }

    return {
      downloadUrl,
      id,
      kind: kind as DriverDeliveryProof['kind'],
      ...(thumbnailUrl === undefined ? {} : { thumbnailUrl }),
    }
  })
}

function toLocationConsent(payload: unknown): LocationConsent {
  const data =
    typeof payload === 'object' && payload !== null
      ? (payload as { readonly data?: unknown }).data
      : undefined
  if (typeof data !== 'object' || data === null) throw new DriverTripResponseError()

  const acceptedAt = (data as Record<string, unknown>).acceptedAt
  if (acceptedAt !== null && typeof acceptedAt !== 'string') throw new DriverTripResponseError()

  return { acceptedAt }
}

const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]'])

/**
 * Spec 189 T9.2 (L6): a URL assinada vai direto para `window.open`. `javascript:`/`data:` vindos de
 * uma resposta adulterada rodariam na origem da app — só `https:` abre, e `http:` só de loopback,
 * que é o MinIO do `make dev`.
 */
function isSafeDownloadUrl(value: string): boolean {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:') return true
    return url.protocol === 'http:' && LOOPBACK_HOSTNAMES.has(url.hostname)
  } catch {
    return false
  }
}

function toManifestDownload(payload: unknown): DriverTripManifestDownload {
  const data =
    typeof payload === 'object' && payload !== null
      ? (payload as { readonly data?: unknown }).data
      : undefined
  if (typeof data !== 'object' || data === null) throw new DriverTripResponseError()

  const record = data as Record<string, unknown>
  if (
    typeof record.accessKey !== 'string' ||
    typeof record.downloadUrl !== 'string' ||
    typeof record.expiresAt !== 'string' ||
    !isSafeDownloadUrl(record.downloadUrl)
  ) {
    throw new DriverTripResponseError()
  }

  return {
    accessKey: record.accessKey,
    downloadUrl: record.downloadUrl,
    expiresAt: record.expiresAt,
  }
}

async function request(
  input: Readonly<{
    body?: string
    dependencies: ClientDependencies
    form?: FormData
    idempotencyKey?: string
    method: 'GET' | 'PATCH' | 'POST' | 'PUT'
    /** Spec 265 RF12: só o multipart do comprovante; liga o `XMLHttpRequest` com progresso de envio. */
    onUploadProgress?: (progress: UploadProgress) => void
    path: string
    signal?: AbortSignal
    timeoutMilliseconds?: number
  }>,
): Promise<unknown> {
  const accessToken = await getAccessTokenWithinDeadline(input.dependencies)
  const headers: Record<string, string> = { authorization: `Bearer ${accessToken}` }
  if (input.body !== undefined) headers['content-type'] = 'application/json'
  if (input.idempotencyKey !== undefined) headers['idempotency-key'] = input.idempotencyKey

  const requestInit: RequestInit = { cache: 'no-store', headers, method: input.method }
  if (input.body !== undefined) requestInit.body = input.body
  // O `content-type` do multipart carrega a fronteira, e só o próprio `fetch` sabe qual ela é.
  if (input.form !== undefined) requestInit.body = input.form
  const { timeouts } = input.dependencies
  requestInit.signal = abortSignalWithDeadline({
    milliseconds:
      input.timeoutMilliseconds ??
      (input.form === undefined
        ? (timeouts?.requestMilliseconds ?? REQUEST_TIMEOUT_MILLISECONDS)
        : (timeouts?.uploadMilliseconds ?? UPLOAD_TIMEOUT_MILLISECONDS)),
    ...(input.signal === undefined ? {} : { signal: input.signal }),
  })

  const now = input.dependencies.now ?? Date.now
  const sentAtMs = now()
  let response: Response
  try {
    const { createXhr } = input.dependencies
    response =
      input.form !== undefined && input.onUploadProgress !== undefined && createXhr !== undefined
        ? await sendFormWithUploadProgress({
            createXhr,
            form: input.form,
            headers,
            method: input.method,
            onProgress: input.onUploadProgress,
            signal: requestInit.signal,
            url: `${input.dependencies.apiUrl}${input.path}`,
          })
        : await input.dependencies.fetch(
            new Request(`${input.dependencies.apiUrl}${input.path}`, requestInit),
          )
  } catch (error) {
    // Rede caída: quem chamou devolve o item para a fila em vez de dizer ao motorista que falhou.
    throw offline({ isTimeout: isDeadlineError(error) })
  }
  if (response.ok) {
    recordClockOffset({ dependencies: input.dependencies, receivedAtMs: now(), response, sentAtMs })
  }

  let rawBody: string
  try {
    rawBody = await response.text()
  } catch {
    /** O corpo que para no meio do caminho é rede, não recusa — e abortar aqui cai neste mesmo ramo. */
    throw offline()
  }
  let payload: unknown
  try {
    payload = rawBody.length === 0 ? {} : (JSON.parse(rawBody) as unknown)
  } catch {
    /** O status só vai quando a resposta já era recusa: o HTML de um 502 precisa dele para esperar. */
    throw new DriverTripRequestError({
      code: DRIVER_TRIP_ERROR.RESPONSE_INVALID,
      isOffline: false,
      ...(response.ok ? {} : { status: response.status }),
    })
  }

  /**
   * O código sobe como veio: é ele que a tela traduz. `TRIP_DOCUMENT_NOT_REACHABLE` vira "esta nota
   * saiu da sua viagem", e trocá-lo por um genérico apagaria a única explicação que o motorista tem.
   */
  if (!response.ok) {
    const details = readErrorDetails(payload) ?? readOutOfOrderDetails(payload)
    throw new DriverTripRequestError({
      code: readErrorCode(payload),
      ...(details === undefined ? {} : { details }),
      isOffline: false,
      status: response.status,
    })
  }

  return payload
}

const DRIVER_TRIP_NOT_ACTIVE_CODE = 'DRIVER_TRIP_NOT_ACTIVE'

/** Spec 266: `404 DRIVER_TRIP_NOT_ACTIVE` é viagem finalizada; os demais 404 são `notFound`; corpo fora do contrato é recusa explícita. */
async function readRouteOccurrencesOrFinished<TData>(
  input: Readonly<{ parse: (payload: unknown) => TData; send: () => Promise<unknown> }>,
): Promise<RouteOccurrencesReadResult<TData>> {
  let payload: unknown
  try {
    payload = await input.send()
  } catch (error) {
    if (error instanceof DriverTripRequestError && error.status === 404) {
      return error.code === DRIVER_TRIP_NOT_ACTIVE_CODE
        ? { status: 'tripFinished' }
        : { status: 'notFound' }
    }
    throw error
  }
  try {
    return { data: input.parse(payload), status: 'loaded' }
  } catch {
    throw new DriverTripRequestError({
      code: DRIVER_TRIP_ERROR.RESPONSE_INVALID,
      isOffline: false,
    })
  }
}

/** Spec 234 D1: o `Date` da resposta contra o ponto médio do pedido; resposta sem `Date` mantém o desvio anterior. */
function recordClockOffset(
  input: Readonly<{
    dependencies: ClientDependencies
    receivedAtMs: number
    response: Response
    sentAtMs: number
  }>,
): void {
  const { clockOffset } = input.dependencies
  if (clockOffset === undefined) return
  if (input.receivedAtMs - input.sentAtMs > MAX_CLOCK_SAMPLE_ROUND_TRIP_MS) return
  const offsetMs = computeClockOffsetMs({
    deviceNowMs: (input.sentAtMs + input.receivedAtMs) / 2,
    serverDateHeader: input.response.headers.get('date'),
  })
  if (offsetMs !== undefined) clockOffset.write(offsetMs)
}

function readErrorCode(payload: unknown): string {
  if (typeof payload !== 'object' || payload === null) return 'REQUEST_FAILED'
  const error = (payload as { readonly error?: { readonly code?: unknown } }).error
  return typeof error?.code === 'string' ? error.code : 'REQUEST_FAILED'
}

/**
 * Spec 294 RF27: o `409 TRIP_STOP_OUT_OF_ORDER` traz `outOfOrder` ao lado de `error`. Vira `details` (campo/texto)
 * para seguir pela mesma fila e pela mesma tela de recusas que o `409 TRIP_HAS_STOP_EN_ROUTE`.
 */
function readOutOfOrderDetails(payload: unknown): readonly DriverTripErrorDetail[] | undefined {
  if (typeof payload !== 'object' || payload === null) return undefined
  const violation = (payload as { readonly outOfOrder?: unknown }).outOfOrder
  if (typeof violation !== 'object' || violation === null) return undefined
  const details = Object.entries(violation as Record<string, unknown>).flatMap(([field, value]) =>
    typeof value === 'string' || typeof value === 'number'
      ? [{ field, message: String(value) }]
      : [],
  )
  return details.length > 0 ? details : undefined
}

/** Spec 206 D9: `error.details` — ausente na maioria das recusas, presente no `TRIP_HAS_STOP_EN_ROUTE`. */
function readErrorDetails(payload: unknown): readonly DriverTripErrorDetail[] | undefined {
  if (typeof payload !== 'object' || payload === null) return undefined
  const error = (payload as { readonly error?: { readonly details?: unknown } }).error
  if (!Array.isArray(error?.details)) return undefined
  const details = error.details.filter(
    (item): item is DriverTripErrorDetail =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as { field?: unknown }).field === 'string' &&
      typeof (item as { message?: unknown }).message === 'string',
  )
  return details.length > 0 ? details : undefined
}
