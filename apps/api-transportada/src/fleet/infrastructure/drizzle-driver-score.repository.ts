/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * ADR-0070 §5-6, spec 159 RF8-RF10 (T7): busca e agrupa as entregas que pesam na nota do
 * motorista. A regra (quais penalizam, quantos pontos, `null` sem histórico) mora em
 * `computeDriverScore`; aqui só se lê o banco — uma consulta de entregas para a lista inteira de
 * motoristas (sem N+1) e as duas leituras de configuração da empresa, em paralelo.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, desc, eq, exists, gte, inArray, isNull, ne, not, or, sql } from 'drizzle-orm'
import { alias, QueryBuilder } from 'drizzle-orm/pg-core'

import { deliveredMomentSql } from '../../database/delivered-moment.support.js'
import { timestamptzParameter } from '../../database/sql-timestamptz-parameter.support.js'
import {
  companyDeliveryProofSettings,
  deliveryProofSettingContractorOverrides,
  deliveryProofSettingOverrides,
} from '../../database/company-delivery-proof-settings.schema.js'
import { contractors } from '../../database/delivery-client.schema.js'
import { fleetDrivers } from '../../database/fleet.schema.js'
import { userCompanyMemberships } from '../../database/identity.schema.js'
import { nfeDocuments, nfeParticipants } from '../../database/nfe.schema.js'
import {
  TRIP_FIELD_CHANNELS,
  tripDeliveryProofs,
  tripDocuments,
  tripStopEvents,
} from '../../database/trip.schema.js'
import {
  DEFAULT_DELIVERY_PROOF_PUNCTUALITY_SETTINGS,
  requirePhotoForRetainedCanhoto,
  resolveProofSettingsForRecipient,
  type ProofSettingsLookup,
} from '../../trips/domain/delivery-proof-settings.policy.js'
import { readProofPunctuality } from '../../trips/domain/delivery-proof-punctuality.policy.js'
import { loadCanhotoRetainedNfeDocumentIds } from '../../trips/infrastructure/canhoto-pickup.query.js'
import type { DriverScorePort } from '../application/driver-score.port.js'
import { MILLISECONDS_PER_DAY } from '../../shared/time.constant.js'
import {
  ARRIVED_EVENT_KIND,
  DELIVERED_EVENT_KIND,
  EMITTER_PARTICIPANT_ROLE,
  PHOTO_PROOF_KIND,
  RECIPIENT_PARTICIPANT_ROLE,
} from '../../trips/domain/delivery-event.constant.js'
import {
  computeDriverScore,
  DRIVER_SCORE_WINDOW_DAYS,
  type DriverScoreChannel,
  type DriverScoreDelivery,
  type DriverScoreResult,
  type DriverScoreSettings,
} from '../domain/driver-score.policy.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

/** Spec 218 RF-C3: o contratante da nota é o emitente cadastrado — o mesmo join da tela do motorista. */
const emitterParticipants = alias(nfeParticipants, 'score_emitter')

const RETURNED_DOCUMENT_STATUS = 'returned'

type ReadScoresInput = Parameters<DriverScorePort['readScores']>[0]

type DeliveryRow = {
  readonly channel: DriverScoreChannel
  readonly contractorId: string | null
  /** Spec 234 D3: `deliveredMomentSql` — a hora corrigida, senão o GPS, senão o recebimento. */
  readonly deliveredAt: Date
  readonly documentNumber: string | null
  readonly driverId: string
  readonly hasDeliveryEventPosition: boolean
  readonly hasPhotoPosition: boolean
  readonly isFlowInOrder: boolean
  readonly nfeDocumentId: string | null
  readonly punctuality: NonNullable<DriverScoreDelivery['photoPunctuality']> | null
  readonly recipientTaxId: string | null
  readonly recordedAt: Date
  readonly tripDocumentId: string
}

