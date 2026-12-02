/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import type { SecretEnvelopeV1 } from '@adatechnology/secret-envelope'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'

import type { Coordinate } from '../../addresses/domain/coordinate-distance.js'
import {
  companyDeliveryProofSettings,
  deliveryProofSettingContractorOverrides,
  deliveryProofSettingOverrides,
} from '../../database/company-delivery-proof-settings.schema.js'
import { deliveredMomentSql } from '../../database/delivered-moment.support.js'
import { deliveryProofOutbox } from '../../database/delivery-proof-outbox.schema.js'
import type { EventLocationState } from '../../database/event-location.schema.js'
import { inList } from '../../database/schema-check.constant.js'
import { storedObjects } from '../../database/storage.schema.js'
import {
  tripDeliveryProofs,
  tripDocuments,
  tripStopEvents,
  TRIP_DELIVERY_PROOF_CARGO_KIND,
  trips,
  type ReceivedBy,
  type TripDeliveryProofKind,
  type TripDeliveryProofProcessingState,
} from '../../database/trip.schema.js'
import type {
  DeliveryProofPort,
  DeliveryProofProcessingRequest,
} from '../application/attach-delivery-proof.use-case.js'
import { buildCanhotoReviewReset } from '../domain/canhoto-review.policy.js'
import { resolveEventLocationState } from '../domain/event-location-state.policy.js'
import type { FieldAuthorship, FieldTripTarget } from '../application/field-trip-target.types.js'
import type { ProofPunctuality } from '../domain/delivery-proof-punctuality.policy.js'
import { TripDeliveryProofCargoLimitError } from '../domain/trip-field-office.error.js'
import { DeliveryProofEventVanishedError } from '../domain/delivery-proof-event.error.js'
import { DELIVERED_EVENT_KIND } from '../domain/delivery-event.constant.js'
import {
  DEFAULT_DELIVERY_PROOF_PUNCTUALITY_SETTINGS,
  requirePhotoForRetainedCanhoto,
  resolveProofSettingsForRecipient,
  type DeliveryProofFieldSettings,
  type DeliveryProofPunctualitySettings,
} from '../domain/delivery-proof-settings.policy.js'
import { TRIP_DISPATCHED_STATUSES } from '../domain/trip-state.policy.js'
import { DRIVER_FIELD_CHANNELS } from '../domain/trip-field-channel.constant.js'
import { CanhotoDuplicateError } from '../application/canhoto-duplicate.error.js'
import { isDocumentCanhotoRetainedByNote } from './canhoto-pickup.query.js'
import { settleCanhotoPickupOnProofSaved } from './canhoto-pickup-settle.support.js'
import { findCanhotoByHash } from './canhoto-duplicate.query.js'
import { findDocumentOccurrenceSubject } from './document-occurrence-subject.query.js'
import { fieldTripTargetCondition } from './field-trip-target.query.js'
import type { TripQueryable } from './trip-queryable.type.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

/**
 * As viagens que o motorista ainda alcança. `completed` entra: a viagem fecha e o canhoto (ou a
 * ocorrência) ainda chega — quem estava na rua nem sempre tem sinal na hora.
 *
 * Exportada porque a ocorrência do motorista usa **o mesmo recorte** (spec 079): duplicar a lista
 * deixaria uma das duas aceitar viagem que a outra recusa, sem nada falhar.
 */
/** O comprovante anexa à viagem que saiu, inclusive à que já acabou. */
/**
 * Spec 156 T15: a viagem que já saiu do barracão — inclusive concluída, porque o comprovante e a
 * ocorrência chegam depois da última entrega. (Era `ACTIVE_TRIP_STATUSES`, nome que outros dois
 * repositórios usavam com sentidos diferentes.)
 */
export const PROOF_REACHABLE_TRIP_STATUSES = TRIP_DISPATCHED_STATUSES

export class DrizzleDeliveryProofRepository implements DeliveryProofPort {
  public constructor(
    private readonly database: Database,
    private readonly bucket: string,
  ) {}