type ScoreSettings = {
  /** Spec 159 T11 (D1): o corte de ativação da nota — `undefined` sem linha de configuração. */
  readonly effectiveSince: Date | undefined
  readonly lookup: ProofSettingsLookup
  readonly score: DriverScoreSettings
}

export class DrizzleDriverScoreRepository implements DriverScorePort {
  public constructor(private readonly database: Database) {}

  public async readScores(input: ReadScoresInput): Promise<ReadonlyMap<string, number | null>> {
    const results = await this.computeResults(input)

    return new Map([...results].map(([driverId, result]) => [driverId, result.score]))
  }

  public async readPenalties(input: {
    readonly companyId: string
    readonly driverId: string
    readonly now: Date
  }): Promise<DriverScoreResult> {
    const results = await this.computeResults({
      companyId: input.companyId,
      driverIds: [input.driverId],
      now: input.now,
    })

    return results.get(input.driverId) ?? { gains: [], penalties: [], score: null }
  }

  private async computeResults(input: ReadScoresInput): Promise<Map<string, DriverScoreResult>> {
    if (input.driverIds.length === 0) return new Map()

    const [rows, settings] = await Promise.all([
      this.listDeliveries(input),
      this.readSettings(input.companyId),
    ])
    // 21/11/2026: nota com canhoto retido aberto exige a foto (o `photoMode` da nota sai `required`).
    const retainedNfeDocumentIds = await loadCanhotoRetainedNfeDocumentIds(this.database, {
      companyId: input.companyId,
      nfeDocumentIds: rows.flatMap((row) =>
        row.nfeDocumentId === null ? [] : [row.nfeDocumentId],
      ),
    })
    const deliveriesByDriver = groupDeliveriesByDriver({
      lookup: settings.lookup,
      retainedNfeDocumentIds,
      rows,
    })

    return new Map(
      input.driverIds.map((driverId) => [
        driverId,
        computeDriverScore({
          deliveries: deliveriesByDriver.get(driverId) ?? [],
          ...(settings.effectiveSince === undefined
            ? {}
            : { effectiveSince: settings.effectiveSince }),
          now: input.now,
          settings: settings.score,
        }),
      ]),
    )
  }

  /**
   * O motorista do evento é `on_behalf_of_driver_id` (escritório), `reported_by_driver_id` (app e
   * WhatsApp, gravado no evento — spec 159 T11) ou, no evento anterior a essa coluna, o cadastro de
   * frota ligado ao vínculo de `actor_user_id`. Toda tabela do join carrega o `company_id` do
   * contexto.
   */
  private async listDeliveries(input: ReadScoresInput): Promise<readonly DeliveryRow[]> {
    const lastDelivery = buildLastDeliverySubquery({ database: this.database, ...input })
    const on = buildTenantJoinConditions({ companyId: input.companyId, lastDelivery })
    const driverId = sql<string>`coalesce(${lastDelivery.onBehalfOfDriverId}, ${lastDelivery.reportedByDriverId}, ${fleetDrivers.id})`
    const isFlowInOrder = buildFlowInOrderSql({
      companyId: input.companyId,
      lastDelivery,
    })

    return this.database
      .select({
        channel: sql<DriverScoreChannel>`${lastDelivery.channel}`,
        contractorId: contractors.id,
        deliveredAt: lastDelivery.deliveredAt,
        documentNumber: nfeDocuments.number,
        driverId,
        hasDeliveryEventPosition: lastDelivery.hasPosition,
        hasPhotoPosition: sql<boolean>`(${tripDeliveryProofs.latitude} is not null and ${tripDeliveryProofs.longitude} is not null)`,
        isFlowInOrder,
        nfeDocumentId: tripDocuments.nfeDocumentId,
        punctuality: tripDeliveryProofs.punctuality,
        recipientTaxId: nfeParticipants.taxId,
        recordedAt: lastDelivery.recordedAt,
        tripDocumentId: tripDocuments.id,
      })
      .from(lastDelivery)
      .innerJoin(tripDocuments, on.tripDocument)
      .leftJoin(userCompanyMemberships, on.membership)
      .leftJoin(fleetDrivers, on.driver)
      .leftJoin(nfeDocuments, on.nfeDocument)
      .leftJoin(nfeParticipants, on.recipient)
      .leftJoin(emitterParticipants, on.emitter)
      .leftJoin(contractors, on.contractor)
      .leftJoin(tripDeliveryProofs, on.photo)
      .where(
        and(
          /**
           * Spec 159 T11 (decisão D2): o escritório já é obrigado a mandar a foto na baixa e não
           * entra. Spec 352: o WhatsApp entra só para o ganho (`computeDriverScore` não o penaliza).
           */
          inArray(lastDelivery.channel, [
            TRIP_FIELD_CHANNELS.driverApp,
            TRIP_FIELD_CHANNELS.whatsapp,
          ]),
          ne(tripDocuments.separationStatus, RETURNED_DOCUMENT_STATUS),
          inArray(driverId, [...input.driverIds]),
        ),
      )
  }