  /**
   * O comprovante prende no **evento de entrega da viagem do alvo** (o motorista logado, ou a viagem
   * que o escritório resolveu — spec 156), não na nota: é o que separa "o canhoto desta entrega" de
   * "um arquivo qualquer ligado a uma nota". A viagem já concluída entra na lista de propósito — o
   * motorista fotografa o canhoto depois de fechar a última parada.
   */
  public async findDeliveryEventId(input: {
    readonly companyId: string
    readonly documentId: string
    readonly target: FieldTripTarget
  }): Promise<string | null> {
    const [record] = await this.database
      .select({ id: tripStopEvents.id })
      .from(tripStopEvents)
      .innerJoin(
        tripDocuments,
        and(
          eq(tripDocuments.companyId, tripStopEvents.companyId),
          eq(tripDocuments.id, tripStopEvents.tripDocumentId),
        ),
      )
      .innerJoin(
        trips,
        and(eq(trips.companyId, tripDocuments.companyId), eq(trips.id, tripDocuments.tripId)),
      )
      .where(
        and(
          eq(tripStopEvents.companyId, input.companyId),
          eq(tripStopEvents.tripDocumentId, input.documentId),
          eq(tripStopEvents.kind, DELIVERED_EVENT_KIND),
          fieldTripTargetCondition(input.target),
          inArray(trips.status, [...PROOF_REACHABLE_TRIP_STATUSES]),
        ),
      )
      .orderBy(desc(tripStopEvents.createdAt))
      .limit(1)

    return record?.id ?? null
  }

  /**
   * ADR-0057 §1 / spec 218 RF-C3: a configuração resolvida da nota — geral da empresa, exceção da
   * contratante (emitente cadastrado) e exceção pelo CNPJ do destinatário, que vence. É a mesma regra
   * do snapshot do app (`DrizzleCurrentDriverTripRepository`); quem afrouxa para o escritório ou o
   * atendente faz isso por cima, nunca lendo menos camadas. Toda consulta com o tenant no `where`.
   */
  public async resolveProofFieldSettings(input: {
    readonly companyId: string
    readonly documentId: string
  }): Promise<DeliveryProofFieldSettings> {
    const subject = await findDocumentOccurrenceSubject(this.database, input)
    const recipientTaxId = subject?.recipientTaxId ?? ''
    const contractorId = subject?.contractorId ?? null

    const [[general], [recipientOverride], [contractorOverride]] = await Promise.all([
      this.database
        .select(proofFieldColumns(companyDeliveryProofSettings))
        .from(companyDeliveryProofSettings)
        .where(eq(companyDeliveryProofSettings.companyId, input.companyId))
        .limit(1),
      recipientTaxId.length === 0
        ? Promise.resolve([])
        : this.database
            .select(proofFieldColumns(deliveryProofSettingOverrides))
            .from(deliveryProofSettingOverrides)
            .where(
              and(
                eq(deliveryProofSettingOverrides.companyId, input.companyId),
                eq(deliveryProofSettingOverrides.taxId, recipientTaxId),
              ),
            )
            .limit(1),
      contractorId === null
        ? Promise.resolve([])
        : this.database
            .select(proofFieldColumns(deliveryProofSettingContractorOverrides))
            .from(deliveryProofSettingContractorOverrides)
            .where(
              and(
                eq(deliveryProofSettingContractorOverrides.companyId, input.companyId),
                eq(deliveryProofSettingContractorOverrides.contractorId, contractorId),
              ),
            )
            .limit(1),
    ])

    /** Spec 082 (revisão) / 218: a mesma regra do snapshot do motorista — um único lugar decide. */
    const resolved = resolveProofSettingsForRecipient({
      contractorId,
      lookup: {
        general: general ?? null,
        overridesByContractorId:
          contractorId === null || contractorOverride === undefined
            ? new Map<string, DeliveryProofFieldSettings>()
            : new Map([[contractorId, contractorOverride]]),
        overridesByTaxId:
          recipientOverride === undefined
            ? new Map<string, DeliveryProofFieldSettings>()
            : new Map([[recipientTaxId, recipientOverride]]),
      },
      recipientTaxId,
    })
    /** Spec 321: nota com canhoto retido aberto só se entrega com a foto do canhoto, em qualquer canal. */
    return requirePhotoForRetainedCanhoto(
      resolved,
      await isDocumentCanhotoRetainedByNote(this.database, input),
    )
  }