  /**
   * A exceção por CNPJ (e a da contratante, spec 218 RF-C3) decide o modo `photo` **atual** de cada nota (RF8, casos extremos); os
   * parâmetros de pontos e prazo são só da configuração geral. Sem linha, a fábrica.
   */
  private async readSettings(companyId: string): Promise<ScoreSettings> {
    const [generalRows, overrideRows, contractorOverrideRows] = await Promise.all([
      this.database
        .select()
        .from(companyDeliveryProofSettings)
        .where(eq(companyDeliveryProofSettings.companyId, companyId))
        .limit(1),
      this.database
        .select()
        .from(deliveryProofSettingOverrides)
        .where(eq(deliveryProofSettingOverrides.companyId, companyId)),
      this.database
        .select()
        .from(deliveryProofSettingContractorOverrides)
        .where(eq(deliveryProofSettingContractorOverrides.companyId, companyId)),
    ])
    const general = generalRows[0]

    return {
      effectiveSince: general?.scoreEffectiveSince,
      lookup: {
        general: general ?? null,
        overridesByContractorId: new Map(
          contractorOverrideRows.map((row) => [row.contractorId, row]),
        ),
        overridesByTaxId: new Map(overrideRows.map((row) => [row.taxId, row])),
      },
      score: general ?? DEFAULT_DELIVERY_PROOF_PUNCTUALITY_SETTINGS,
    }
  }
}

/**
 * RF8: o **último** evento `delivered` de cada nota nos 90 dias (a correção de uma entrega gera
 * outro evento, e só o mais recente conta). O recorte de canal e de motorista fica **fora** do
 * `distinct on`: se a última entrega foi do escritório, a nota sai da nota do motorista, mesmo que
 * um evento anterior tenha sido dele.
 *
 * Spec 159 T11 (item 7): o `distinct on` só roda sobre as notas que têm **alguma** entrega dos
 * motoristas pedidos na janela (`buildRequestedDriverDocuments`) — a ficha de um motorista não
 * varre mais a empresa inteira, e o "último evento" continua sendo o da nota, de qualquer autor.
 */