  /**
   * ADR-0070 §3-5, spec 159 RF7: os parâmetros de pontualidade da configuração geral. Ausência de
   * linha (ou empresa que nunca salvou o painel) cai na fábrica — mesmo molde de
   * `resolveProofFieldSettings` acima.
   */
  public async resolveProofPunctualitySettings(input: {
    readonly companyId: string
  }): Promise<DeliveryProofPunctualitySettings> {
    const [record] = await this.database
      .select({
        appDeliveryBonusPoints: companyDeliveryProofSettings.appDeliveryBonusPoints,
        latePenaltyPoints: companyDeliveryProofSettings.latePenaltyPoints,
        missingAfterHours: companyDeliveryProofSettings.missingAfterHours,
        missingPenaltyPoints: companyDeliveryProofSettings.missingPenaltyPoints,
        orderedFlowBonusPoints: companyDeliveryProofSettings.orderedFlowBonusPoints,
        proofRadiusMeters: companyDeliveryProofSettings.proofRadiusMeters,
        proofWindowMinutes: companyDeliveryProofSettings.proofWindowMinutes,
        punctualPhotoBonusPoints: companyDeliveryProofSettings.punctualPhotoBonusPoints,
        whatsappPunctualPhotoBonusPoints:
          companyDeliveryProofSettings.whatsappPunctualPhotoBonusPoints,
      })
      .from(companyDeliveryProofSettings)
      .where(eq(companyDeliveryProofSettings.companyId, input.companyId))
      .limit(1)

    return record ?? DEFAULT_DELIVERY_PROOF_PUNCTUALITY_SETTINGS
  }

  /**
   * ADR-0070 §5-6, spec 159 RF5/RF6: quando e onde a entrega aconteceu — o evento já resolvido por
   * `findDeliveryEventId`, nunca a nota (uma nota pode ter mais de uma entrega ao longo do tempo,
   * ainda que rara). A posição é a do evento, nunca o pino da parada (emenda 2026-09-25 da ADR-0070).
   * O quando é `deliveredMomentSql` (spec 234 D3), o mesmo instante que a nota lê. O canal diz se a
   * entrega veio do app do motorista (spec 234 D4c).
   */
  public async findDeliveryContext(input: {
    readonly companyId: string
    readonly eventId: string
  }): Promise<{
    readonly deliveredAt: Date
    readonly deliveryEventPosition: Coordinate | undefined
    readonly isDeliveryRecordedByDriver: boolean
    readonly isEventClockCorrected: boolean
    readonly lateRegistration: boolean
  }> {
    const [record] = await this.database
      .select({
        channel: tripStopEvents.channel,
        deliveredAt: deliveredMomentSql(tripStopEvents),
        eventLatitude: tripStopEvents.latitude,
        eventLongitude: tripStopEvents.longitude,
        isEventClockCorrected: sql<boolean>`${tripStopEvents.occurredAt} is not null`,
        lateRegistration: tripStopEvents.lateRegistration,
      })
      .from(tripStopEvents)
      .where(
        and(eq(tripStopEvents.companyId, input.companyId), eq(tripStopEvents.id, input.eventId)),
      )
      .limit(1)

    if (record === undefined) throw new DeliveryProofEventVanishedError()

    return {
      deliveredAt: record.deliveredAt,
      deliveryEventPosition: toCoordinate(record.eventLatitude, record.eventLongitude),
      isDeliveryRecordedByDriver: DRIVER_FIELD_CHANNELS.has(record.channel),
      isEventClockCorrected: record.isEventClockCorrected,
      lateRegistration: record.lateRegistration,
    }
  }

  /**
   * Spec 082 (revisão, item 5): reenvio com a mesma `attachmentKey` para o mesmo documento+tipo é
   * retry de rede, não correção — a linha existente responde e nada é regravado.
   */
  public async findProofIdByAttachmentKey(input: {
    readonly attachmentKey: string
    readonly companyId: string
    readonly eventId: string
    readonly kind: TripDeliveryProofKind
  }): Promise<{
    readonly id: string
    readonly processingState: TripDeliveryProofProcessingState | null
    readonly punctuality: ProofPunctuality
  } | null> {
    const [record] = await this.database
      .select({
        id: tripDeliveryProofs.id,
        processingState: tripDeliveryProofs.processingState,
        punctuality: tripDeliveryProofs.punctuality,
      })
      .from(tripDeliveryProofs)
      .where(
        and(
          eq(tripDeliveryProofs.companyId, input.companyId),
          eq(tripDeliveryProofs.stopEventId, input.eventId),
          eq(tripDeliveryProofs.kind, input.kind),
          eq(tripDeliveryProofs.attachmentKey, input.attachmentKey),
        ),
      )
      .limit(1)

    return record ?? null
  }

  /** Spec 159 T11: a pontualidade que a foto substituta vai herdar na fusão (`mergeProofPunctuality`). */
  public async findProofPunctuality(input: {
    readonly companyId: string
    readonly eventId: string
    readonly kind: TripDeliveryProofKind
  }): Promise<ProofPunctuality | null> {
    const [record] = await this.database
      .select({ punctuality: tripDeliveryProofs.punctuality })
      .from(tripDeliveryProofs)
      .where(
        and(
          eq(tripDeliveryProofs.companyId, input.companyId),
          eq(tripDeliveryProofs.stopEventId, input.eventId),
          eq(tripDeliveryProofs.kind, input.kind),
        ),
      )
      .limit(1)

    return record?.punctuality ?? null
  }

  public findCanhotoByHash(input: { readonly companyId: string; readonly sha256: string }) {
    return findCanhotoByHash(this.database, input)
  }

  /** Spec 184 D3 / spec 220 RF08: o teto de cinco fotos da mercadoria por entrega. */
  public async countProofsForEvent(input: {
    readonly companyId: string
    readonly eventId: string
    readonly kind: TripDeliveryProofKind
  }): Promise<number> {
    const [record] = await this.database
      .select({ total: sql<number>`count(*)::int` })
      .from(tripDeliveryProofs)
      .where(
        and(
          eq(tripDeliveryProofs.companyId, input.companyId),
          eq(tripDeliveryProofs.stopEventId, input.eventId),
          eq(tripDeliveryProofs.kind, input.kind),
        ),
      )

    return record?.total ?? 0
  }

  /** O objeto e o vínculo entram na mesma transação: byte no bucket sem dono é lixo que ninguém acha. */
  public async saveProof(input: SaveProofInput): Promise<{ readonly id: string }> {
    return this.database.transaction(async (transaction) => {
      const { cargoLimit } = input
      if (cargoLimit !== undefined) await assertCargoRoom(transaction, { ...input, cargoLimit })
      if (input.canhotoSha256 !== undefined) {
        await assertCanhotoNotStored(transaction, {
          companyId: input.companyId,
          eventId: input.eventId,
          sha256: input.canhotoSha256,
        })
      }
      await transaction.insert(storedObjects).values({
        bucket: this.bucket,
        companyId: input.companyId,
        id: input.objectId,
        mimeType: input.mimeType,
        objectKey: input.objectKey,
        provider: 's3',
        purpose: 'delivery_proof',
        sha256: input.sha256,
        sizeBytes: BigInt(input.sizeBytes),
        status: 'final',
      })
      if (input.thumbnail !== undefined) {
        await transaction.insert(storedObjects).values({
          bucket: this.bucket,
          companyId: input.companyId,
          id: input.thumbnail.objectId,
          mimeType: input.thumbnail.mimeType,
          objectKey: input.thumbnail.objectKey,
          provider: 's3',
          purpose: 'trip_delivery_proof_thumbnail',
          sha256: input.thumbnail.sha256,
          sizeBytes: BigInt(input.thumbnail.sizeBytes),
          status: 'final',
        })
      }

      const [proof] = await transaction
        .insert(tripDeliveryProofs)
        .values(buildProofInsertValues(input))
        /**
         * Segundo envio do mesmo tipo é correção: a foto tremida vira a boa, sem duplicar linha.
         * O `id` novo entra junto — o AAD do envelope está amarrado a ele, e manter o id antigo
         * deixaria um envelope que nunca abre.
         *
         * Spec 082 (revisão, item 4): recaptura **sem** documento não anula o envelope já selado —
         * o set omite as colunas do documento nesse caso (efeito de COALESCE), com teste próprio
         * sobre `buildProofUpsertSet`.
         */
        .onConflictDoUpdate({
          set: buildProofUpsertSet(input),
          target: [
            tripDeliveryProofs.companyId,
            tripDeliveryProofs.stopEventId,
            tripDeliveryProofs.kind,
          ],
          /**
           * Repete o predicado do índice parcial (spec 184): sem ele o Postgres não acha o árbitro. Literal,
           * não parâmetro — com `$1` a inferência do índice falha do mesmo jeito.
           */
          targetWhere: sql`${tripDeliveryProofs.kind} <> ${sql.raw(inList([TRIP_DELIVERY_PROOF_CARGO_KIND]))}`,
        })
        .returning({ id: tripDeliveryProofs.id })

      if (proof === undefined) throw new Error('TRIP_DELIVERY_PROOF_NOT_SAVED')

      /** Spec 321: a foto do canhoto da entrega fecha a coleta aberta da nota (a da viagem da coleta espera a conferência). */
      if (input.settlesRetainedCanhoto === true) {
        await settleCanhotoPickupOnProofSaved(transaction, {
          at: new Date(),
          companyId: input.companyId,
          eventId: input.eventId,
        })
      }

      /**
       * Spec 265 RF4: o pedido ao worker na **mesma transação** do objeto e da linha (ADR-0053) — sem
       * ele o `201` prometeria um tratamento que nunca acontece, e sem a linha o worker leria um
       * comprovante que não existe. O `proof.id` é o que ficou na linha: o upsert de uma recaptura pode
       * ter mantido o id antigo, e o evento aponta para o que a tela vai ler.
       */
      if (input.processing !== undefined) {
        await transaction.insert(deliveryProofOutbox).values(
          buildProcessingOutboxValues({
            input,
            processing: input.processing,
            proofId: proof.id,
          }),
        )
      }

      return proof
    })
  }
}