function buildLastDeliverySubquery(input: ReadScoresInput & { readonly database: Database }) {
  const windowStart = new Date(
    input.now.getTime() - DRIVER_SCORE_WINDOW_DAYS * MILLISECONDS_PER_DAY,
  )

  return input.database
    .selectDistinctOn([tripStopEvents.tripDocumentId], {
      actorUserId: tripStopEvents.actorUserId,
      channel: tripStopEvents.channel,
      isLateRegistration: tripStopEvents.lateRegistration,
      stopId: tripStopEvents.stopId,
      deliveredAt: deliveredMomentSql(tripStopEvents).as('delivered_at'),
      eventId: tripStopEvents.id,
      hasPosition:
        sql<boolean>`(${tripStopEvents.latitude} is not null and ${tripStopEvents.longitude} is not null)`.as(
          'has_position',
        ),
      onBehalfOfDriverId: tripStopEvents.onBehalfOfDriverId,
      recordedAt: tripStopEvents.recordedAt,
      reportedByDriverId: tripStopEvents.reportedByDriverId,
      tripDocumentId: tripStopEvents.tripDocumentId,
    })
    .from(tripStopEvents)
    .where(
      and(
        eq(tripStopEvents.companyId, input.companyId),
        eq(tripStopEvents.kind, DELIVERED_EVENT_KIND),
        gte(deliveredMomentSql(tripStopEvents), timestamptzParameter(windowStart)),
        inArray(
          tripStopEvents.tripDocumentId,
          buildRequestedDriverDocuments({ ...input, windowStart }),
        ),
      ),
    )
    .orderBy(tripStopEvents.tripDocumentId, desc(tripStopEvents.createdAt), desc(tripStopEvents.id))
    .as('last_delivery')
}

/**
 * As notas com entrega de um dos motoristas pedidos na janela — pela mesma atribuição da leitura
 * (`on_behalf_of_driver_id`, `reported_by_driver_id` ou, no evento antigo sem nenhum dos dois, a
 * conta ligada ao cadastro). Tenant em todas as tabelas.
 */
function buildRequestedDriverDocuments(
  input: ReadScoresInput & { readonly database: Database; readonly windowStart: Date },
) {
  const driverEvent = alias(tripStopEvents, 'driver_delivery')
  const driverIds = [...input.driverIds]
  const driverAccounts = input.database
    .select({ userId: userCompanyMemberships.userId })
    .from(fleetDrivers)
    .innerJoin(
      userCompanyMemberships,
      and(
        eq(userCompanyMemberships.companyId, input.companyId),
        eq(userCompanyMemberships.id, fleetDrivers.membershipId),
      ),
    )
    .where(and(eq(fleetDrivers.companyId, input.companyId), inArray(fleetDrivers.id, driverIds)))

  return input.database
    .select({ tripDocumentId: driverEvent.tripDocumentId })
    .from(driverEvent)
    .where(
      and(
        eq(driverEvent.companyId, input.companyId),
        eq(driverEvent.kind, DELIVERED_EVENT_KIND),
        gte(deliveredMomentSql(driverEvent), timestamptzParameter(input.windowStart)),
        or(
          inArray(driverEvent.onBehalfOfDriverId, driverIds),
          inArray(driverEvent.reportedByDriverId, driverIds),
          and(
            isNull(driverEvent.onBehalfOfDriverId),
            isNull(driverEvent.reportedByDriverId),
            inArray(driverEvent.actorUserId, driverAccounts),
          ),
        ),
      ),
    )
}

type LastDeliverySubquery = ReturnType<typeof buildLastDeliverySubquery>

/**
 * Spec 352 D3: "fluxo na ordem" = a parada da entrega tem uma chegada **real** e nenhuma etapa
 * marcada junto (`recorded_together`, ADR-0113 §1), e a entrega não foi "Registrar depois". A fila
 * offline e a confirmação de fora de ordem pedem etapa marcada junto, então ficam de fora sem coluna nova.
 */
function buildFlowInOrderSql(input: {
  readonly companyId: string
  readonly lastDelivery: LastDeliverySubquery
}) {
  /** `QueryBuilder` não executa nada e não passa pelo `database`: a leitura da nota segue com custo fixo de consultas. */
  const queryBuilder = new QueryBuilder()
  const stopEvent = alias(tripStopEvents, 'flow_event')
  const eventsOfStop = (isRecordedTogether: boolean) =>
    queryBuilder
      .select({ id: stopEvent.id })
      .from(stopEvent)
      .where(
        and(
          eq(stopEvent.companyId, input.companyId),
          eq(stopEvent.stopId, input.lastDelivery.stopId),
          eq(stopEvent.recordedTogether, isRecordedTogether),
          ...(isRecordedTogether ? [] : [eq(stopEvent.kind, ARRIVED_EVENT_KIND)]),
        ),
      )

  return sql<boolean>`(${not(input.lastDelivery.isLateRegistration)} and ${exists(eventsOfStop(false))} and ${not(exists(eventsOfStop(true)))})`
}