/**
 * Contar e inserir em READ COMMITTED deixa dois envios simultâneos lerem a mesma contagem; a trava
 * na linha do evento (mesma do canal do escritório) faz o segundo esperar e contar a foto do primeiro.
 */
async function assertCargoRoom(
  transaction: TripQueryable,
  input: Pick<SaveProofInput, 'companyId' | 'eventId' | 'kind'> & { readonly cargoLimit: number },
): Promise<void> {
  await transaction
    .select({ id: tripStopEvents.id })
    .from(tripStopEvents)
    .where(and(eq(tripStopEvents.companyId, input.companyId), eq(tripStopEvents.id, input.eventId)))
    .for('no key update')
  const [record] = await transaction
    .select({ total: sql<number>`count(*)::int` })
    .from(tripDeliveryProofs)
    .where(
      and(
        eq(tripDeliveryProofs.companyId, input.companyId),
        eq(tripDeliveryProofs.stopEventId, input.eventId),
        eq(tripDeliveryProofs.kind, input.kind),
      ),
    )
  if ((record?.total ?? 0) >= input.cargoLimit) throw new TripDeliveryProofCargoLimitError()
}

/**
 * Spec 294 C5: dois pedidos com a mesma imagem passavam juntos pela conferência do hash (fora da transação) e gravavam
 * dois canhotos. A trava transacional por empresa + hash serializa os dois, e a releitura sob a trava acha o primeiro.
 */