/** Tenant em **todas** as tabelas do join, pelo `companyId` do contexto — nunca herdado do evento. */
function buildTenantJoinConditions(input: {
  readonly companyId: string
  readonly lastDelivery: LastDeliverySubquery
}) {
  const { companyId, lastDelivery } = input

  return {
    contractor: and(
      eq(contractors.companyId, companyId),
      eq(contractors.taxId, emitterParticipants.taxId),
    ),
    driver: and(
      eq(fleetDrivers.companyId, companyId),
      eq(fleetDrivers.membershipId, userCompanyMemberships.id),
    ),
    membership: and(
      eq(userCompanyMemberships.companyId, companyId),
      eq(userCompanyMemberships.userId, lastDelivery.actorUserId),
    ),
    nfeDocument: and(
      eq(nfeDocuments.companyId, companyId),
      eq(nfeDocuments.id, tripDocuments.nfeDocumentId),
    ),
    photo: and(
      eq(tripDeliveryProofs.companyId, companyId),
      eq(tripDeliveryProofs.stopEventId, lastDelivery.eventId),
      eq(tripDeliveryProofs.kind, PHOTO_PROOF_KIND),
    ),
    emitter: and(
      eq(emitterParticipants.companyId, companyId),
      eq(emitterParticipants.documentId, tripDocuments.nfeDocumentId),
      eq(emitterParticipants.role, EMITTER_PARTICIPANT_ROLE),
    ),
    recipient: and(
      eq(nfeParticipants.companyId, companyId),
      eq(nfeParticipants.documentId, tripDocuments.nfeDocumentId),
      eq(nfeParticipants.role, RECIPIENT_PARTICIPANT_ROLE),
    ),
    tripDocument: and(
      eq(tripDocuments.companyId, companyId),
      eq(tripDocuments.id, lastDelivery.tripDocumentId),
    ),
  }
}

function groupDeliveriesByDriver(input: {
  readonly lookup: ProofSettingsLookup
  readonly retainedNfeDocumentIds: ReadonlySet<string>
  readonly rows: readonly DeliveryRow[]
}): Map<string, DriverScoreDelivery[]> {
  const deliveriesByDriver = new Map<string, DriverScoreDelivery[]>()

  for (const row of input.rows) {
    const settings = requirePhotoForRetainedCanhoto(
      resolveProofSettingsForRecipient({
        contractorId: row.contractorId,
        lookup: input.lookup,
        recipientTaxId: row.recipientTaxId ?? '',
      }),
      input.retainedNfeDocumentIds.has(row.nfeDocumentId ?? ''),
    )
    const delivery: DriverScoreDelivery = {
      channel: row.channel,
      deliveredAt: row.deliveredAt,
      deliveryReceivedAt: row.recordedAt,
      documentNumber: row.documentNumber ?? '',
      hasPhotoPosition: row.hasPhotoPosition,
      isFlowInOrder: row.isFlowInOrder,
      photoMode: settings.photo,
      photoPunctuality:
        row.punctuality === null
          ? undefined
          : readProofPunctuality({
              hasDeliveryEventPosition: row.hasDeliveryEventPosition,
              hasPhotoPosition: row.hasPhotoPosition,
              stored: row.punctuality,
            }),
      tripDocumentId: row.tripDocumentId,
    }
    const deliveries = deliveriesByDriver.get(row.driverId) ?? []
    deliveries.push(delivery)
    deliveriesByDriver.set(row.driverId, deliveries)
  }

  return deliveriesByDriver
}