async function assertCanhotoNotStored(
  transaction: TripQueryable,
  input: { readonly companyId: string; readonly eventId: string; readonly sha256: string },
): Promise<void> {
  await transaction.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`canhoto:${input.companyId}:${input.sha256}`}))`,
  )
  const found = await findCanhotoByHash(transaction, {
    companyId: input.companyId,
    excludeStopEventId: input.eventId,
    sha256: input.sha256,
  })
  if (found !== null) throw new CanhotoDuplicateError(found)
}

type SaveProofInput = {
  readonly canhotoSha256?: string
  /** Spec 321: a foto da entrega fecha a coleta de canhoto aberta da nota, na mesma transação. */
  readonly settlesRetainedCanhoto?: boolean
  /** Foto da mercadoria: o teto conferido dentro da transação, depois da trava do evento. */
  readonly cargoLimit?: number
  /** ADR-0070 §4: precisão declarada pelo aparelho, já em texto decimal (coluna `numeric`). */
  readonly accuracyMeters: string | null
  readonly actorUserId: string
  /** Spec 082 (revisão, item 5): chave de idempotência do anexo. Vazio quando o app não a manda. */
  readonly attachmentKey: string
  readonly authorship: FieldAuthorship
  /** ADR-0070 §3: o que o aparelho diz ter tirado a foto. `null` quando ele não manda. */
  readonly capturedAt: Date | null
  /**
   * Spec 234 D4 (risco 5 da T1.5): o desvio com que a foto foi julgada. Ausente no escritório, que
   * não classifica; a recaptura grava o dela (ou `null`), nunca herda o da foto que saiu.
   */
  readonly clockOffsetMs?: number | null
  readonly companyId: string
  readonly eventId: string
  readonly id: string
  readonly kind: TripDeliveryProofKind
  /** Spec 205 D1: o envio veio pelo "Registrar entrega depois". */
  readonly lateRegistration: boolean
  readonly latitude: string | null
  readonly longitude: string | null
  readonly mimeType: string
  readonly objectId: string
  readonly objectKey: string
  /** ADR-0070 §2: o veredito já classificado — `not_required` para assinatura e para foto opcional. */
  readonly punctuality: ProofPunctuality
  readonly receiverDocumentEnvelope: SecretEnvelopeV1 | null
  readonly receiverDocumentMasked: string
  readonly receiverName: string
  /** Spec 193 D3/D12: a recaptura do mesmo tipo substitui a linha — relação e detalhe inclusive. */
  readonly receivedBy: ReceivedBy | null
  readonly receivedByDetail: string | null
  readonly sha256: string
  readonly sizeBytes: number
  /** Spec 265 RF4/RF6: o `original` nasce `received` e pede o tratamento ao worker; ausente é o `reduced`. */
  readonly processing?: DeliveryProofProcessingRequest
  /** Spec 220 RF17: ausente é o comprovante sem miniatura (RF19); `retention_until` nulo, como o original. */
  readonly thumbnail?: {
    readonly mimeType: string
    readonly objectId: string
    readonly objectKey: string
    readonly sha256: string
    readonly sizeBytes: number
  }
}

/**
 * Spec 265 RF6: as três colunas do tratamento, nos dois caminhos (insert e upsert). A recaptura **zera**
 * o estado: o que estava em andamento era do objeto que saiu, e deixar `received` sobre um `reduced`
 * novo — ou o inverso — mentiria sobre o arquivo que a tela vai abrir.
 */
function buildProofProcessingColumns(input: Pick<SaveProofInput, 'processing'>) {
  return {
    originalObjectId: input.processing?.originalObjectId ?? null,
    processingError: null,
    processingState: input.processing === undefined ? null : ('received' as const),
  }
}

/**
 * Spec 265 RF4/RF7: o evento do worker leva **referência** — empresa, comprovante, chave do anexo, variante
 * e a chave do objeto —, nunca bytes: foto de canhoto não fica em fila. Exportada para o contrato.
 */
export function buildProcessingOutboxValues(params: {
  readonly input: Pick<SaveProofInput, 'attachmentKey' | 'companyId' | 'objectKey'>
  readonly proofId: string
  readonly processing: DeliveryProofProcessingRequest
}) {
  const { input, processing, proofId } = params

  return {
    companyId: input.companyId,
    correlationId: processing.correlationId,
    eventType: 'delivery-proof.processing.requested' as const,
    payload: {
      attachmentKey: input.attachmentKey,
      companyId: input.companyId,
      objectKey: input.objectKey,
      proofId,
      variant: processing.variant,
    },
    proofId,
  }
}

/** ADR-0081 §3, aplicado ao comprovante: um lugar só, para os dois canais que inserem a linha. */
function resolveProofLocationState(input: SaveProofInput): EventLocationState | null {
  return resolveEventLocationState({
    channel: input.authorship.channel,
    hasCoordinate: input.latitude !== null,
  })
}

function toCoordinate(latitude: string | null, longitude: string | null): Coordinate | undefined {
  if (latitude === null || longitude === null) return undefined

  return { latitude, longitude }
}

/**
 * A linha que os dois canais inserem. O escritório nunca registra depois (spec 205 D1) e passa
 * `lateRegistration: false` — é a única diferença entre eles, e um construtor só a mantém assim.
 * Duas cópias já bastariam para o canhoto do escritório nascer sem veredito (spec 220 RF24).
 */
export function buildProofInsertValues(input: SaveProofInput) {
  return {
    accuracyMeters: input.accuracyMeters,
    actorUserId: input.actorUserId,
    attachmentKey: input.attachmentKey,
    capturedAt: input.capturedAt,
    channel: input.authorship.channel,
    clockOffsetMs: input.clockOffsetMs ?? null,
    companyId: input.companyId,
    id: input.id,
    kind: input.kind,
    lateRegistration: input.lateRegistration,
    latitude: input.latitude,
    locationState: resolveProofLocationState(input),
    longitude: input.longitude,
    objectId: input.objectId,
    onBehalfOfDriverId: input.authorship.onBehalfOfDriverId,
    ...buildProofProcessingColumns(input),
    punctuality: input.punctuality,
    receiverDocumentEnvelope: input.receiverDocumentEnvelope,
    receiverDocumentMasked: input.receiverDocumentMasked,
    receivedBy: input.receivedBy,
    receivedByDetail: input.receivedByDetail,
    receiverName: input.receiverName,
    stopEventId: input.eventId,
    thumbnailObjectId: input.thumbnail?.objectId ?? null,
    ...buildCanhotoReviewReset(input.kind),
  }
}

/**
 * Spec 082 (revisão, item 4): recaptura que chega sem `receiverDocument` preserva o envelope e a
 * máscara já gravados — as duas colunas só entram no set quando o novo envelope existe, para o
 * `onConflictDoUpdate` não anular um documento já selado. Exportada para o contrato de teste.
 */
export function buildProofUpsertSet(input: SaveProofInput) {
  const base = {
    /** Spec 220 RF24: o canhoto que chega é novo — o veredito guardado era da foto que saiu. */
    ...buildCanhotoReviewReset(input.kind),
    accuracyMeters: input.accuracyMeters,
    actorUserId: input.actorUserId,
    attachmentKey: input.attachmentKey,
    capturedAt: input.capturedAt,
    channel: input.authorship.channel,
    clockOffsetMs: input.clockOffsetMs ?? null,
    /** Spec 205 D5: a substituta não lava o registro tardio da foto anterior. */
    lateRegistration: sql`${tripDeliveryProofs.lateRegistration} or excluded.late_registration`,
    latitude: input.latitude,
    /** A recaptura traz o ponto dela: estado velho com coordenada nova reprovaria no CHECK. */
    locationState: resolveProofLocationState(input),
    longitude: input.longitude,
    objectId: input.objectId,
    onBehalfOfDriverId: input.authorship.onBehalfOfDriverId,
    ...buildProofProcessingColumns(input),
    punctuality: input.punctuality,
    receivedBy: input.receivedBy,
    receivedByDetail: input.receivedByDetail,
    receiverName: input.receiverName,
    /** A miniatura velha é do original que saiu: recaptura sem miniatura a zera, nunca a mantém. */
    thumbnailObjectId: input.thumbnail?.objectId ?? null,
  }
  /** O AAD do envelope preservado está amarrado ao `id` antigo — o id fica junto com ele. */
  if (input.receiverDocumentEnvelope === null) return base

  return {
    ...base,
    id: input.id,
    receiverDocumentEnvelope: input.receiverDocumentEnvelope,
    receiverDocumentMasked: input.receiverDocumentMasked,
  }
}

type ProofFieldTable =
  | typeof companyDeliveryProofSettings
  | typeof deliveryProofSettingContractorOverrides
  | typeof deliveryProofSettingOverrides

/** As sete colunas que formam a configuração de campo, iguais nas três tabelas. */
function proofFieldColumns(table: ProofFieldTable) {
  return {
    cargo: table.cargo,
    cargoMinimumCount: table.cargoMinimumCount,
    photo: table.photo,
    receivedBy: table.receivedBy,
    receiverDocument: table.receiverDocument,
    receiverName: table.receiverName,
    signature: table.signature,
  }
}
