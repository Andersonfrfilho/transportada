/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import {
  OCCURRENCE_DECLARED_AMOUNT_SCOPE,
  OCCURRENCE_DECLARED_AMOUNT_SCOPES,
  OCCURRENCE_ITEM_LINE_TEMPLATE_MAX_LENGTH,
  OCCURRENCE_ITEMS_MODE,
  OCCURRENCE_PHOTO_MINIMUM_COUNT,
  OCCURRENCE_REFERENCE_NUMBER_PATTERN,
  OCCURRENCE_REQUIREMENT_LABEL_MAX_LENGTH,
  OCCURRENCE_TYPE_DECLARED_AMOUNT_DEFAULTS,
  OCCURRENCE_TYPE_LOCATION_ARRIVAL_DEFAULTS,
  OCCURRENCE_TYPE_DECLARED_AMOUNT_ITEMS_CHECK,
  OCCURRENCE_TYPE_FLOWS,
  OCCURRENCE_TYPE_ICON_NAMES,
  OCCURRENCE_TYPE_CONTRACTOR_SCOPE,
  OCCURRENCE_TYPE_CONTRACTOR_SCOPES,
  OCCURRENCE_TYPE_ITEMS_OFF_SHAPE_CHECK,
  OCCURRENCE_TYPE_REQUIREMENT_DEFAULTS,
  TRIP_OCCURRENCE_STAGE,
} from '../shared/trip-occurrence.constant.js'
import type {
  OccurrenceDeclaredAmountScope,
  OccurrenceItemQuantityUnit,
  OccurrenceTypeFlow,
  OccurrenceTypeContractorScope,
  OccurrenceTypeIconName,
  TripOccurrenceStage,
} from '../shared/trip-occurrence.constant.js'
import { TRIP_CREW_ROLES, type TripCrewRole } from '../shared/trip-crew-role.constant.js'
import {
  CLIENT_CHANNEL_DEFAULT,
  CLIENT_CHANNELS,
  CLIENT_EMAIL_SEND_MODE_DEFAULT,
  CLIENT_EMAIL_SEND_MODES,
  CLIENT_EMAIL_TYPE_DEFAULT,
  CLIENT_EMAIL_TYPES,
  type ClientChannel,
  type ClientEmailSendMode,
  type ClientEmailType,
} from '../shared/delivery-client-email.constant.js'
import {
  STOP_ORDER_ERROR_CODES,
  STOP_ORDER_SOURCES,
  type StopOrderErrorCode,
  type StopOrderSource,
} from '../shared/trip-stop-order.constant.js'
import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

import {
  DELIVERY_PROOF_FIELD_MODES,
  type DeliveryProofFieldMode,
} from './company-delivery-proof-settings.schema.js'
import { companies, userCompanyMemberships } from './identity.schema.js'
import { contractors, deliveryClients } from './delivery-client.schema.js'
import { contractorMailTemplates } from './contractor-mail.schema.js'
import { fleetDrivers, fleetVehicles } from './fleet.schema.js'
import { freightCalculations } from './freight.schema.js'
import { nfeDocuments } from './nfe.schema.js'
import { cargoArrivalDocuments } from './cargo-arrival-document.schema.js'
import { storedObjects } from './storage.schema.js'
import { inList } from './schema-check.constant.js'
import {
  PIX_KEY_MAX_LENGTH,
  PIX_KEY_TYPES,
  type PixKeyType,
} from '../shared/pix-key-type.constant.js'
import {
  CONTRACTOR_REPLY_ALERT_INTERVAL_MINUTES,
  CONTRACTOR_REPLY_ALERT_MAX_COUNT,
  CONTRACTOR_REPLY_ALERT_MODES,
  CONTRACTOR_REPLY_ATTACHMENT_KINDS,
  CONTRACTOR_REPLY_MODES,
  DUPLICATE_REQUEST_POLICIES,
  DUPLICATE_REQUEST_POLICY_DEFAULT,
  CONTRACTOR_REPLY_TYPE_DEFAULTS,
  CONTRACTOR_REPLY_WAIT_HOURS,
  DRIVER_REPLY_CHANNELS,
  DRIVER_REPLY_TEMPLATE_MAX_LENGTH,
  DRIVER_REPLY_WINDOW_CLOSED_ACTIONS,
  FORWARD_TO_INFORMED_EMAIL_MODES,
  FORWARD_TO_NOTE_RECIPIENT_MODES,
  type ContractorReplyAlertMode,
  type ContractorReplyAttachmentKind,
  type ContractorReplyMode,
  type DuplicateRequestPolicy,
  type DriverReplyChannel,
  type DriverReplyWindowClosedAction,
  type ForwardToInformedEmailMode,
  type ForwardToNoteRecipientMode,
} from '../shared/occurrence-contractor-reply.constant.js'
import {
  CANHOTO_PICKUP_OPEN_STATUSES,
  CANHOTO_PICKUP_STATUSES,
  type CanhotoPickupStatus,
} from '../shared/canhoto-pickup.constant.js'
import {
  buildEventLocationChecks,
  buildEventLocationColumns,
  buildEventLocationCompanyIndex,
  buildEventLocationIndex,
  EVENT_LOCATION_STATES,
  type EventLocationState,
} from './event-location.schema.js'
import { deliveredMomentSql } from './delivered-moment.support.js'

/**
 * ADR-0067 §2: quem registrou o evento de campo — motorista pelo PWA, escritório em nome dele, ou
 * motorista pelo WhatsApp. `varchar`, nunca ENUM nativo (code-standart §8).
 *
 * Definida aqui (e não só em `trips/domain/`) porque o schema já a usa nos seis `check`s abaixo;
 * `trips/domain/trip-field-channel.constant.ts` reexporta para o resto do módulo, no mesmo molde de
 * `TripStatus`/`TripStopEventKind` — importar `trips/domain` daqui puxaria a árvore de `trips/` para
 * dentro do fechamento de imports do pre-deploy (`test/database-migration/pre-deploy.contract.ts`).
 */
export const TRIP_FIELD_CHANNELS = {
  driverApp: 'driver_app',
  office: 'office',
  whatsapp: 'whatsapp',
  /**
   * ADR-0068 §3: ação da tela do escritório que **não** é em nome do motorista (fechar, planejar
   * rota, despachar pela web, cancelar). Não exige `on_behalf_of_driver_id`.
   */
  backoffice: 'backoffice',
} as const
export type TripFieldChannel = (typeof TRIP_FIELD_CHANNELS)[keyof typeof TRIP_FIELD_CHANNELS]

/**
 * Spec 196 D3 (revista): os canais que podem gravar coordenada — o app do motorista e a mensagem de
 * localização que o motorista manda pelo WhatsApp. Escritório e backoffice nunca têm ponto.
 */
const EVENT_LOCATION_COORDINATE_CHANNELS = [
  TRIP_FIELD_CHANNELS.driverApp,
  TRIP_FIELD_CHANNELS.whatsapp,
] as const

/** Os canais em que o estado do ponto quer dizer alguma coisa; nos demais é `null` (não se aplica). */
const EVENT_LOCATION_STATEFUL_CHANNELS = [
  TRIP_FIELD_CHANNELS.driverApp,
  TRIP_FIELD_CHANNELS.whatsapp,
] as const

/**
 * ADR-0043 §1: a viagem não fala com a SEFAZ, mas tem fases de barracão que `open|closed` não
 * representava. O estado é derivado do das notas em toda transição, exceto as quatro manuais
 * (draft, route_planned, dispatched, cancelled).
 *
 * Spec 216: `awaiting_crew` entra ANTES de `draft` — a viagem pode nascer sem motorista nem
 * veículo, e só chega a `draft` quando os dois forem definidos. `draft` continua significando
 * "tripulação montada, falta planejar rota"; nenhuma regra existente sobre `draft` muda de sentido.
 */
export const TRIP_STATUSES = [
  'awaiting_crew',
  'draft',
  'route_planned',
  'separating',
  'loading',
  'dispatched',
  'in_transit',
  /**
   * ADR-0058: a viagem na estrada, entre o toque de iniciar trajeto e a última nota fechada. Ela
   * existe porque a derivação não enxergava a hora em que mais se pergunta pela viagem — quem sai
   * do galpão às 6h e roda uma hora até a primeira parada aparecia como `dispatched` o tempo todo.
   */
  'on_delivery_route',
  'completed',
  'cancelled',
] as const
export type TripStatus = (typeof TRIP_STATUSES)[number]

/**
 * Feature 147 T18 (revisão): os dois terminais — quem já entregou ou cancelou não regride, e é por
 * isso que os dois liberam a carreta. Fonte única para o `where` do índice logo abaixo e para as
 * cópias que existiam em `drizzle-trip.repository.ts` (`TRIP_OPEN_STATUSES_EXCLUSION`) e
 * `drizzle-fleet-vehicle.repository.ts` (`TRIP_CLOSED_STATUSES`).
 */
export const TRIP_TERMINAL_STATUSES: readonly TripStatus[] = ['completed', 'cancelled']

/**
 * ADR-0046 §1: **derivado, e nunca a fonte.** A verdade da prontidão é a consulta ao estado real de
 * `cte_fiscal_documents`, feita a cada leitura; esta coluna existe para filtrar a lista de viagens
 * sem varrer o fiscal inteiro.
 *
 * Ela dessincroniza — é da natureza dela — no instante em que um CT-e é cancelado, e **manifesto
 * emitido sobre ela seria declaração falsa a órgão público**. Quem for usá-la para decidir emissão
 * está usando errado; quem for usá-la para pintar um semáforo está usando certo.
 */
export const TRIP_FISCAL_READINESS_STATES = [
  'incomplete',
  'ready',
  'manifested',
  'divergent',
  /**
   * Spec 065 D4: viagem cujas entregas são todas no município da transportadora. Ela vira NFS-e, não
   * tem CT-e a declarar e **não tem manifesto a emitir** — não é "incompleta". Ficar incompleta para
   * sempre é como uma viagem some da lista sem ninguém entender.
   */
  'not_applicable',
] as const
export type TripFiscalReadinessState = (typeof TRIP_FISCAL_READINESS_STATES)[number]

/** ADR-0043 §1: eixo da nota, do qual o estado da viagem é derivado. */
export const TRIP_DOCUMENT_SEPARATION_STATUSES = [
  'pending',
  'separated',
  'loaded',
  'delivered',
  'returned',
] as const
export type TripDocumentSeparationStatus = (typeof TRIP_DOCUMENT_SEPARATION_STATUSES)[number]

/**
 * Spec 164 T1/T2: os sete estados da tratativa de uma ocorrência de nota. Definida aqui, no schema,
 * e não em `trips/domain` (T2), porque o CHECK precisa do vocabulário antes de a máquina existir;
 * `occurrence-case-state.policy.ts` reexporta, no mesmo molde de `TripStatus` acima.
 *
 * ⚠️ **`cancelled` entrou na T2, decisão do usuário**: ocorrência aberta por engano. Sai só de
 * `recorded` e `under_review` — nunca de `awaiting_contractor` em diante, pela mesma razão da D4
 * (depois que o contratante viu, esconder é reescrever o que ele leu). É terminal, como
 * `returned_to_warehouse` e `closed`.
 */
export const TRIP_OCCURRENCE_CASE_STATUSES = [
  'recorded',
  'under_review',
  'returned_to_warehouse',
  'awaiting_contractor',
  'decided',
  'closed',
  'cancelled',
] as const
export type TripOccurrenceCaseStatus = (typeof TRIP_OCCURRENCE_CASE_STATUSES)[number]

export const TRIP_OCCURRENCE_CASE_DECISION_KINDS = [
  'redelivery_authorized',
  'goods_paid',
  'other',
] as const
export type TripOccurrenceCaseDecisionKind = (typeof TRIP_OCCURRENCE_CASE_DECISION_KINDS)[number]

/**
 * Spec 164 T2: o que aconteceu com a proposta de reentrega (T14, `redelivery-proposal.policy.ts`) —
 * `reorder_stop` aplicada (`reordered`), `release_document` aplicada (`released`), ou a viagem
 * despachada recusou a mudança de roteiro (`refused`, D9). `null` é "nunca chegou a propor" — a
 * decisão não foi `redelivery_authorized`, ou a proposta ainda não foi confirmada por gente.
 *
 * ⚠️ **Coluna, não tabela nova** (correção da revisão): a RF18 pede registrar a recusa de
 * reordenação, mas `trip_occurrence_case_events` só aceita evento quando o estado muda
 * (`transition_check`) — aplicar/recusar a reentrega não move `status`. Decisão registrada em
 * `plan.md`: uma tabela de eventos própria para isso duplicaria o histórico sem mudar estado
 * nenhum, e afrouxar o CHECK do histórico deixaria `trip_occurrence_case_events` aceitar "evento"
 * sem transição — a garantia que ele existe para dar.
 */
export const TRIP_OCCURRENCE_CASE_REDELIVERY_APPLICATIONS = [
  'reordered',
  'released',
  'refused',
] as const
export type TripOccurrenceCaseRedeliveryApplication =
  (typeof TRIP_OCCURRENCE_CASE_REDELIVERY_APPLICATIONS)[number]

/** Quem gravou a transição: o time interno ou a decisão do contratante no portal (T9/T10). */
export const TRIP_OCCURRENCE_CASE_ACTOR_KINDS = ['internal', 'contractor'] as const
export type TripOccurrenceCaseActorKind = (typeof TRIP_OCCURRENCE_CASE_ACTOR_KINDS)[number]

/** Spec 164 T16: de onde saiu o valor de cada item do acerto — da nota, ou digitado por gente. */
export const TRIP_OCCURRENCE_SETTLEMENT_AMOUNT_SOURCES = ['nfe', 'manual'] as const
export type TripOccurrenceSettlementAmountSource =
  (typeof TRIP_OCCURRENCE_SETTLEMENT_AMOUNT_SOURCES)[number]

/**
 * Spec 164 T16 (RF22): quem paga o item acertado. Só `driver` carrega `payer_id` — carrier não se
 * ressarce de si mesmo (é a transportadora), e `contractor`/`insurer` não têm cadastro nesta tabela.
 */
export const TRIP_OCCURRENCE_SETTLEMENT_PAYER_KINDS = [
  'driver',
  'carrier',
  'contractor',
  'insurer',
] as const
export type TripOccurrenceSettlementPayerKind =
  (typeof TRIP_OCCURRENCE_SETTLEMENT_PAYER_KINDS)[number]

/** `unset` nunca aparece em `trip_occurrence_cases.redelivery_policy` — só no tipo cadastrado. */
export const REDELIVERY_POLICIES = ['unset', 'allowed', 'blocked'] as const
export type RedeliveryPolicy = (typeof REDELIVERY_POLICIES)[number]

const TAX_ID_PATTERN = '^[0-9]{11}$'

/** Condutores por viagem: mesmo teto do manifesto (ADR-0016 §1, `MAX_DRIVERS_PER_MANIFEST`). */
const MAX_DRIVERS_PER_TRIP = 10

const raw = (value: string): ReturnType<typeof sql.raw> => sql.raw(value)

export const trips = pgTable(
  'trips',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    /**
     * Spec 216: `null` é "aguardando definição" (`status: 'awaiting_crew'`) — a viagem pode nascer
     * sem veículo quando motorista/agregado ainda não está pronto.
     */
    vehicleId: uuid('vehicle_id'),
    status: text().$type<TripStatus>().notNull().default('draft'),
    fiscalReadinessState: text('fiscal_readiness_state')
      .$type<TripFiscalReadinessState>()
      .notNull()
      .default('incomplete'),
    /**
     * Spec 065 D4c: **três estados**. `null` é o padrão e significa "derive da classificação" —
     * quem sobrescreve assume, e o motivo da dispensa fica ao lado.
     */
    requiresMdfe: boolean('requires_mdfe'),
    requiresMdfeReason: text('requires_mdfe_reason'),
    requiresMdfeActorUserId: uuid('requires_mdfe_actor_user_id'),
    requiresMdfeSetAt: timestamp('requires_mdfe_set_at', { withTimezone: true }),
    /**
     * Spec 090 T11: o pedágio congelado no momento em que o roteiro foi planejado — nunca
     * recalculado na leitura da valoração, que pareia a rota de hoje com a distância de ontem
     * (D4). `null` é "roteiro nunca planejado com pedágio calculável", nunca zero.
     */
    plannedToll: jsonb('planned_toll'),
    plannedTollFrozenAt: timestamp('planned_toll_frozen_at', { withTimezone: true }),
    /**
     * Spec 153 D4: **a rota nasce inteira numa escrita.** Traçado simplificado, pernas, assinatura e
     * critério da escolha — o pedágio congelado continua em `planned_toll`, gravado na mesma escrita
     * pelo caso de uso, não nesta coluna. `null` é "roteiro nunca planejado", nunca rota parcial.
     */
    plannedRoute: jsonb('planned_route'),
    plannedDistanceMeters: bigint('planned_distance_meters', { mode: 'number' }),
    /** Spec 153 D9 / "Casos extremos": `end_policy = 'last_stop'` grava `0`, nunca nulo. */
    plannedReturnDistanceMeters: bigint('planned_return_distance_meters', { mode: 'number' }),
    plannedDurationSeconds: bigint('planned_duration_seconds', { mode: 'number' }),
    plannedRouteFrozenAt: timestamp('planned_route_frozen_at', { withTimezone: true }),
    /**
     * Spec 323 D4: de onde veio a ordem das paradas. `unordered` é a viagem antiga e a que o ordenador não conseguiu
     * ordenar; `suggested` é a ordem do ordenador (ou do aceite da 058); `manual` é a que o despachante arrastou.
     * `stop_order_error_code` é o porquê da última falha do ordenador e fica nulo quando ele ordenou.
     */
    stopOrderSource: text('stop_order_source')
      .$type<StopOrderSource>()
      .notNull()
      .default('unordered'),
    stopOrderErrorCode: text('stop_order_error_code').$type<StopOrderErrorCode>(),
    /**
     * Spec 107 D3: quando o ETA das paradas foi calculado. ⚠️ **A hora envelhece, e esta coluna
     * existe para dizer isso** — o ETA congela no planejamento, e às 14h ainda diz o que achava às
     * 7h. Sem o carimbo, a tela mostraria uma hora que parece previsão de agora.
     */
    estimatedArrivalFrozenAt: timestamp('estimated_arrival_frozen_at', { withTimezone: true }),
    /**
     * Spec 109 D2: **a saída a que os ETAs das paradas estão ancorados.** Nasce com a premissa do
     * planejamento e é reescrita pelo despacho com a saída real — é isso que torna o deslocamento
     * idempotente, porque despachar de novo passa a ter diferença zero.
     */
    etaDepartureAt: timestamp('eta_departure_at', { withTimezone: true }),
    /**
     * Spec 143 D4: quantas diárias esta viagem paga. Nasce da duração estimada e quem cria a viagem
     * corrige o número. Nula é viagem anterior à feature: a leitura usa a sugestão e marca a parcela
     * como estimada, em vez de fingir que alguém informou.
     */
    dailyAllowanceDays: integer('daily_allowance_days'),
    /**
     * Spec 156 T8c (ADR-0067): quem encerrou, quando e por quê. `closedAt`/`closedByUserId` nascem
     * juntos, e `closeReason` é obrigatório só quando havia nota em aberto no momento do
     * encerramento — a regra vive em `trip-close.policy.ts`, não aqui.
     */
    closedAt: timestamp('closed_at', { withTimezone: true }),
    closedByUserId: uuid('closed_by_user_id'),
    closeReason: text('close_reason'),
    /**
     * Spec 149 T6 (decisão do usuário, 15/09/2026): a jornada congelada **no mesmo momento** em
     * que o ETA congela — ida + volta ao barracão, quando a volta veio conhecida da proposta que
     * planejou a viagem. `null` é "roteiro nunca planejado", nunca zero; `plannedJourneyIncludesReturn`
     * diz se a volta entrou na soma (sem volta conhecida, a jornada é só de ida e a parcela do
     * ajudante avisa a lacuna).
     */
    plannedJourneySeconds: bigint('planned_journey_seconds', { mode: 'number' }),
    plannedJourneyIncludesReturn: boolean('planned_journey_includes_return'),
    /**
     * Spec 147 D3: a carreta que o cavalo puxa. `null` é o normal para todo veículo que não é
     * `tractor_unit` — o cavalo não carrega sozinho, mas viagem sem carreta pode ser montada e
     * planejada, só não despacha (`TRIP_TRAILER_REQUIRED`, T11).
     */
    trailerVehicleId: uuid('trailer_vehicle_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trips_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.vehicleId],
      foreignColumns: [fleetVehicles.companyId, fleetVehicles.id],
      name: 'trips_company_vehicle_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.closedByUserId],
      foreignColumns: [userCompanyMemberships.companyId, userCompanyMemberships.userId],
      name: 'trips_company_closed_by_user_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /** O motivo só existe com o encerramento: as duas colunas nascem e morrem juntas. */
    check(
      'trips_close_check',
      sql`(${table.closedAt} is null) = (${table.closedByUserId} is null)
        and (${table.closeReason} is null or ${table.closedAt} is not null)`,
    ),
    /**
     * Spec 147 T8: `restrict`/`cascade`, nunca `SET NULL` — numa FK composta ele anularia também
     * `company_id`, que é NOT NULL.
     */
    foreignKey({
      columns: [table.companyId, table.trailerVehicleId],
      foreignColumns: [fleetVehicles.companyId, fleetVehicles.id],
      name: 'trips_company_trailer_vehicle_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('trips_company_id_id_unique').on(table.companyId, table.id),
    index('trips_company_status_created_at_idx').on(table.companyId, table.status, table.createdAt),
    index('trips_company_vehicle_idx').on(table.companyId, table.vehicleId),
    check(
      'trips_stop_order_source_check',
      sql`${table.stopOrderSource} in (${raw(inList(STOP_ORDER_SOURCES))})`,
    ),
    check(
      'trips_stop_order_error_code_check',
      sql`${table.stopOrderErrorCode} is null or ${table.stopOrderErrorCode} in (${raw(inList(STOP_ORDER_ERROR_CODES))})`,
    ),
    check('trips_status_check', sql`${table.status} in (${raw(inList(TRIP_STATUSES))})`),
    /** A carreta não pode ser o próprio veículo tracionado. */
    check(
      'trips_trailer_not_vehicle',
      sql`${table.trailerVehicleId} is null or ${table.trailerVehicleId} <> ${table.vehicleId}`,
    ),
    /**
     * Spec 147 T8: uma carreta não entra em duas viagens abertas ao mesmo tempo. São nove estados
     * (`trip-state.policy.ts`); os dois terminais (`completed`, `cancelled`) não regridem, e são os
     * únicos de fora — quem já entregou ou cancelou libera a carreta.
     */
    uniqueIndex('trips_company_trailer_open_unique')
      .on(table.companyId, table.trailerVehicleId)
      .where(
        sql`${table.trailerVehicleId} is not null and ${table.status} not in (${raw(inList(TRIP_TERMINAL_STATUSES))})`,
      ),
    check(
      'trips_fiscal_readiness_check',
      sql`${table.fiscalReadinessState} in (${raw(inList(TRIP_FISCAL_READINESS_STATES))})`,
    ),
    /** O semáforo da lista: filtrar "prontas para manifestar" sem varrer o fiscal da empresa. */
    index('trips_company_fiscal_readiness_idx').on(table.companyId, table.fiscalReadinessState),
    /**
     * Meia gravação é o estado que faz o leitor inventar (spec 090 T11): o congelado e a hora do
     * congelamento nascem e morrem juntos.
     */
    check(
      'trips_planned_toll_check',
      sql`(${table.plannedToll} is null) = (${table.plannedTollFrozenAt} is null)`,
    ),
    /**
     * Spec 153 D4: as quatro colunas da rota escolhida nascem e morrem com `planned_route_frozen_at`
     * — a mesma forma de `trips_planned_toll_check`, sem misturar as duas guardas.
     */
    check(
      'trips_planned_route_check',
      sql`(${table.plannedRoute} is null) = (${table.plannedRouteFrozenAt} is null)
        and (${table.plannedDistanceMeters} is null) = (${table.plannedRouteFrozenAt} is null)
        and (${table.plannedReturnDistanceMeters} is null) = (${table.plannedRouteFrozenAt} is null)
        and (${table.plannedDurationSeconds} is null) = (${table.plannedRouteFrozenAt} is null)`,
    ),
    /** RF1: distância e duração gravadas nunca são negativas — desconhecido é `null`, nunca zero. */
    check(
      'trips_planned_route_metrics_check',
      sql`(${table.plannedDistanceMeters} is null or ${table.plannedDistanceMeters} >= 0)
        and (${table.plannedReturnDistanceMeters} is null or ${table.plannedReturnDistanceMeters} >= 0)
        and (${table.plannedDurationSeconds} is null or ${table.plannedDurationSeconds} >= 0)`,
    ),
    /** Meia diária está fora do escopo (D4), e viagem de zero dia não existe: o piso é uma. */
    check(
      'trips_daily_allowance_days_check',
      sql`${table.dailyAllowanceDays} is null or ${table.dailyAllowanceDays} >= 1`,
    ),
    /** Meia gravação (jornada sem saber se a volta entrou, ou o contrário) é o que faz o leitor inventar. */
    check(
      'trips_planned_journey_check',
      sql`(${table.plannedJourneySeconds} is null) = (${table.plannedJourneyIncludesReturn} is null)`,
    ),
    check(
      'trips_planned_journey_seconds_check',
      sql`${table.plannedJourneySeconds} is null or ${table.plannedJourneySeconds} >= 0`,
    ),
    foreignKey({
      columns: [table.requiresMdfeActorUserId, table.companyId],
      foreignColumns: [userCompanyMemberships.userId, userCompanyMemberships.companyId],
      name: 'trips_requires_mdfe_actor_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /**
     * O motivo só existe para a dispensa: `true` e `null` não têm o que justificar. Quem forçar
     * `false` sem motivo é recusado pela política, que conhece a classificação das notas — o banco
     * garante só a coerência da forma.
     */
    check(
      'trips_requires_mdfe_reason_check',
      sql`(${table.requiresMdfeReason} is null) or (${table.requiresMdfe} = false)`,
    ),
    /** Sobrescrita sem autor e sem data é trilha que não conta quem assinou. */
    check(
      'trips_requires_mdfe_trail_check',
      sql`(${table.requiresMdfe} is null) = (${table.requiresMdfeActorUserId} is null)
        and (${table.requiresMdfe} is null) = (${table.requiresMdfeSetAt} is null)`,
    ),
  ],
)

/**
 * Spec 171: o tipo de linha em `trip_status_events` — nascimento ou transição real. `transition` é
 * o `default`: toda linha gravada antes desta spec é uma transição, sem reescrita de dado.
 */
export const TRIP_STATUS_EVENT_KINDS = {
  created: 'created',
  transition: 'transition',
} as const
export type TripStatusEventKind =
  (typeof TRIP_STATUS_EVENT_KINDS)[keyof typeof TRIP_STATUS_EVENT_KINDS]

/**
 * ADR-0068 §1: histórico de `trips.status`. `recordTripStatusChange` (`trip-status-event.persistence.ts`,
 * spec 158 T3) é o **único** escritor.
 *
 * ⚠️ `actor_user_id` **não** tem FK para `user_company_memberships` (mesma assimetria deliberada de
 * `nfe_package_box_measurements` — `nfe.schema.ts`): `removeMembership`
 * (`drizzle-company-user.repository.ts`) faz DELETE físico da linha de membership, e aqui RESTRICT
 * quebraria a remoção de quem já planejou, cancelou ou fechou uma viagem — e falharia depois de já
 * ter desvinculado o WhatsApp e desabilitado a conta no Keycloak. O isolamento por empresa continua
 * garantido pela FK composta `(company_id, trip_id)` abaixo; o ator é só um dado guardado, não um
 * vínculo referencial. A leitura resolve o nome por membership escopado pela empresa; ator removido
 * aparece sem nome.
 *
 * `from_status`/`actor_user_id` são `not null` (spec 171 mantém: hoje só `POST /trips` autenticado
 * cria viagem, sempre com ator). `recordTripCreation` (`trip-status-event.persistence.ts`) é o
 * segundo escritor — grava `event_kind = 'created'` com `from_status = to_status` (o estado inicial
 * da viagem repetido nas duas colunas, porque não há "de onde" ela veio). O banco, não só a
 * aplicação, garante a diferença: `trip_status_events_transition_check` só exige `from_status <>
 * to_status` quando `event_kind = 'transition'` — uma linha de transição degenerada continua
 * impossível de gravar.
 */
export const tripStatusEvents = pgTable(
  'trip_status_events',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    tripId: uuid('trip_id').notNull(),
    fromStatus: text('from_status').notNull().$type<TripStatus>(),
    toStatus: text('to_status').notNull().$type<TripStatus>(),
    actorUserId: uuid('actor_user_id').notNull(),
    channel: varchar('channel', { length: 16 })
      .$type<TripFieldChannel>()
      .notNull()
      .default(TRIP_FIELD_CHANNELS.driverApp),
    /**
     * Spec 171: distingue o nascimento da viagem (`created`) de uma transição real
     * (`transition`, o default — toda linha existente antes desta spec é uma). VARCHAR + CHECK,
     * nunca ENUM nativo (`code-standart.md` §8).
     */
    eventKind: varchar('event_kind', { length: 16 })
      .$type<TripStatusEventKind>()
      .notNull()
      .default(TRIP_STATUS_EVENT_KINDS.transition),
    /** ADR-0067 §2: só quando `channel = 'office'` — o motorista em nome de quem se registrou. */
    onBehalfOfDriverId: uuid('on_behalf_of_driver_id'),
    /** A hora em que a transição aconteceu — não necessariamente a hora em que foi gravada. */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    /** ADR-0067 §3 / ADR-0068 "Consequências": igual a `trip_stop_events.recorded_at`. */
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
    /** Spec 196 D2 / `plan.md` §Dados: as cinco colunas de posição do evento. */
    ...buildEventLocationColumns(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_status_events_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripId],
      foreignColumns: [trips.companyId, trips.id],
      name: 'trip_status_events_company_trip_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.onBehalfOfDriverId],
      foreignColumns: [fleetDrivers.companyId, fleetDrivers.id],
      name: 'trip_status_events_company_driver_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /**
     * Spec 156 T15: o índice da chave estrangeira em nome de quem — sem ele, apagar ou renumerar um
     * motorista varre a tabela inteira. Parcial: só o canal `office` preenche a coluna.
     */
    index('trip_status_events_company_on_behalf_driver_idx')
      .on(table.companyId, table.onBehalfOfDriverId)
      .where(sql`${table.onBehalfOfDriverId} is not null`),
    unique('trip_status_events_company_id_id_unique').on(table.companyId, table.id),
    /** A linha do tempo lê por viagem, ordenada — sem este índice ela varre a tabela inteira. */
    index('trip_status_events_company_trip_occurred_at_idx').on(
      table.companyId,
      table.tripId,
      table.occurredAt,
      table.id,
    ),
    check(
      'trip_status_events_channel_check',
      sql`${table.channel} in (${raw(inList(Object.values(TRIP_FIELD_CHANNELS)))})`,
    ),
    check(
      'trip_status_events_office_driver_check',
      sql`${table.channel} <> 'office' or ${table.onBehalfOfDriverId} is not null`,
    ),
    check(
      'trip_status_events_event_kind_check',
      sql`${table.eventKind} in (${raw(inList(Object.values(TRIP_STATUS_EVENT_KINDS)))})`,
    ),
    /**
     * Spec 171: volta a existir, mas só vale para `event_kind = 'transition'` — o banco, não só a
     * aplicação, barra uma transição degenerada (`from_status = to_status`). `event_kind = 'created'`
     * é a única exceção, e ela é gravada por um caminho próprio (`recordTripCreation`), nunca pelo
     * caminho de transição (`recordTripStatusChange`).
     */
    check(
      'trip_status_events_transition_check',
      sql`${table.eventKind} <> 'transition' or ${table.fromStatus} <> ${table.toStatus}`,
    ),
    check(
      'trip_status_events_from_status_check',
      sql`${table.fromStatus} in (${raw(inList(TRIP_STATUSES))})`,
    ),
    check(
      'trip_status_events_to_status_check',
      sql`${table.toStatus} in (${raw(inList(TRIP_STATUSES))})`,
    ),
    ...buildEventLocationChecks({
      columns: table,
      coordinateChannels: EVENT_LOCATION_COORDINATE_CHANNELS,
      statefulChannels: EVENT_LOCATION_STATEFUL_CHANNELS,
      tableName: 'trip_status_events',
    }),
    buildEventLocationIndex({
      latitude: table.latitude,
      tableName: 'trip_status_events',
      timeColumn: table.recordedAt,
    }),
    buildEventLocationCompanyIndex({
      companyId: table.companyId,
      latitude: table.latitude,
      tableName: 'trip_status_events',
      timeColumn: table.recordedAt,
    }),
  ],
)

/** Spec 249 D3: o motivo da transferência — 1 a 500 caracteres, o mesmo limite do corpo da rota. */
export const TRIP_CREW_EVENT_REASON_MAXIMUM_LENGTH = 500

/** Spec 249 D6: um integrante da tripulação como o evento o guarda — o retrato, não uma referência. */
export type TripCrewEventMember = {
  readonly driverId: string
  readonly name: string
  readonly position: number
  readonly role: TripCrewRole
}

/**
 * Spec 249 D6: histórico das transferências de tripulação de uma viagem que já saiu. Append-only
 * (trigger, no molde de `trip_dispatch_snapshots`): `previous_crew`/`next_crew` são **retratos** em
 * JSON — o nome de quem saiu continua legível mesmo que a ficha mude depois.
 *
 * `actor_user_id` não tem FK para membership, pela mesma razão de `trip_status_events`:
 * `removeMembership` apaga a linha de membership, e RESTRICT aqui quebraria a remoção de quem já
 * transferiu uma tripulação. O isolamento por empresa vem da FK composta `(company_id, trip_id)`.
 *
 * Os quatro `cost_*` são o resultado de `trip-crew-cost.policy.ts` (2 casas, `depois − antes`) e
 * `mdfe_driver_divergence` marca o MDF-e autorizado que seguiu com o condutor anterior.
 */
export const tripCrewEvents = pgTable(
  'trip_crew_events',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    tripId: uuid('trip_id').notNull(),
    actorUserId: uuid('actor_user_id').notNull(),
    channel: varchar('channel', { length: 16 }).$type<TripFieldChannel>().notNull(),
    reason: text().notNull(),
    previousCrew: jsonb('previous_crew').$type<readonly TripCrewEventMember[]>().notNull(),
    nextCrew: jsonb('next_crew').$type<readonly TripCrewEventMember[]>().notNull(),
    costBefore: numeric('cost_before', { precision: 14, scale: 2 }).notNull(),
    costAfter: numeric('cost_after', { precision: 14, scale: 2 }).notNull(),
    costDifference: numeric('cost_difference', { precision: 14, scale: 2 }).notNull(),
    costHasGaps: boolean('cost_has_gaps').notNull(),
    mdfeDriverDivergence: boolean('mdfe_driver_divergence').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_crew_events_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripId],
      foreignColumns: [trips.companyId, trips.id],
      name: 'trip_crew_events_company_trip_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('trip_crew_events_company_id_id_unique').on(table.companyId, table.id),
    /** A linha do tempo lê por viagem, ordenada — sem este índice ela varre a tabela inteira. */
    index('trip_crew_events_company_trip_created_at_idx').on(
      table.companyId,
      table.tripId,
      table.createdAt,
    ),
    check(
      'trip_crew_events_channel_check',
      sql`${table.channel} in (${raw(inList(Object.values(TRIP_FIELD_CHANNELS)))})`,
    ),
    check(
      'trip_crew_events_reason_check',
      sql`char_length(${table.reason}) between 1 and ${raw(String(TRIP_CREW_EVENT_REASON_MAXIMUM_LENGTH))}`,
    ),
    check(
      'trip_crew_events_crew_shape_check',
      sql`jsonb_typeof(${table.previousCrew}) = 'array' and jsonb_typeof(${table.nextCrew}) = 'array' and jsonb_array_length(${table.nextCrew}) >= 1`,
    ),
    /** `antes + diferença = depois` é o que o painel imprime; o banco recusa uma linha que discorde. */
    check(
      'trip_crew_events_cost_difference_check',
      sql`${table.costDifference} = ${table.costAfter} - ${table.costBefore}`,
    ),
  ],
)

/**
 * Spec 257 D9: histórico das notas acrescentadas a uma viagem que já saiu. Append-only (trigger, no
 * molde de `trip_crew_events`). Guarda só ids opacos: o motivo é dado de negócio e fica na linha, mas
 * nem nome nem destinatário entram aqui. `mdfe_document_divergence` marca o MDF-e autorizado que
 * seguiu sem as notas novas; `documents_without_cte` conta as que ainda não têm CT-e autorizado.
 */
export const TRIP_DOCUMENT_LINK_EVENT_REASON_MAXIMUM_LENGTH = 500

export const tripDocumentLinkEvents = pgTable(
  'trip_document_link_events',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    tripId: uuid('trip_id').notNull(),
    actorUserId: uuid('actor_user_id').notNull(),
    channel: varchar('channel', { length: 16 }).$type<TripFieldChannel>().notNull(),
    reason: text().notNull(),
    nfeDocumentIds: jsonb('nfe_document_ids').$type<readonly string[]>().notNull(),
    createdStopIds: jsonb('created_stop_ids').$type<readonly string[]>().notNull(),
    mdfeDocumentDivergence: boolean('mdfe_document_divergence').notNull(),
    documentsWithoutCte: integer('documents_without_cte').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_document_link_events_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripId],
      foreignColumns: [trips.companyId, trips.id],
      name: 'trip_document_link_events_company_trip_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('trip_document_link_events_company_id_id_unique').on(table.companyId, table.id),
    index('trip_document_link_events_company_trip_created_at_idx').on(
      table.companyId,
      table.tripId,
      table.createdAt,
    ),
    check(
      'trip_document_link_events_channel_check',
      sql`${table.channel} in (${raw(inList(Object.values(TRIP_FIELD_CHANNELS)))})`,
    ),
    check(
      'trip_document_link_events_reason_check',
      sql`char_length(${table.reason}) between 1 and ${raw(String(TRIP_DOCUMENT_LINK_EVENT_REASON_MAXIMUM_LENGTH))}`,
    ),
    check(
      'trip_document_link_events_shape_check',
      sql`jsonb_typeof(${table.nfeDocumentIds}) = 'array' and jsonb_array_length(${table.nfeDocumentIds}) >= 1 and jsonb_typeof(${table.createdStopIds}) = 'array'`,
    ),
    check('trip_document_link_events_without_cte_check', sql`${table.documentsWithoutCte} >= 0`),
  ],
)

export const TRIP_DOCUMENT_RELEASE_SCOPES = ['document', 'stop'] as const
export type TripDocumentReleaseScope = (typeof TRIP_DOCUMENT_RELEASE_SCOPES)[number]
export const TRIP_DOCUMENT_RELEASE_EVENT_NOTE_MAXIMUM_LENGTH = 500

/**
 * A nota desvinculada de uma viagem ainda não despachada, para a linha do tempo dizer o que
 * aconteceu e quem fez. Uma linha por nota: retirar a parada inteira grava uma por nota da parada,
 * todas com `scope = 'stop'` e o mesmo instante. Só o desvínculo manual escreve aqui — cancelar a
 * viagem e deixar nota para trás no despacho já têm o próprio registro.
 */
export const tripDocumentReleaseEvents = pgTable(
  'trip_document_release_events',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    tripId: uuid('trip_id').notNull(),
    tripDocumentId: uuid('trip_document_id').notNull(),
    actorUserId: uuid('actor_user_id').notNull(),
    channel: varchar('channel', { length: 16 }).$type<TripFieldChannel>().notNull(),
    scope: varchar('scope', { length: 16 }).$type<TripDocumentReleaseScope>().notNull(),
    stopLabel: text('stop_label'),
    note: text(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_document_release_events_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripId],
      foreignColumns: [trips.companyId, trips.id],
      name: 'trip_document_release_events_company_trip_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripDocumentId],
      foreignColumns: [tripDocuments.companyId, tripDocuments.id],
      name: 'trip_document_release_events_company_document_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('trip_document_release_events_company_id_id_unique').on(table.companyId, table.id),
    index('trip_document_release_events_company_trip_created_at_idx').on(
      table.companyId,
      table.tripId,
      table.createdAt,
    ),
    check(
      'trip_document_release_events_channel_check',
      sql`${table.channel} in (${raw(inList(Object.values(TRIP_FIELD_CHANNELS)))})`,
    ),
    check(
      'trip_document_release_events_scope_check',
      sql`${table.scope} in (${raw(inList(TRIP_DOCUMENT_RELEASE_SCOPES))})`,
    ),
    check(
      'trip_document_release_events_note_check',
      sql`${table.note} is null or char_length(${table.note}) between 1 and ${raw(String(TRIP_DOCUMENT_RELEASE_EVENT_NOTE_MAXIMUM_LENGTH))}`,
    ),
  ],
)

/** Mesmo desenho de `mdfe_manifest_drivers` (ADR-0023 §1): `driver_id` + posição, mínimo 1. */
export const tripDrivers = pgTable(
  'trip_drivers',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    tripId: uuid('trip_id').notNull(),
    driverId: uuid('driver_id').notNull(),
    driverName: text('driver_name').notNull(),
    driverTaxId: text('driver_tax_id').notNull(),
    position: bigint({ mode: 'bigint' }).notNull(),
    /** Spec 149 / ADR-0065: o default mantém toda linha anterior à coluna como condutor. */
    role: text().$type<TripCrewRole>().notNull().default('driver'),
    /**
     * Spec 327: o valor que a operação **combinou pagar** a esta pessoa por esta viagem, informado ao
     * montar. `null` é "não informado" — e aí a valoração segue com a diária estimada de sempre; zero
     * é um valor (viagem sem pagamento), nunca ausência.
     */
    paidAmount: numeric('paid_amount', { precision: 19, scale: 4 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_drivers_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripId],
      foreignColumns: [trips.companyId, trips.id],
      name: 'trip_drivers_company_trip_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.driverId],
      foreignColumns: [fleetDrivers.companyId, fleetDrivers.id],
      name: 'trip_drivers_company_driver_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('trip_drivers_company_id_id_unique').on(table.companyId, table.id),
    unique('trip_drivers_company_trip_driver_unique').on(
      table.companyId,
      table.tripId,
      table.driverId,
    ),
    unique('trip_drivers_company_trip_position_unique').on(
      table.companyId,
      table.tripId,
      table.position,
    ),
    check(
      'trip_drivers_position_check',
      sql`${table.position} between 1 and ${raw(String(MAX_DRIVERS_PER_TRIP))}`,
    ),
    check('trip_drivers_tax_id_check', sql`${table.driverTaxId} ~ ${raw(`'${TAX_ID_PATTERN}'`)}`),
    check('trip_drivers_name_check', sql`length(${table.driverName}) > 0`),
    check(
      'trip_drivers_paid_amount_check',
      sql`${table.paidAmount} is null or ${table.paidAmount} >= 0`,
    ),
    check('trip_drivers_role_check', sql`${table.role} in (${raw(inList(TRIP_CREW_ROLES))})`),
    check('trip_drivers_lead_role_check', sql`${table.position} <> 1 or ${table.role} = 'driver'`),
  ],
)

/**
 * ADR-0043 §3: uma parada por endereço de entrega distinto, nunca por nota. `addressKey` é a
 * chave normalizada (postal_code + number + city_code) que agrupa as notas — a normalização em si
 * é função pura em `trips/domain`, testada à parte. `deliveryWindowStart`/`End` nascem reservadas
 * e nulas para a spec 060; nada aqui as consome ainda.
 */
export const tripStops = pgTable(
  'trip_stops',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    tripId: uuid('trip_id').notNull(),
    sequence: bigint({ mode: 'bigint' }).notNull(),
    addressKey: text('address_key').notNull(),
    label: text().notNull(),
    arrivedAt: timestamp('arrived_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    /**
     * Spec 206 D1 (ADR-0088 §2/§8): "a caminho desta parada". `en_route_since` é hora do **servidor**;
     * `en_route_tapped_at`, a hora do aparelho no toque — a âncora que a 207 lê. As duas nascem nulas, e
     * o estado é coluna em vez de derivação do último `departed` porque sem constraint dois celulares
     * deixam duas paradas a caminho e a leitura pagaria a consulta.
     *
     * ⚠️ **Toda escrita de `arrived_at` ou `completed_at` zera as duas no mesmo `UPDATE`** — o
     * `trip_stops_en_route_open_check` não deixa ser de outro jeito, e é isso que um contrato estático
     * vigia nos dois únicos escritores daquelas colunas (D4).
     */
    enRouteSince: timestamp('en_route_since', { withTimezone: true }),
    enRouteTappedAt: timestamp('en_route_tapped_at', { withTimezone: true }),
    deliveryWindowStart: timestamp('delivery_window_start', { withTimezone: true }),
    deliveryWindowEnd: timestamp('delivery_window_end', { withTimezone: true }),
    /**
     * ⚠️ A parada **não guarda coordenada**. Ela mora em `geocoded_addresses`, casada pela
     * `address_key` (ADR-0044) — a mesma rua é a mesma rua para quem quer que entregue nela. As
     * colunas `latitude`/`longitude`/`geocoding_precision` existiram aqui da 058 até a 215 e nunca
     * foram escritas: respondiam `null` sem reclamar, e três leituras caíram nisso (o mapa da
     * viagem na 079, `GET /me/trips/current` na 199, a pontualidade da foto na 159).
     */
    /** O que o roteiro aceito calculou para esta parada — some quando a ordem muda. */
    estimatedArrivalAt: timestamp('estimated_arrival_at', { withTimezone: true }),
    distanceFromPreviousMeters: bigint('distance_from_previous_meters', { mode: 'number' }),
    durationFromPreviousSeconds: bigint('duration_from_previous_seconds', { mode: 'number' }),
    /**
     * Spec 349 D2: o override da rota para "o cliente desta parada precisa do XML". **Nulo segue o cadastro**
     * (`delivery_clients.needs_nfe_xml`); `true`/`false` vale só para esta parada. Os e-mails do override moram em
     * `trip_stop_nfe_xml_recipients`.
     *
     * ⚠️ A parada é derivada (ADR-0043) e a reconciliação a apaga e recria ao vincular/desvincular nota ou desviar o
     * endereço: o override **vale enquanto a parada existir** (decisão 3 do evidence da T0) e a tela avisa. A parada
     * que nasce de novo herda do cadastro.
     */
    nfeXmlRequired: boolean('nfe_xml_required'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_stops_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripId],
      foreignColumns: [trips.companyId, trips.id],
      name: 'trip_stops_company_trip_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    unique('trip_stops_company_id_id_unique').on(table.companyId, table.id),
    unique('trip_stops_company_trip_sequence_unique').on(
      table.companyId,
      table.tripId,
      table.sequence,
    ),
    index('trip_stops_company_trip_idx').on(table.companyId, table.tripId),
    check('trip_stops_sequence_check', sql`${table.sequence} >= 1`),
    check('trip_stops_address_key_check', sql`length(${table.addressKey}) > 0`),
    check('trip_stops_label_check', sql`length(${table.label}) > 0`),
    // Reservada e nula até a spec 060 — mas já coerente: não existe janela pela metade.
    check(
      'trip_stops_delivery_window_check',
      sql`(${table.deliveryWindowStart} is null) = (${table.deliveryWindowEnd} is null)`,
    ),
    check(
      'trip_stops_completed_requires_arrived_check',
      sql`${table.completedAt} is null or ${table.arrivedAt} is not null`,
    ),
    /**
     * Spec 206 D1: "a caminho" só existe em parada **aberta e sem chegada**. Quem chegou não está mais
     * a caminho, e quem concluiu muito menos — deixar o estado para trás seria o painel dizendo que o
     * caminhão está indo para uma parada já entregue.
     */
    check(
      'trip_stops_en_route_open_check',
      sql`${table.enRouteSince} is null or (${table.arrivedAt} is null and ${table.completedAt} is null)`,
    ),
    /** A hora do toque sem a hora do servidor é metade de um dado: não existe toque sem saída. */
    check(
      'trip_stops_en_route_tapped_check',
      sql`${table.enRouteTappedAt} is null or ${table.enRouteSince} is not null`,
    ),
    /**
     * Spec 206 D1/D5: **uma parada a caminho por viagem**, e é o banco que garante. Parcial sobre o não
     * nulo, então parada sem saída não entra no índice. Ele é a rede de segurança, não o caminho normal:
     * a trava das paradas serializa a leitura antes, para o toque perdedor receber `409` e não o `500`
     * de uma violação. Não existe `catch` de `23505` — numa transação abortada não haveria o que
     * executar.
     */
    uniqueIndex('trip_stops_one_en_route_per_trip_idx')
      .on(table.companyId, table.tripId)
      .where(sql`${table.enRouteSince} is not null`),
    // Trecho anterior não tem sinal: distância negativa é conta errada, não rota curta
    check(
      'trip_stops_leg_check',
      sql`(${table.distanceFromPreviousMeters} is null or ${table.distanceFromPreviousMeters} >= 0) and (${table.durationFromPreviousSeconds} is null or ${table.durationFromPreviousSeconds} >= 0)`,
    ),
  ],
)

/**
 * ADR-0023 §2: a viagem aceita a nota antes de o CT-e existir. `nfe_document_id` xor
 * `freight_calculation_id` — a viagem vincula a nota crua ou o frete já calculado sobre ela,
 * nunca os dois ao mesmo tempo pro mesmo vínculo (spec 027 § Dúvidas).
 */
export const tripDocuments = pgTable(
  'trip_documents',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    tripId: uuid('trip_id').notNull(),
    nfeDocumentId: uuid('nfe_document_id'),
    freightCalculationId: uuid('freight_calculation_id'),
    stopId: uuid('stop_id'),
    /**
     * Spec 073 RF4/CA10: de onde saiu o endereço físico — `delivery` do `<entrega>`, `recipient` do
     * `<enderDest>`. Mora no **vínculo**, nunca na parada: uma parada agrupa várias notas, e a mesma
     * chave pode ser alcançada pela entrega de uma e pelo cadastro de outra — em `trip_stops` a tela
     * mentiria na primeira parada mista. Nulo é vínculo anterior à migration, ou nota sem destino.
     */
    destinationOrigin: text('destination_origin'),
    separationStatus: text('separation_status')
      .$type<TripDocumentSeparationStatus>()
      .notNull()
      .default('pending'),
    separatedAt: timestamp('separated_at', { withTimezone: true }),
    loadedAt: timestamp('loaded_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    returnedAt: timestamp('returned_at', { withTimezone: true }),
    returnReason: text('return_reason'),
    releasedAt: timestamp('released_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_documents_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripId],
      foreignColumns: [trips.companyId, trips.id],
      name: 'trip_documents_company_trip_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.nfeDocumentId],
      foreignColumns: [nfeDocuments.companyId, nfeDocuments.id],
      name: 'trip_documents_company_nfe_document_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.freightCalculationId],
      foreignColumns: [freightCalculations.companyId, freightCalculations.id],
      name: 'trip_documents_company_freight_calculation_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    // ADR-0043 §3: a parada é derivada — apagá-la solta a nota de volta para "sem parada" em vez
    // de travar o vínculo. `restrict`, não `set null`: numa FK composta, `set null` zeraria
    // `company_id` junto com `stop_id`, e `company_id` é `not null` — a T010 achou isso tentando
    // apagar uma parada de verdade. Quem apaga a parada precisa zerar `stop_id` primeiro, no
    // mesmo `UPDATE` que solta a nota (T010, `releaseUnloadedDocuments`).
    foreignKey({
      columns: [table.companyId, table.stopId],
      foreignColumns: [tripStops.companyId, tripStops.id],
      name: 'trip_documents_company_stop_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('trip_documents_company_id_id_unique').on(table.companyId, table.id),
    index('trip_documents_company_trip_idx').on(table.companyId, table.tripId),
    index('trip_documents_company_stop_idx').on(table.companyId, table.stopId),
    // Nota/frete só vivo em uma viagem por vez — mesmo padrão de mdfe_manifest_items_live_document_unique
    uniqueIndex('trip_documents_live_nfe_document_unique')
      .on(table.companyId, table.nfeDocumentId)
      .where(sql`${table.releasedAt} is null`),
    uniqueIndex('trip_documents_live_freight_calculation_unique')
      .on(table.companyId, table.freightCalculationId)
      .where(sql`${table.releasedAt} is null`),
    check(
      'trip_documents_entity_xor_check',
      sql`(${table.nfeDocumentId} is null) <> (${table.freightCalculationId} is null)`,
    ),
    // Uma vez entregue, o vínculo trava — a nota nunca mais migra para outra viagem
    check(
      'trip_documents_delivered_locks_release_check',
      sql`${table.deliveredAt} is null or ${table.releasedAt} is null`,
    ),
    check(
      'trip_documents_separation_status_check',
      sql`${table.separationStatus} in (${raw(inList(TRIP_DOCUMENT_SEPARATION_STATUSES))})`,
    ),
    // ADR-0043 §7: motivo é obrigatório em toda nota devolvida, e só nela.
    check(
      'trip_documents_return_reason_check',
      sql`(${table.separationStatus} = 'returned') = (${table.returnReason} is not null)`,
    ),
  ],
)

/**
 * ADR-0043 §4: a transição é registrada, não inferida da coluna. `separation_status` responde
 * "onde está agora"; esta tabela responde "quem, quando e por quê". Append-only — nenhum update ou
 * delete de evento em lugar nenhum do código; a T008 escreve aqui na mesma transação em que muda
 * `trip_documents.separation_status`, e nunca escreve um evento para uma transição que não mudou
 * nada (idempotência da T008: repetir a mesma transição não duplica evento).
 *
 * Nenhuma coluna de PII: ator e documento são ids opacos, `note` é texto do operador sobre a
 * transição, nunca dado do destinatário. `test/trip-schema/events.contract.ts` tem o contrato
 * negativo que garante isso.
 */
export const tripDocumentEvents = pgTable(
  'trip_document_events',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    tripDocumentId: uuid('trip_document_id').notNull(),
    fromStatus: text('from_status').$type<TripDocumentSeparationStatus>(),
    toStatus: text('to_status').$type<TripDocumentSeparationStatus>().notNull(),
    actorUserId: uuid('actor_user_id').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    note: text(),
    /** ADR-0067 §2: quem gravou — motorista, escritório ou WhatsApp. Sem backfill: o default descreve o histórico. */
    channel: varchar('channel', { length: 16 })
      .$type<TripFieldChannel>()
      .notNull()
      .default(TRIP_FIELD_CHANNELS.driverApp),
    /** ADR-0067 §2: só quando `channel = 'office'` — o motorista em nome de quem o escritório registrou. */
    onBehalfOfDriverId: uuid('on_behalf_of_driver_id'),
    /**
     * ADR-0067 §3: `occurred_at` responde quando a transição aconteceu (pode ser retroativo); esta
     * responde quando alguém contou isso ao sistema. As duas coincidem para o motorista.
     */
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_document_events_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    // Segue o mesmo padrão de audit_logs_actor_membership_fk: o ator precisa ser membro desta
    // empresa, não só um usuário que existe em algum lugar do sistema.
    foreignKey({
      columns: [table.actorUserId, table.companyId],
      foreignColumns: [userCompanyMemberships.userId, userCompanyMemberships.companyId],
      name: 'trip_document_events_actor_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripDocumentId],
      foreignColumns: [tripDocuments.companyId, tripDocuments.id],
      name: 'trip_document_events_company_document_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    // ADR-0067 §2: FK composta — o motorista em nome de quem se registra nunca é de outra empresa.
    foreignKey({
      columns: [table.companyId, table.onBehalfOfDriverId],
      foreignColumns: [fleetDrivers.companyId, fleetDrivers.id],
      name: 'trip_document_events_company_driver_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /**
     * Spec 156 T15: o índice da chave estrangeira em nome de quem — sem ele, apagar ou renumerar um
     * motorista varre a tabela inteira. Parcial: só o canal `office` preenche a coluna.
     */
    index('trip_document_events_company_on_behalf_driver_idx')
      .on(table.companyId, table.onBehalfOfDriverId)
      .where(sql`${table.onBehalfOfDriverId} is not null`),
    index('trip_document_events_company_document_occurred_idx').on(
      table.companyId,
      table.tripDocumentId,
      table.occurredAt,
    ),
    check(
      'trip_document_events_from_status_check',
      sql`${table.fromStatus} is null or ${table.fromStatus} in (${raw(inList(TRIP_DOCUMENT_SEPARATION_STATUSES))})`,
    ),
    check(
      'trip_document_events_to_status_check',
      sql`${table.toStatus} in (${raw(inList(TRIP_DOCUMENT_SEPARATION_STATUSES))})`,
    ),
    check(
      'trip_document_events_actual_transition_check',
      sql`${table.fromStatus} is distinct from ${table.toStatus}`,
    ),
    check(
      'trip_document_events_channel_check',
      sql`${table.channel} in (${raw(inList(Object.values(TRIP_FIELD_CHANNELS)))})`,
    ),
    check(
      'trip_document_events_office_driver_check',
      sql`${table.channel} <> 'office' or ${table.onBehalfOfDriverId} is not null`,
    ),
  ],
)

/**
 * ADR-0043 §2: `dispatched` é a porta de não-retorno, e o roteiro que o motorista levou é o que se
 * cobra dele depois — não a versão que alguém editou às onze da noite. Uma linha por viagem
 * despachada, gravada na mesma transação da transição.
 *
 * **Tabela própria, não coluna em `trips`**, por um motivo de execução: `trips` sofre `UPDATE` a
 * cada transição de estado, então nunca poderia carregar o trigger append-only que torna esta
 * imutabilidade real. A tabela pode.
 *
 * O `snapshot` guarda as paradas na ordem e os ids das notas de cada uma **sem FK** — de
 * propósito. Congelar é justamente parar de acompanhar: se a parada for reconciliada ou apagada
 * depois, o documento que o motorista levou não muda junto.
 */
export const tripDispatchSnapshots = pgTable(
  'trip_dispatch_snapshots',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    tripId: uuid('trip_id').notNull(),
    snapshot: jsonb().notNull(),
    snapshotSha256: text('snapshot_sha256').notNull(),
    actorUserId: uuid('actor_user_id').notNull(),
    /** ADR-0043 §2: despachar com nota pendente acontece todo dia — mas não sem alguém assinar. */
    forced: boolean().notNull().default(false),
    forceReason: text('force_reason'),
    dispatchedAt: timestamp('dispatched_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_dispatch_snapshots_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripId],
      foreignColumns: [trips.companyId, trips.id],
      name: 'trip_dispatch_snapshots_company_trip_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.actorUserId, table.companyId],
      foreignColumns: [userCompanyMemberships.userId, userCompanyMemberships.companyId],
      name: 'trip_dispatch_snapshots_actor_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('trip_dispatch_snapshots_company_id_id_unique').on(table.companyId, table.id),
    // `dispatched` é irreversível, então despacho é um evento único por viagem.
    unique('trip_dispatch_snapshots_company_trip_unique').on(table.companyId, table.tripId),
    check('trip_dispatch_snapshots_sha256_check', sql`${table.snapshotSha256} ~ '^[0-9a-f]{64}$'`),
    // Mesmo par coerente do motivo de retorno: forçado exige motivo, e motivo exige forçado.
    check(
      'trip_dispatch_snapshots_force_reason_check',
      sql`${table.forced} = (${table.forceReason} is not null)`,
    ),
    check(
      'trip_dispatch_snapshots_stops_shape_check',
      sql`jsonb_typeof(${table.snapshot} -> 'stops') = 'array'`,
    ),
  ],
)

/**
 * ADR-0043 §3 (D9): o endereço de entrega pode ser sobrescrito, mas não é campo — é ação, e a
 * ação vira histórico aqui, nunca estado. Duas identidades distintas por design: `requestedBy`
 * (texto livre — o cliente que ligou, o vendedor, quase nunca é usuário do sistema) é quem pediu
 * o desvio; `actorUserId` (membership, mesmo padrão de `trip_document_events`) é quem executou no
 * sistema. Sem a primeira, "quem mandou entregar ali?" vira pergunta sem resposta quando a entrega
 * dá errado no endereço novo — é a informação que some primeiro.
 *
 * Guarda o par de endereços (anterior/novo) como os mesmos componentes de `StopAddressComponents`
 * — é exatamente o que `buildStopAddressKey` consome para reconciliar a parada — mais um rótulo
 * legível de cada lado para a tela não precisar recalcular nada para exibir o histórico.
 */
export const deliveryAddressOverrides = pgTable(
  'delivery_address_overrides',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    tripDocumentId: uuid('trip_document_id').notNull(),
    requestedBy: text('requested_by').notNull(),
    actorUserId: uuid('actor_user_id').notNull(),
    reason: text().notNull(),
    previousPostalCode: text('previous_postal_code'),
    previousNumber: text('previous_number'),
    previousCityCode: text('previous_city_code'),
    previousLabel: text('previous_label').notNull(),
    newPostalCode: text('new_postal_code'),
    newNumber: text('new_number'),
    newCityCode: text('new_city_code'),
    newLabel: text('new_label').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'delivery_address_overrides_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripDocumentId],
      foreignColumns: [tripDocuments.companyId, tripDocuments.id],
      name: 'delivery_address_overrides_company_document_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.actorUserId, table.companyId],
      foreignColumns: [userCompanyMemberships.userId, userCompanyMemberships.companyId],
      name: 'delivery_address_overrides_actor_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    index('delivery_address_overrides_company_document_idx').on(
      table.companyId,
      table.tripDocumentId,
    ),
    check('delivery_address_overrides_requested_by_check', sql`length(${table.requestedBy}) > 0`),
    check('delivery_address_overrides_reason_check', sql`length(${table.reason}) > 0`),
  ],
)

/**
 * ADR-0045 §3: **onde estava quando confirmou**, e nunca "onde está agora". A coordenada mora presa
 * ao evento de entrega, e não existe tabela de posição do motorista — essa ausência é a decisão, não
 * uma etapa futura.
 *
 * Anulável em toda coordenada porque a recusa não bloqueia (§3.1): GPS desligado, sem sinal no
 * galpão ou permissão negada confirmam a entrega do mesmo jeito. Produto que exige coordenada é
 * produto que o motorista contorna anotando no papel, e aí não sobra dado nenhum.
 *
 * É desta tabela que sai o tempo real de atendimento por parada — a medição que a 058 lê hoje de
 * colunas que ninguém escrevia, e que a 060 vai ler depois.
 */
/**
 * Spec 206 D1/D18 (ADR-0088 §1/§2b): `departed` é a saída **para** a parada, e `departure_cancelled`
 * desfaz a saída sem apagar nada — o `departed` fica, e é ele que explica ao escritório a mudança de
 * destino. Grafia `cancelled` com dois `l`, a do repositório. Os dois entram na **mesma** migration:
 * recriar o CHECK duas vezes seria trabalho e risco de graça.
 */
export const TRIP_STOP_EVENT_KINDS = [
  'arrived',
  'delivered',
  'returned',
  'occurrence',
  'departed',
  'departure_cancelled',
] as const
export type TripStopEventKind = (typeof TRIP_STOP_EVENT_KINDS)[number]

export const tripStopEvents = pgTable(
  'trip_stop_events',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    stopId: uuid('stop_id').notNull(),
    /** Chegada é da parada; entrega e retorno são de uma nota. */
    tripDocumentId: uuid('trip_document_id'),
    kind: text().notNull().$type<TripStopEventKind>(),
    latitude: numeric({ precision: 10, scale: 7 }),
    longitude: numeric({ precision: 10, scale: 7 }),
    /**
     * O raio que o aparelho declarou. Precisão de 5 km é gravada **com** o número, nunca descartada:
     * galpão de laje é o caso normal, não o suspeito, e o escritório vê o raio ao lado do pino.
     */
    accuracyMeters: numeric('accuracy_meters', { precision: 10, scale: 2 }),
    /** A hora do aparelho quando a posição foi lida — não a hora em que o evento chegou ao servidor. */
    capturedAt: timestamp('captured_at', { withTimezone: true }),
    /**
     * ADR-0081 §2 / spec 196 D2: por que a coordenada não veio. `null` é **não se aplica** — e o
     * histórico sem ponto fica `null` de propósito: o banco não sabe se o GPS falhou ou se o app
     * daquela época nem pedia posição, e `unavailable` ali diria "falhou" sobre um toque que nunca
     * tentou ler.
     */
    locationState: varchar('location_state', { length: 16 }).$type<EventLocationState>(),
    /**
     * Spec 206 D3 (ADR-0088 §4): a hora do aparelho **no toque**, que não é a do `captured_at` (leitura
     * do GPS, que pode nem existir) nem a do servidor. É ela que ordena a fila: o item recusado não é
     * descartado, o reenvio manual chega fora de ordem, e sem o `tapped_at` um toque velho marcaria a
     * parada errada. Anulável: todo evento anterior a esta spec não tem.
     *
     * Spec 234 D2: `arrived`/`delivered`/`returned` também a gravam quando o app manda — crua, mesmo
     * quando a correção é descartada. Quem vale como hora do evento é `occurred_at`, nunca esta.
     */
    tappedAt: timestamp('tapped_at', { withTimezone: true }),
    /**
     * Spec 234 D3: `tapped_at + clock_offset_ms`, gravada **só** quando `resolveOccurredAt` aceitou a
     * correção — a decisão fica no banco, e uma correção descartada (futuro, mais de 30 dias) nunca
     * volta a valer numa leitura em SQL. Não é o `created_at` que o escritório sobrescreve (ADR-0067
     * §3). O momento da entrega da nota e da pontualidade é `deliveredMomentSql`. Sem backfill.
     */
    occurredAt: timestamp('occurred_at', { withTimezone: true }),
    /**
     * Spec 234 D3: o desvio aplicado em `occurred_at` (servidor − aparelho), para auditoria. `bigint`:
     * o desvio não tem teto no esquema (qualquer inteiro seguro é aceito; `resolveOccurredAt` descarta o
     * absurdo), e `integer` estoura em ±24,8 dias (`22003` derrubaria o toque).
     */
    clockOffsetMs: bigint('clock_offset_ms', { mode: 'number' }),
    actorUserId: uuid('actor_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** ADR-0067 §2: quem gravou. Sem backfill: o default descreve o histórico. */
    channel: varchar('channel', { length: 16 })
      .$type<TripFieldChannel>()
      .notNull()
      .default(TRIP_FIELD_CHANNELS.driverApp),
    /** ADR-0067 §2: só quando `channel = 'office'` — o motorista em nome de quem se registrou. */
    onBehalfOfDriverId: uuid('on_behalf_of_driver_id'),
    /**
     * Spec 159 T11: o cadastro de motorista que reportou pelo app ou pelo WhatsApp, gravado no
     * evento. A nota do motorista deixa de depender do vínculo atual (`actor_user_id` →
     * membership → `fleet_drivers.membership_id`): desligar o acesso ao app não apaga o histórico
     * dele. Evento anterior a esta coluna segue resolvido pelo vínculo.
     */
    reportedByDriverId: uuid('reported_by_driver_id'),
    /**
     * Spec 205 D1: a baixa (`delivered`/`returned`) veio pelo "Registrar entrega depois" da app do
     * motorista. A foto obrigatória dessa entrega é `late` (`classifyProofPunctuality`); a devolução
     * só grava o fato — a nota não a lê (D3). Sem backfill: o default descreve o histórico.
     */
    lateRegistration: boolean('late_registration').notNull().default(false),
    /**
     * ADR-0067 §3: hoje `created_at` faz os dois papéis (quando aconteceu e quando foi gravado). A
     * baixa retroativa do escritório muda `created_at` para a hora da entrega e grava aqui a hora
     * real do registro.
     */
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * ADR-0113 §1: a etapa que o motorista pulou, gravada junto do evento pedido. Fica fora do tempo de
     * serviço, da permanência e do deslocamento. Sem backfill: o default descreve o histórico.
     */
    recordedTogether: boolean('recorded_together').notNull().default(false),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_stop_events_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.stopId],
      foreignColumns: [tripStops.companyId, tripStops.id],
      name: 'trip_stop_events_company_stop_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripDocumentId],
      foreignColumns: [tripDocuments.companyId, tripDocuments.id],
      name: 'trip_stop_events_company_document_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.actorUserId, table.companyId],
      foreignColumns: [userCompanyMemberships.userId, userCompanyMemberships.companyId],
      name: 'trip_stop_events_actor_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.onBehalfOfDriverId],
      foreignColumns: [fleetDrivers.companyId, fleetDrivers.id],
      name: 'trip_stop_events_company_driver_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /**
     * Spec 156 T15: o índice da chave estrangeira em nome de quem — sem ele, apagar ou renumerar um
     * motorista varre a tabela inteira. Parcial: só o canal `office` preenche a coluna.
     */
    index('trip_stop_events_company_on_behalf_driver_idx')
      .on(table.companyId, table.onBehalfOfDriverId)
      .where(sql`${table.onBehalfOfDriverId} is not null`),
    foreignKey({
      columns: [table.companyId, table.reportedByDriverId],
      foreignColumns: [fleetDrivers.companyId, fleetDrivers.id],
      name: 'trip_stop_events_company_reported_by_driver_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('trip_stop_events_company_id_id_unique').on(table.companyId, table.id),
    index('trip_stop_events_company_stop_created_at_idx').on(
      table.companyId,
      table.stopId,
      table.createdAt,
    ),
    /**
     * Spec 159 T7: a nota do motorista lê as entregas dos últimos 90 dias pela hora da entrega
     * (`captured_at ?? recorded_at`). Sem ele, o `EXPLAIN` varria todo evento da empresa, de todo
     * tipo e de todo o histórico, para descartar 88% no filtro.
     */
    index('trip_stop_events_company_delivered_at_idx')
      .on(table.companyId, sql`coalesce(${table.capturedAt}, ${table.recordedAt})`)
      .where(sql`${table.kind} = 'delivered'`),
    /**
     * Spec 234 D3 (risco 3 da T1.5): o mesmo índice para o momento da entrega com a hora corrigida,
     * montado pela própria `deliveredMomentSql` — expressão diferente da consulta deixa o índice de
     * fora. O anterior fica só para o rollback (a API velha precisa dele) e deve ser dropado numa
     * migration futura, depois de a API estabilizar; a leitura de `arrived` do relatório de campo não
     * é atendida por ele (o predicado só cobre `delivered`).
     */
    index('trip_stop_events_company_delivered_moment_idx')
      .on(table.companyId, deliveredMomentSql(table))
      .where(sql`${table.kind} = 'delivered'`),
    /** O expurgo dos 90 dias varre por data e apaga só a coordenada; sem este índice ele varre tudo. */
    index('trip_stop_events_located_created_at_idx')
      .on(table.createdAt)
      .where(sql`${table.latitude} is not null`),
    buildEventLocationCompanyIndex({
      companyId: table.companyId,
      latitude: table.latitude,
      tableName: 'trip_stop_events',
      timeColumn: table.createdAt,
    }),
    check(
      'trip_stop_events_kind_check',
      sql`${table.kind} in (${raw(inList(TRIP_STOP_EVENT_KINDS))})`,
    ),
    check(
      'trip_stop_events_coordinates_check',
      sql`(${table.latitude} is null) = (${table.longitude} is null)`,
    ),
    check(
      'trip_stop_events_latitude_range_check',
      sql`${table.latitude} is null or ${table.latitude} between -90 and 90`,
    ),
    check(
      'trip_stop_events_longitude_range_check',
      sql`${table.longitude} is null or ${table.longitude} between -180 and 180`,
    ),
    /** Coordenada sem precisão e precisão sem coordenada são as duas metades de um dado que mente. */
    check(
      'trip_stop_events_accuracy_check',
      sql`${table.accuracyMeters} is null or ${table.latitude} is not null`,
    ),
    check(
      'trip_stop_events_location_state_check',
      sql`${table.locationState} is null or ${table.locationState} in (${raw(inList(Object.values(EVENT_LOCATION_STATES)))})`,
    ),
    /**
     * ADR-0081 §2: `captured` e a coordenada são a mesma afirmação — uma sem a outra é dado que mente.
     *
     * ⚠️ `is not distinct from`, e não `=`. CHECK que avalia `NULL` **passa** em Postgres, então as
     * duas formas intuitivas deixam entrar justamente a linha que este CHECK existe para barrar:
     * `location_state is null or (...)` curto-circuita, e `(location_state = 'captured') = (...)`
     * devolve `NULL` quando o estado é nulo. Só a comparação null-safe amarra os dois lados.
     */
    check(
      'trip_stop_events_location_state_consistency_check',
      sql`(${table.locationState} is not distinct from 'captured') = (${table.latitude} is not null)`,
    ),
    check(
      'trip_stop_events_channel_check',
      sql`${table.channel} in (${raw(inList(Object.values(TRIP_FIELD_CHANNELS)))})`,
    ),
    check(
      'trip_stop_events_office_driver_check',
      sql`${table.channel} <> 'office' or ${table.onBehalfOfDriverId} is not null`,
    ),
  ],
)

/**
 * ADR-0045 §6: o problema que hoje volta por WhatsApp e morre lá.
 *
 * **Não pede decisão** — não há coluna de valor, de custo nem de culpa, e isso é proposital: o
 * motorista descreve o que viu, e quem decide é o escritório com a 060 na mão. Uma coluna de valor
 * aqui viraria, na primeira semana, o motorista negociando taxa na porta do cliente.
 *
 * **É independente da entrega**: `trip_document_id` é anulável e nada liga a ocorrência ao desfecho
 * da nota. Ele esperou duas horas *e* entregou — os dois fatos convivem.
 */
/**
 * ⚠️ **Só o que é da parada.** Três valores saíram em 2026-09-03 porque pertenciam a outro eixo:
 * `damaged_goods` e `address_not_found` são da **nota** — e já são motivo de devolução —, e
 * `customer_closed` era `establishment_closed` com outro nome. O motorista via duas portas para o
 * mesmo fato e escolhia uma; o escritório reconciliava depois.
 *
 * Medido antes de encolher: `trip_stop_occurrences` tinha **zero linhas** nos dois ambientes, e
 * produção tinha **zero viagens**. Sem dado para migrar, o CHECK encolheu junto — conviver com
 * valor que a tela não oferece seria deixar a porta fechada por fora e aberta por dentro.
 */
/** Spec 317 (E11): quem pagou a cobrança no recebimento. */
export const STOP_OCCURRENCE_PAID_BY = ['driver', 'company'] as const
export type StopOccurrencePaidBy = (typeof STOP_OCCURRENCE_PAID_BY)[number]

export const TRIP_STOP_OCCURRENCE_KINDS = [
  'unexpected_charge',
  'long_wait',
  'dock_closed',
  'appointment_required',
  'other',
] as const
export type TripStopOccurrenceKind = (typeof TRIP_STOP_OCCURRENCE_KINDS)[number]

export const tripStopOccurrences = pgTable(
  'trip_stop_occurrences',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    stopId: uuid('stop_id').notNull(),
    tripDocumentId: uuid('trip_document_id'),
    /**
     * ⚠️ **Permanece como registro histórico** (spec 218 RF-B5) mesmo depois de `occurrenceTypeId`
     * existir — é o valor que a migration usou para o backfill, e nada além dele lê `kind` hoje.
     */
    kind: text().notNull().$type<TripStopOccurrenceKind>(),
    /**
     * Spec 218 RF-B5: o tipo do catálogo (`flow: 'stop'`) que corresponde a este `kind` — nulo só
     * quando o backfill da migration não achou o tipo correspondente na empresa (não deveria
     * acontecer, a migration semeia os cinco para toda empresa). A leitura histórica cai para
     * `kind` quando `occurrence_type_id` for nulo, nunca falha.
     */
    occurrenceTypeId: uuid('occurrence_type_id'),
    /** Curta de propósito: é relato de campo digitado com uma mão, não formulário. */
    description: text().notNull().default(''),
    /**
     * ADR-0057 §2 e §3: a distância entre onde o motorista estava e a parada, em metros inteiros.
     *
     * `null` é **não aferida**, e é um estado, não um erro: parada sem coordenada (latitude e
     * longitude são nulas no contrato de hoje) ou posição que nunca fixou. O escritório vê que a
     * distância não pôde ser medida, em vez de ver uma distância inventada.
     *
     * Longe **não impede**: acima do raio a tela avisa, grava e deixa seguir. Quem decide se a
     * distância invalida o relato é quem tem o contrato (ADR-0045 §6.1).
     */
    reportedDistanceMeters: integer('reported_distance_meters'),
    attachmentObjectId: uuid('attachment_object_id'),
    /**
     * Spec 246 (RF9, D-d): a assinatura, ao lado da foto, nunca como linha de anexo. Na parada a
     * coluna existe só para não pedir segunda migration — sem escritor nem leitor nesta spec.
     */
    signatureObjectId: uuid('signature_object_id'),
    /**
     * Spec 317 (E3): o valor pago na cobrança no recebimento, o **total** (soma das linhas de cobrança, calculada
     * no servidor). Dinheiro em `numeric`, nunca float; `0` é valor. Nulo nos tipos que não pedem valor.
     */
    declaredAmount: numeric('declared_amount', { precision: 14, scale: 4 }),
    /** Spec 317 (E11): quem pagou — `driver` ou `company`. Nulo nos tipos que não perguntam. */
    paidBy: varchar('paid_by', { length: 16 }).$type<StopOccurrencePaidBy>(),
    /**
     * Spec 317 (E11): o PIX do motorista, obrigatório com `paid_by = 'driver'`. ⚠️ Dado financeiro: só a quem
     * tem `trip.financials`, nunca em e-mail, log ou resposta ao app de outro motorista.
     */
    driverPixKey: text('driver_pix_key'),
    driverPixKeyType: text('driver_pix_key_type').$type<PixKeyType>(),
    /**
     * Spec 317 (E13): o comprovante do PIX que o atendente envia ao motorista ao concluir — opcional, concluir
     * nunca é bloqueado. O sistema não executa o PIX.
     */
    driverPayoutReceiptObjectId: uuid('driver_payout_receipt_object_id'),
    driverPayoutSentAt: timestamp('driver_payout_sent_at', { withTimezone: true }),
    driverPayoutSentByUserId: uuid('driver_payout_sent_by_user_id'),
    actorUserId: uuid('actor_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * ADR-0067 §2: quem gravou. Sem backfill: o default descreve o histórico.
     *
     * ⚠️ Sem `recorded_at` própria: a ocorrência não tem uma hora "de acontecimento" separada da
     * hora de registro (D4 só trata a hora da entrega) — `created_at` já é exatamente quando foi
     * contada ao sistema, para os três canais.
     */
    channel: varchar('channel', { length: 16 })
      .$type<TripFieldChannel>()
      .notNull()
      .default(TRIP_FIELD_CHANNELS.driverApp),
    /** ADR-0067 §2: só quando `channel = 'office'` — o motorista em nome de quem se registrou. */
    onBehalfOfDriverId: uuid('on_behalf_of_driver_id'),
    /** Spec 196 D2 / `plan.md` §Dados: as cinco colunas de posição do evento. */
    ...buildEventLocationColumns(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_stop_occurrences_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.stopId],
      foreignColumns: [tripStops.companyId, tripStops.id],
      name: 'trip_stop_occurrences_company_stop_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripDocumentId],
      foreignColumns: [tripDocuments.companyId, tripDocuments.id],
      name: 'trip_stop_occurrences_company_document_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.attachmentObjectId],
      foreignColumns: [storedObjects.companyId, storedObjects.id],
      name: 'trip_stop_occurrences_company_object_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.signatureObjectId],
      foreignColumns: [storedObjects.companyId, storedObjects.id],
      name: 'trip_stop_occurrences_company_signature_object_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.driverPayoutReceiptObjectId],
      foreignColumns: [storedObjects.companyId, storedObjects.id],
      name: 'trip_stop_occurrences_company_payout_receipt_object_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.driverPayoutSentByUserId, table.companyId],
      foreignColumns: [userCompanyMemberships.userId, userCompanyMemberships.companyId],
      name: 'trip_stop_occurrences_payout_sender_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /** Spec 218 RF-B5: nulável — dado gravado antes da migration converge pelo backfill. */
    foreignKey({
      columns: [table.companyId, table.occurrenceTypeId],
      foreignColumns: [companyOccurrenceTypes.companyId, companyOccurrenceTypes.id],
      name: 'trip_stop_occurrences_company_occurrence_type_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.actorUserId, table.companyId],
      foreignColumns: [userCompanyMemberships.userId, userCompanyMemberships.companyId],
      name: 'trip_stop_occurrences_actor_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.onBehalfOfDriverId],
      foreignColumns: [fleetDrivers.companyId, fleetDrivers.id],
      name: 'trip_stop_occurrences_company_driver_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /**
     * Spec 156 T15: o índice da chave estrangeira em nome de quem — sem ele, apagar ou renumerar um
     * motorista varre a tabela inteira. Parcial: só o canal `office` preenche a coluna.
     */
    index('trip_stop_occurrences_company_on_behalf_driver_idx')
      .on(table.companyId, table.onBehalfOfDriverId)
      .where(sql`${table.onBehalfOfDriverId} is not null`),
    unique('trip_stop_occurrences_company_id_id_unique').on(table.companyId, table.id),
    index('trip_stop_occurrences_company_stop_created_at_idx').on(
      table.companyId,
      table.stopId,
      table.createdAt,
    ),
    /* Distância negativa é leitura corrompida; zero é legítimo — é o motorista na porta. */
    check(
      'trip_stop_occurrences_distance_check',
      sql`${table.reportedDistanceMeters} is null or ${table.reportedDistanceMeters} >= 0`,
    ),
    check(
      'trip_stop_occurrences_declared_amount_check',
      sql`${table.declaredAmount} is null or ${table.declaredAmount} >= 0`,
    ),
    check(
      'trip_stop_occurrences_paid_by_check',
      sql`${table.paidBy} is null or ${table.paidBy} in (${raw(inList(STOP_OCCURRENCE_PAID_BY))})`,
    ),
    /** Spec 317 (E11): quem pagou foi o motorista, o PIX dele é obrigatório (chave e tipo). */
    check(
      'trip_stop_occurrences_driver_pix_check',
      sql`(${table.paidBy} is distinct from 'driver' or (${table.driverPixKey} is not null and length(btrim(${table.driverPixKey})) > 0 and ${table.driverPixKeyType} is not null)) and (${table.driverPixKeyType} is null or ${table.driverPixKeyType} in (${raw(inList(PIX_KEY_TYPES))})) and (${table.driverPixKey} is null or length(${table.driverPixKey}) <= ${raw(String(PIX_KEY_MAX_LENGTH))})`,
    ),
    /** Spec 317 (E13): o comprovante enviado carrega quando e por quem. */
    check(
      'trip_stop_occurrences_driver_payout_check',
      sql`${table.driverPayoutReceiptObjectId} is null or (${table.driverPayoutSentAt} is not null and ${table.driverPayoutSentByUserId} is not null)`,
    ),
    check(
      'trip_stop_occurrences_kind_check',
      sql`${table.kind} in (${raw(inList(TRIP_STOP_OCCURRENCE_KINDS))})`,
    ),
    check(
      'trip_stop_occurrences_channel_check',
      sql`${table.channel} in (${raw(inList(Object.values(TRIP_FIELD_CHANNELS)))})`,
    ),
    check(
      'trip_stop_occurrences_office_driver_check',
      sql`${table.channel} <> 'office' or ${table.onBehalfOfDriverId} is not null`,
    ),
    ...buildEventLocationChecks({
      columns: table,
      coordinateChannels: EVENT_LOCATION_COORDINATE_CHANNELS,
      statefulChannels: EVENT_LOCATION_STATEFUL_CHANNELS,
      tableName: 'trip_stop_occurrences',
    }),
    buildEventLocationIndex({
      latitude: table.latitude,
      tableName: 'trip_stop_occurrences',
      timeColumn: table.createdAt,
    }),
    buildEventLocationCompanyIndex({
      companyId: table.companyId,
      latitude: table.latitude,
      tableName: 'trip_stop_occurrences',
      timeColumn: table.createdAt,
    }),
  ],
)

/**
 * Spec 317 (E1): as "vagas de foto" do tipo de ocorrência — cada uma com rótulo próprio. O motorista tira uma foto
 * por vaga, e as `required` travam o envio. Mecanismo genérico; só a cobrança no recebimento as usa, e o editor
 * de tipos não as edita nesta spec (nascem pela migration).
 */
export const companyOccurrenceTypePhotoSlots = pgTable(
  'company_occurrence_type_photo_slots',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    occurrenceTypeId: uuid('occurrence_type_id').notNull(),
    /** Chave estável (`charge_sign`, `payment_receipt`); o rótulo é o texto que o motorista lê. */
    slotKey: varchar('slot_key', { length: 48 }).notNull(),
    label: text().notNull(),
    required: boolean().notNull().default(true),
    position: smallint().notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'company_occurrence_type_photo_slots_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.occurrenceTypeId],
      foreignColumns: [companyOccurrenceTypes.companyId, companyOccurrenceTypes.id],
      name: 'company_occurrence_type_photo_slots_company_type_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    unique('company_occurrence_type_photo_slots_key_unique').on(
      table.companyId,
      table.occurrenceTypeId,
      table.slotKey,
    ),
    check(
      'company_occurrence_type_photo_slots_key_check',
      sql`${table.slotKey} ~ '^[a-z][a-z0-9_]{0,47}$'`,
    ),
    check(
      'company_occurrence_type_photo_slots_label_check',
      sql`length(btrim(${table.label})) > 0`,
    ),
    check('company_occurrence_type_photo_slots_position_check', sql`${table.position} >= 0`),
  ],
)

/**
 * Spec 317 (E2): a foto de cada vaga do registro da parada — uma linha por vaga. `attachment_object_id` da
 * ocorrência continua guardando a foto da placa (compatibilidade); o resto da leitura passa por aqui.
 */
export const tripStopOccurrencePhotos = pgTable(
  'trip_stop_occurrence_photos',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    stopOccurrenceId: uuid('stop_occurrence_id').notNull(),
    slotKey: varchar('slot_key', { length: 48 }).notNull(),
    objectId: uuid('object_id').notNull(),
    position: smallint().notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_stop_occurrence_photos_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.stopOccurrenceId],
      foreignColumns: [tripStopOccurrences.companyId, tripStopOccurrences.id],
      name: 'trip_stop_occurrence_photos_company_occurrence_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.objectId],
      foreignColumns: [storedObjects.companyId, storedObjects.id],
      name: 'trip_stop_occurrence_photos_company_object_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /** Uma foto por vaga por ocorrência: o reenvio da fila não duplica. */
    unique('trip_stop_occurrence_photos_slot_unique').on(
      table.companyId,
      table.stopOccurrenceId,
      table.slotKey,
    ),
    index('trip_stop_occurrence_photos_object_idx').on(table.companyId, table.objectId),
    check(
      'trip_stop_occurrence_photos_key_check',
      sql`${table.slotKey} ~ '^[a-z][a-z0-9_]{0,47}$'`,
    ),
    check('trip_stop_occurrence_photos_position_check', sql`${table.position} >= 0`),
  ],
)

/**
 * ADR-0045 §5: a idempotência mora **no servidor**, não no cliente.
 *
 * A fila offline reenvia, e dois celulares logados no mesmo motorista mandam a mesma coisa duas
 * vezes. Quem decide que é a mesma confirmação é esta tabela, no padrão `*_processed_messages` dos
 * workers: a chave vem do aparelho, e a resposta guardada volta igual no reenvio.
 *
 * `result_id` é o que foi criado da primeira vez — evento ou ocorrência —, para o reenvio devolver o
 * mesmo recurso em vez de um segundo.
 */
export const tripFieldReports = pgTable(
  'trip_field_reports',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    /** A rota que consumiu a chave: a mesma chave em ações diferentes é erro do cliente, não repetição. */
    operation: text().notNull(),
    resultId: uuid('result_id'),
    /**
     * Spec 206 M3 (ADR-0088 §1): o desfecho do toque, e não só o id do que ele criou. Toque sem efeito
     * não grava evento, mas **liquida a chave** com `false` — é isso que faz o reenvio repetir
     * `changed: false` em vez de decidir de novo sobre um estado que já mudou. Anulável: toda linha
     * anterior a esta spec não tem desfecho registrado.
     */
    resultChanged: boolean('result_changed'),
    actorUserId: uuid('actor_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * ADR-0067 §2: quem gravou. Sem backfill: o default descreve o histórico.
     *
     * ⚠️ Sem `recorded_at` própria: esta linha só existe para a chave de idempotência, e
     * `created_at` já é exatamente quando a chave foi reservada — não há "hora do fato" distinta.
     */
    channel: varchar('channel', { length: 16 })
      .$type<TripFieldChannel>()
      .notNull()
      .default(TRIP_FIELD_CHANNELS.driverApp),
    /** ADR-0067 §2: só quando `channel = 'office'` — o motorista em nome de quem se registrou. */
    onBehalfOfDriverId: uuid('on_behalf_of_driver_id'),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_field_reports_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.actorUserId, table.companyId],
      foreignColumns: [userCompanyMemberships.userId, userCompanyMemberships.companyId],
      name: 'trip_field_reports_actor_membership_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.onBehalfOfDriverId],
      foreignColumns: [fleetDrivers.companyId, fleetDrivers.id],
      name: 'trip_field_reports_company_driver_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /**
     * Spec 156 T15: o índice da chave estrangeira em nome de quem — sem ele, apagar ou renumerar um
     * motorista varre a tabela inteira. Parcial: só o canal `office` preenche a coluna.
     */
    index('trip_field_reports_company_on_behalf_driver_idx')
      .on(table.companyId, table.onBehalfOfDriverId)
      .where(sql`${table.onBehalfOfDriverId} is not null`),
    unique('trip_field_reports_company_key_unique').on(table.companyId, table.idempotencyKey),
    check('trip_field_reports_key_check', sql`length(${table.idempotencyKey}) > 0`),
    check('trip_field_reports_operation_check', sql`length(${table.operation}) > 0`),
    check(
      'trip_field_reports_channel_check',
      sql`${table.channel} in (${raw(inList(Object.values(TRIP_FIELD_CHANNELS)))})`,
    ),
    check(
      'trip_field_reports_office_driver_check',
      sql`${table.channel} <> 'office' or ${table.onBehalfOfDriverId} is not null`,
    ),
  ],
)

/**
 * ADR-0045 §7: o comprovante da entrega — foto do canhoto e/ou assinatura colhida na tela. Duas
 * linhas por entrega no caso comum, e por isso tabela em vez de coluna.
 *
 * **A assinatura colhe traço e nome do recebedor, e nunca CPF.** Puxar CPF de recebedor para dentro
 * do sistema por causa de um comprovante é dado pessoal novo, com criptografia em repouso, retenção
 * e trilha próprias — desproporcional ao ganho, porque quando a disputa acontece é o canhoto em
 * papel que a resolve. Não há coluna para ele aqui, e essa ausência é a decisão.
 */
/**
 * Spec 184: `cargo` é a foto da mercadoria, separada do canhoto (`photo`). Ao contrário dos outros
 * dois, ela **soma** — por isso fica de fora da unicidade por entrega e tipo, logo abaixo.
 */
export const TRIP_DELIVERY_PROOF_KINDS = ['photo', 'signature', 'cargo'] as const
export const TRIP_DELIVERY_PROOF_CARGO_KIND = 'cargo'
/** Spec 220 RF24: o canhoto é o único tipo que recebe veredito — os CHECKs abaixo o repetem. */
export const TRIP_DELIVERY_PROOF_CANHOTO_KIND = 'photo'
export type TripDeliveryProofKind = (typeof TRIP_DELIVERY_PROOF_KINDS)[number]

/**
 * Spec 220 RF24: o estado da conferência do canhoto. `not_applicable` é o padrão de fábrica e
 * cobre toda linha existente — decisão do usuário na T6.1, com a medição por trás: em 21/09 a
 * produção não tinha **nenhum** objeto de `delivery_proof`, então o conjunto a preencher é vazio.
 * É também o único estado possível em `signature` e `cargo`, que não se conferem.
 */
export const TRIP_DELIVERY_PROOF_CANHOTO_REVIEWS = [
  'not_applicable',
  'pending',
  'approved',
  'rejected',
] as const
export type TripDeliveryProofCanhotoReview = (typeof TRIP_DELIVERY_PROOF_CANHOTO_REVIEWS)[number]
export const TRIP_DELIVERY_PROOF_CANHOTO_REJECTED_REVIEW = 'rejected'

/**
 * Spec 265 RF6: o tratamento do arquivo do comprovante enviado sem redução no aparelho. Coluna
 * anulável: `null` é "nada a tratar" e a leitura o publica como `ready`.
 */
export const TRIP_DELIVERY_PROOF_PROCESSING_STATES = [
  'received',
  'processing',
  'ready',
  'processing_failed',
] as const
export type TripDeliveryProofProcessingState =
  (typeof TRIP_DELIVERY_PROOF_PROCESSING_STATES)[number]

/**
 * Spec 220 RF26/RF27: **quem decidiu**, não como o número foi lido — o outro eixo é
 * `TRIP_DELIVERY_PROOF_CANHOTO_READ_SOURCES`. Fundir os dois quebra os CHECKs: aprovação
 * `manual` tem ator e `automatic` não tem nenhum, e uma recusa (sempre manual) ainda pode
 * carregar um número que o OCR leu.
 */
export const TRIP_DELIVERY_PROOF_CANHOTO_REVIEW_ORIGINS = ['automatic', 'manual'] as const
export type TripDeliveryProofCanhotoReviewOrigin =
  (typeof TRIP_DELIVERY_PROOF_CANHOTO_REVIEW_ORIGINS)[number]

/** Spec 220 RF28: lista fechada; só `other` admite (e exige) o texto livre. */
export const TRIP_DELIVERY_PROOF_CANHOTO_REVIEW_REASONS = [
  'illegible',
  'wrong_document',
  'missing_signature',
  'other',
] as const
export type TripDeliveryProofCanhotoReviewReason =
  (typeof TRIP_DELIVERY_PROOF_CANHOTO_REVIEW_REASONS)[number]
export const TRIP_DELIVERY_PROOF_CANHOTO_REVIEW_OTHER_REASON = 'other'

/**
 * Spec 220 RF25/RF26: **como** o número foi lido. `manual` não entra: nesta spec ninguém digita
 * número — o operador aprova ou recusa o que a leitura trouxe, e isso é `review_origin`.
 */
export const TRIP_DELIVERY_PROOF_CANHOTO_READ_SOURCES = ['barcode', 'ocr'] as const
export type TripDeliveryProofCanhotoReadSource =
  (typeof TRIP_DELIVERY_PROOF_CANHOTO_READ_SOURCES)[number]
export const TRIP_DELIVERY_PROOF_CANHOTO_BARCODE_READ_SOURCE = 'barcode'
/** Spec 344 D5: o Nº/Série impresso lido por OCR — pelo robô, só sugere (nunca aprova). */
export const TRIP_DELIVERY_PROOF_CANHOTO_OCR_READ_SOURCE = 'ocr'
export const TRIP_DELIVERY_PROOF_CANHOTO_MANUAL_REVIEW_ORIGIN = 'manual'

/**
 * ADR-0070 §2: os vereditos que uma foto de entrega pode receber. Duplicado do
 * `PROOF_PUNCTUALITY` de `trips/domain/delivery-proof-punctuality.policy.ts`, pelo mesmo motivo do
 * `TRIP_FIELD_CHANNELS` acima — importar `trips/domain` daqui puxaria a árvore do módulo para dentro
 * do fechamento de imports do pre-deploy (`test/database-migration/pre-deploy.contract.ts`).
 */
export const TRIP_DELIVERY_PROOF_PUNCTUALITIES = [
  'not_required',
  'on_time',
  'late',
  'away',
  'late_and_away',
] as const
export type TripDeliveryProofPunctuality = (typeof TRIP_DELIVERY_PROOF_PUNCTUALITIES)[number]

/**
 * Spec 193 D1 (ADR-0079 Parte A): quem recebeu, em relação ao destinatário — lista fechada, nesta
 * ordem (é a ordem do seletor). Mora aqui, e não em `trips/domain`, pelo mesmo motivo de
 * `TRIP_DELIVERY_PROOF_PUNCTUALITIES`: o fechamento de imports do pre-deploy.
 */
export const RECEIVED_BY_OPTIONS = [
  'recipient',
  'spouse',
  'child',
  'parent',
  'sibling',
  'other_relative',
  'neighbor',
  'doorman',
  'employee',
  'other',
] as const
export type ReceivedBy = (typeof RECEIVED_BY_OPTIONS)[number]

/**
 * Spec 193 D1/D2: estes pedem o detalhe. A falta **não** vira CHECK nem recusa — o motorista grava
 * sem, e a tela marca a pendência (C1: nada do formulário derruba a foto).
 */
export const RECEIVED_BY_OPTIONS_REQUIRING_DETAIL = [
  'other_relative',
  'other',
] as const satisfies readonly ReceivedBy[]

/** Spec 193 D1: o detalhe é texto curto; a normalização corta aqui antes de gravar. */
export const RECEIVED_BY_DETAIL_MAX_LENGTH = 120

export const tripDeliveryProofs = pgTable(
  'trip_delivery_proofs',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    stopEventId: uuid('stop_event_id').notNull(),
    kind: text().notNull().$type<TripDeliveryProofKind>(),
    objectId: uuid('object_id').notNull(),
    /** Spec 220 RF17: nulo no comprovante antigo e na foto cuja miniatura falhou no cliente. */
    thumbnailObjectId: uuid('thumbnail_object_id'),
    /**
     * Nome de quem recebeu, na assinatura e no canhoto (`photo`) dos dois canais — nunca na foto da
     * carga. O escritório o carrega desde a ADR-0067 §5 (emenda 2026-09-18); a foto do motorista
     * passou a carregá-lo com a spec 193 D4 (ADR-0079 §A2), que revisa aquela emenda.
     */
    receiverName: text('receiver_name').notNull().default(''),
    /**
     * ADR-0057 §3 (revisa ADR-0045 §7): o documento do recebedor entra **só quando a configuração
     * da empresa pede**, criptografado em envelope A256GCM com AAD
     * `transportada:delivery-proof:v1:${companyId}:${proofId}`. `null` é o caso de fábrica.
     */
    receiverDocumentEnvelope: jsonb('receiver_document_envelope'),
    /** A forma que toda leitura devolve (`***.938.570-**`). O valor em claro não tem coluna. */
    receiverDocumentMasked: text('receiver_document_masked').notNull().default(''),
    /**
     * Spec 193 D1/D3 (ADR-0079 §A1): quem recebeu em relação ao destinatário, e um detalhe curto
     * ("casa 12"). Só em `photo`/`signature`; `null` nos comprovantes antigos (D11, sem backfill).
     * ⚠️ D10: nunca vai para log, auditoria, notificação nem linha do tempo.
     */
    receivedBy: varchar('received_by', { length: 16 }).$type<ReceivedBy>(),
    receivedByDetail: varchar('received_by_detail', { length: 120 }),
    /**
     * Spec 082 (revisão, item 5): chave de idempotência do anexo, mandada pelo app. Reenvio com a
     * mesma chave para o mesmo evento+tipo converge na linha existente — o unique de
     * `(company, evento, tipo)` já impede a duplicata; a chave distingue retry de correção.
     */
    attachmentKey: text('attachment_key').notNull().default(''),
    actorUserId: uuid('actor_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * ADR-0067 §2: quem gravou. Sem backfill: o default descreve o histórico.
     *
     * ⚠️ Sem `recorded_at` própria: o comprovante não tem uma hora "de acontecimento" à parte —
     * `created_at` já é quando o anexo chegou ao servidor, para os três canais.
     */
    channel: varchar('channel', { length: 16 })
      .$type<TripFieldChannel>()
      .notNull()
      .default(TRIP_FIELD_CHANNELS.driverApp),
    /** ADR-0067 §2: só quando `channel = 'office'` — o motorista em nome de quem se registrou. */
    onBehalfOfDriverId: uuid('on_behalf_of_driver_id'),
    /**
     * ADR-0070 §2-4, spec 159 RF3-RF6: onde e quando a foto foi tirada, lido no aparelho do
     * motorista. Anuláveis pelo mesmo motivo da posição do evento de entrega (ADR-0045 §3): a
     * recusa não bloqueia, e sem posição a foto conta como longe (`classifyProofPunctuality`).
     */
    latitude: numeric({ precision: 10, scale: 7 }),
    longitude: numeric({ precision: 10, scale: 7 }),
    accuracyMeters: numeric('accuracy_meters', { precision: 10, scale: 2 }),
    capturedAt: timestamp('captured_at', { withTimezone: true }),
    /**
     * Spec 234 D4 (risco 5 da T1.5; R2): o desvio do relógio que julgou esta foto, antes da fusão
     * com a anterior — só quando a correção foi aceita por `resolveOccurredAt` e usada (entrega com
     * posição e evento corrigido); em D4b e na foto sem correção usada fica nulo. `captured_at` segue
     * a hora crua do aparelho. Sem backfill. `bigint` pelo mesmo motivo de
     * `trip_stop_events.clock_offset_ms`.
     */
    clockOffsetMs: bigint('clock_offset_ms', { mode: 'number' }),
    /** ADR-0081 §2 / spec 196 D2: por que a coordenada da foto não veio. `null` é não se aplica. */
    locationState: varchar('location_state', { length: 16 }).$type<EventLocationState>(),
    /**
     * ADR-0070 §2: o veredito da foto (`PROOF_PUNCTUALITY`). `not_required` é o padrão de fábrica —
     * cobre toda linha existente e toda foto de nota sem `photo = 'required'` resolvido.
     */
    punctuality: varchar('punctuality', { length: 16 })
      .notNull()
      .default('not_required')
      .$type<TripDeliveryProofPunctuality>(),
    /**
     * Spec 205 D1/D5: o envio do comprovante veio pelo "Registrar entrega depois". A substituta
     * nunca o desfaz (`or` no upsert), como a pontualidade nunca melhora (spec 159 T11, D3b).
     */
    lateRegistration: boolean('late_registration').notNull().default(false),
    /**
     * Spec 220 RF24: o veredito da conferência do canhoto.
     *
     * ⚠️ **O default descreve o passado, não o presente.** Linha existente fica `not_applicable`
     * (T6.1, sem backfill); canhoto **novo** nasce `pending`, escrito de propósito no INSERT. É a
     * primeira coluna desta tabela em que o default e o valor de inserção divergem — confiar no
     * default faria a conferência nascer inerte, sem nunca receber uma linha.
     */
    canhotoReview: varchar('canhoto_review', { length: 16 })
      .notNull()
      .default('not_applicable')
      .$type<TripDeliveryProofCanhotoReview>(),
    canhotoReviewOrigin: varchar('canhoto_review_origin', {
      length: 16,
    }).$type<TripDeliveryProofCanhotoReviewOrigin>(),
    /**
     * Sem FK, como `actor_user_id` logo acima: identidade mora no Keycloak, e esta tabela não tem
     * nenhuma FK de usuário. Acrescentar a primeira aqui inventaria convenção.
     */
    canhotoReviewByUserId: uuid('canhoto_review_by_user_id'),
    canhotoReviewAt: timestamp('canhoto_review_at', { withTimezone: true }),
    canhotoReviewReason: varchar('canhoto_review_reason', {
      length: 16,
    }).$type<TripDeliveryProofCanhotoReviewReason>(),
    canhotoReviewNote: varchar('canhoto_review_note', { length: 500 }),
    /**
     * Spec 220 RF26: o número **impresso** no canhoto (`9000`, série `1`) — nunca a chave de acesso
     * de 44 posições.
     *
     * ⚠️ A chave embute o CNPJ do emitente nas posições 7–20, e emitente pessoa física (produtor
     * rural) põe **CPF** zero-padded no mesmo campo: gravá-la aqui poria PII numa coluna que a tela
     * renderiza e que alimenta trilha de auditoria. Fora isso ela já vive em `nfe_documents`. Quem
     * for "consertar" estes 9 caracteres para 44 está desfazendo a decisão, não um descuido.
     */
    canhotoReadNumber: varchar('canhoto_read_number', { length: 9 }),
    canhotoReadSeries: varchar('canhoto_read_series', { length: 3 }),
    canhotoReadSource: varchar('canhoto_read_source', {
      length: 16,
    }).$type<TripDeliveryProofCanhotoReadSource>(),
    /**
     * A nota que a leitura apontou. Número e série **não** identificam — dois emitentes numeram
     * cada um a sua série —, e é este identificador opaco que resolve o caso do canhoto de outra
     * nota da mesma parada sem gravar a chave.
     */
    canhotoReadDocumentId: uuid('canhoto_read_document_id'),
    /**
     * Spec 222 RF-B9: quando a máquina terminou de ler e **não** achou código utilizável. Nulo é "a
     * máquina ainda não tentou" — sem backfill de propósito —, e é o que tira da fila o canhoto sem
     * código de barras, que sem esta coluna seria baixado e decodificado a cada ciclo para sempre.
     * Falha de infraestrutura não grava: ela merece o próximo ciclo.
     */
    canhotoReadAttemptedAt: timestamp('canhoto_read_attempted_at', { withTimezone: true }),
    /**
     * Spec 344 D7: quando a passada de OCR do Nº/Série **terminou** sem número ancorado. Coluna
     * própria, e não `canhoto_read_attempted_at`: as provas já carimbadas pela passada do código de
     * barras nunca seriam lidas pelo OCR. Nulo é "o OCR ainda não tentou", sem backfill; falha de
     * infraestrutura (objeto ausente, teto, timeout, `busy`, API fora) não grava. Recaptura zera.
     */
    canhotoOcrAttemptedAt: timestamp('canhoto_ocr_attempted_at', { withTimezone: true }),
    /**
     * Spec 344 T5d (D9, "Descartar"): quando o escritório decidiu manter a foto nesta nota e some o
     * alerta "parece ser de outra nota". Nulo é "alerta vale". O alerta continua **derivado**: esta
     * coluna só o apaga daquela foto, e a recaptura a zera (a foto nova é outra decisão). Sem backfill.
     */
    canhotoMismatchDismissedAt: timestamp('canhoto_mismatch_dismissed_at', { withTimezone: true }),
    /**
     * Spec 265 RF6: o estado do tratamento do arquivo. Nulo é o comprovante que sobe já leve (a
     * redução aconteceu no aparelho) e todo o histórico — a leitura o publica como `ready`. Só o
     * envio `original` grava `received`; o worker leva a `processing` e a `ready` ou
     * `processing_failed`. Sem backfill, coluna anulável (RNF4).
     */
    processingState: varchar('processing_state', {
      length: 32,
    }).$type<TripDeliveryProofProcessingState>(),
    /**
     * Spec 265 RF6/RF8: o objeto do original enviado sem redução. Enquanto o worker não gera a versão
     * leve, `object_id` aponta para o mesmo objeto (o painel mostra o original); `processing_failed`
     * mantém os dois. Nulo depois que o original é apagado (RF8, worker).
     */
    originalObjectId: uuid('original_object_id'),
    /** Spec 265 RF6: o código curto da falha do worker, só em `processing_failed`. Nunca texto de erro nem EXIF. */
    processingError: varchar('processing_error', { length: 64 }),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId, table.originalObjectId],
      foreignColumns: [storedObjects.companyId, storedObjects.id],
      name: 'trip_delivery_proofs_company_original_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    index('trip_delivery_proofs_company_original_idx')
      .on(table.companyId, table.originalObjectId)
      .where(sql`${table.originalObjectId} is not null`),
    check(
      'trip_delivery_proofs_processing_state_check',
      sql`${table.processingState} is null or ${table.processingState} in (${raw(inList(TRIP_DELIVERY_PROOF_PROCESSING_STATES))})`,
    ),
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_delivery_proofs_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.stopEventId],
      foreignColumns: [tripStopEvents.companyId, tripStopEvents.id],
      name: 'trip_delivery_proofs_company_event_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.objectId],
      foreignColumns: [storedObjects.companyId, storedObjects.id],
      name: 'trip_delivery_proofs_company_object_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.thumbnailObjectId],
      foreignColumns: [storedObjects.companyId, storedObjects.id],
      name: 'trip_delivery_proofs_company_thumbnail_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /** FK parcial: só a linha que tem miniatura, no molde do índice de `on_behalf_of_driver_id`. */
    index('trip_delivery_proofs_company_thumbnail_idx')
      .on(table.companyId, table.thumbnailObjectId)
      .where(sql`${table.thumbnailObjectId} is not null`),
    foreignKey({
      columns: [table.companyId, table.onBehalfOfDriverId],
      foreignColumns: [fleetDrivers.companyId, fleetDrivers.id],
      name: 'trip_delivery_proofs_company_driver_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /**
     * Spec 156 T15: o índice da chave estrangeira em nome de quem — sem ele, apagar ou renumerar um
     * motorista varre a tabela inteira. Parcial: só o canal `office` preenche a coluna.
     */
    index('trip_delivery_proofs_company_on_behalf_driver_idx')
      .on(table.companyId, table.onBehalfOfDriverId)
      .where(sql`${table.onBehalfOfDriverId} is not null`),
    unique('trip_delivery_proofs_company_id_id_unique').on(table.companyId, table.id),
    /**
     * Spec 159 T11 (item 8): a posição da foto é dado de localização como a do evento de entrega, e
     * o expurgo dos 90 dias do worker (`trip.location.purge`) a apaga pelo mesmo corte — sem este
     * índice ele varreria todo comprovante do histórico.
     */
    index('trip_delivery_proofs_located_created_at_idx')
      .on(table.createdAt)
      .where(sql`${table.latitude} is not null`),
    buildEventLocationCompanyIndex({
      companyId: table.companyId,
      latitude: table.latitude,
      tableName: 'trip_delivery_proofs',
      timeColumn: table.createdAt,
    }),
    /**
     * Um comprovante de cada tipo por entrega: o segundo é correção, e correção substitui. A foto
     * da carga é a exceção (spec 184) — a segunda **soma** —, então o índice é parcial. Quem faz
     * `ON CONFLICT` sobre estas colunas repete o predicado em `targetWhere`, ou o Postgres não acha
     * o árbitro e recusa a escrita.
     */
    /** Spec 220: a nota que a leitura apontou nunca é de outra empresa. */
    foreignKey({
      columns: [table.companyId, table.canhotoReadDocumentId],
      foreignColumns: [tripDocuments.companyId, tripDocuments.id],
      name: 'trip_delivery_proofs_company_canhoto_read_document_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    uniqueIndex('trip_delivery_proofs_company_event_kind_unique')
      .on(table.companyId, table.stopEventId, table.kind)
      .where(sql`${table.kind} <> ${raw(inList([TRIP_DELIVERY_PROOF_CARGO_KIND]))}`),
    check(
      'trip_delivery_proofs_kind_check',
      sql`${table.kind} in (${raw(inList(TRIP_DELIVERY_PROOF_KINDS))})`,
    ),
    /**
     * Spec 193 D4 (revisa a ADR-0067 §5, emenda 2026-09-18): o nome vale para qualquer tipo menos a
     * foto da carga — a assinatura, e o canhoto dos dois canais. A migration confere antes que não
     * há `cargo` com nome, porque este CHECK é mais estreito que o antigo nesse caso.
     */
    check(
      'trip_delivery_proofs_receiver_check',
      sql`${table.kind} <> ${raw(inList([TRIP_DELIVERY_PROOF_CARGO_KIND]))} or length(${table.receiverName}) = 0`,
    ),
    check(
      'trip_delivery_proofs_received_by_check',
      sql`${table.receivedBy} is null or ${table.receivedBy} in (${raw(inList(RECEIVED_BY_OPTIONS))})`,
    ),
    check(
      'trip_delivery_proofs_received_by_detail_check',
      sql`${table.receivedByDetail} is null or ${table.receivedBy} is not null`,
    ),
    check(
      'trip_delivery_proofs_received_by_kind_check',
      sql`${table.kind} <> ${raw(inList([TRIP_DELIVERY_PROOF_CARGO_KIND]))} or (${table.receivedBy} is null and ${table.receivedByDetail} is null)`,
    ),
    /**
     * O documento também é da assinatura, e máscara sem envelope (ou o inverso) é meia escrita.
     * Spec 156 T15 A2 (ADR-0067 §5): o canhoto do escritório cumpre a assinatura e carrega o
     * documento digitado, selado — relaxado por migration aditiva, o motorista continua sem essa saída.
     */
    check(
      'trip_delivery_proofs_receiver_document_check',
      sql`(${table.kind} = 'signature' or ${table.channel} = 'office' or ${table.receiverDocumentEnvelope} is null) and ((${table.receiverDocumentEnvelope} is null) = (length(${table.receiverDocumentMasked}) = 0))`,
    ),
    check(
      'trip_delivery_proofs_channel_check',
      sql`${table.channel} in (${raw(inList(Object.values(TRIP_FIELD_CHANNELS)))})`,
    ),
    check(
      'trip_delivery_proofs_location_state_check',
      sql`${table.locationState} is null or ${table.locationState} in (${raw(inList(Object.values(EVENT_LOCATION_STATES)))})`,
    ),
    /** ADR-0081 §2, mesma trava do `trip_stop_events`: null-safe, senão o CHECK não barra nada. */
    check(
      'trip_delivery_proofs_location_state_consistency_check',
      sql`(${table.locationState} is not distinct from 'captured') = (${table.latitude} is not null)`,
    ),
    check(
      'trip_delivery_proofs_office_driver_check',
      sql`${table.channel} <> 'office' or ${table.onBehalfOfDriverId} is not null`,
    ),
    // Coordenada é par, mesmo molde de `trip_stops_coordinates_check` — meia coordenada não localiza.
    check(
      'trip_delivery_proofs_coordinates_check',
      sql`(${table.latitude} is null) = (${table.longitude} is null)`,
    ),
    check(
      'trip_delivery_proofs_latitude_range_check',
      sql`${table.latitude} is null or ${table.latitude} between -90 and 90`,
    ),
    check(
      'trip_delivery_proofs_longitude_range_check',
      sql`${table.longitude} is null or ${table.longitude} between -180 and 180`,
    ),
    check(
      'trip_delivery_proofs_punctuality_check',
      sql`${table.punctuality} in (${raw(inList(TRIP_DELIVERY_PROOF_PUNCTUALITIES))})`,
    ),
    /**
     * Spec 220 RF24–RF28. Estes CHECKs são a rede do `ON CONFLICT`: o `set` do upsert é
     * **denotativo** — coluna ausente é coluna preservada —, e a conferência é a primeira cujo
     * padrão certo na recaptura é apagar, não preservar. Esquecer uma na hora de zerar vira erro de
     * escrita (23514) em vez de uma tela mostrando o motivo de uma foto que não existe mais.
     *
     * `is not distinct from` onde um dos lados é literal: `origem = 'manual'` com origem nula
     * avalia para `NULL`, e CHECK só reprova em `FALSE` — a linha incoerente passaria.
     */
    check(
      'trip_delivery_proofs_canhoto_review_check',
      sql`${table.canhotoReview} in (${raw(inList(TRIP_DELIVERY_PROOF_CANHOTO_REVIEWS))})`,
    ),
    check(
      'trip_delivery_proofs_canhoto_review_kind_check',
      sql`${table.kind} = ${TRIP_DELIVERY_PROOF_CANHOTO_KIND} or ${table.canhotoReview} = 'not_applicable'`,
    ),
    check(
      'trip_delivery_proofs_canhoto_review_origin_check',
      sql`${table.canhotoReviewOrigin} is null or ${table.canhotoReviewOrigin} in (${raw(inList(TRIP_DELIVERY_PROOF_CANHOTO_REVIEW_ORIGINS))})`,
    ),
    check(
      'trip_delivery_proofs_canhoto_review_resolved_check',
      sql`(${table.canhotoReviewOrigin} is not null) = (${table.canhotoReview} in ('approved', 'rejected'))`,
    ),
    check(
      'trip_delivery_proofs_canhoto_review_at_check',
      sql`(${table.canhotoReviewAt} is null) = (${table.canhotoReviewOrigin} is null)`,
    ),
    /** RF27: decisão manual tem ator; a automática não tem nenhum — é da máquina, não de alguém. */
    check(
      'trip_delivery_proofs_canhoto_review_actor_check',
      sql`(${table.canhotoReviewByUserId} is not null) = (${table.canhotoReviewOrigin} is not distinct from ${TRIP_DELIVERY_PROOF_CANHOTO_MANUAL_REVIEW_ORIGIN})`,
    ),
    check(
      'trip_delivery_proofs_canhoto_review_reason_check',
      sql`(${table.canhotoReviewReason} is not null) = (${table.canhotoReview} = 'rejected')`,
    ),
    check(
      'trip_delivery_proofs_canhoto_review_reason_list_check',
      sql`${table.canhotoReviewReason} is null or ${table.canhotoReviewReason} in (${raw(inList(TRIP_DELIVERY_PROOF_CANHOTO_REVIEW_REASONS))})`,
    ),
    check(
      'trip_delivery_proofs_canhoto_review_note_check',
      sql`(${table.canhotoReviewNote} is not null) = (${table.canhotoReviewReason} is not distinct from ${TRIP_DELIVERY_PROOF_CANHOTO_REVIEW_OTHER_REASON})`,
    ),
    check(
      'trip_delivery_proofs_canhoto_review_note_length_check',
      sql`${table.canhotoReviewNote} is null or length(${table.canhotoReviewNote}) between 20 and 500`,
    ),
    check(
      'trip_delivery_proofs_canhoto_read_source_check',
      sql`${table.canhotoReadSource} is null or ${table.canhotoReadSource} in (${raw(inList(TRIP_DELIVERY_PROOF_CANHOTO_READ_SOURCES))})`,
    ),
    check(
      'trip_delivery_proofs_canhoto_read_number_check',
      sql`(${table.canhotoReadNumber} is null) = (${table.canhotoReadSource} is null)`,
    ),
    /** A série é opcional: o OCR lê número sem série, e `formatCanhotoOcrNumber` já trata o nulo. */
    check(
      'trip_delivery_proofs_canhoto_read_series_check',
      sql`${table.canhotoReadSeries} is null or ${table.canhotoReadNumber} is not null`,
    ),
    check(
      'trip_delivery_proofs_canhoto_read_kind_check',
      sql`${table.kind} = ${TRIP_DELIVERY_PROOF_CANHOTO_KIND} or (${table.canhotoReadSource} is null and ${table.canhotoReadDocumentId} is null)`,
    ),
    /**
     * RF26, a invariante central da fase: **OCR nunca aprova sozinho**. Só o código de barras
     * aprova sem ninguém olhar; o OCR sugere e alguém decide.
     */
    check(
      'trip_delivery_proofs_canhoto_auto_approval_check',
      sql`${table.canhotoReview} <> 'approved' or ${table.canhotoReviewOrigin} <> 'automatic' or ${table.canhotoReadSource} = ${TRIP_DELIVERY_PROOF_CANHOTO_BARCODE_READ_SOURCE}`,
    ),
    /**
     * Spec 222: a fila da rotina de leitura do canhoto — pendente, nunca lido e nunca tentado.
     *
     * ⚠️ Três decisões, e cada uma é um jeito de o índice ser ignorado em silêncio. (1) `kind` fica
     * **fora** do predicado: o Postgres prova a implicação a partir dos quals da consulta, não do
     * CHECK `..._canhoto_review_kind_check`. (2) A chave é `(created_at)`, sem `company_id`: a fila
     * é por antiguidade e a instalação é dedicada (ADR-0021). (3) Os conjuntos são **literais** SQL
     * aqui e na consulta — `canhoto_review = $1` não implica `canhoto_review = 'pending'`.
     */
    index('trip_delivery_proofs_canhoto_pending_idx')
      .on(table.createdAt)
      .where(
        sql`${table.canhotoReview} = 'pending' and ${table.canhotoReadSource} is null and ${table.canhotoReadAttemptedAt} is null`,
      ),
    /**
     * Spec 344 D7: a fila da segunda passada (OCR do Nº/Série) — pendente, sem leitura e sem
     * tentativa de OCR, **independente** de `canhoto_read_attempted_at` (é exatamente o canhoto que
     * o código de barras já tentou e não leu que o OCR precisa achar). Mesmas três decisões do
     * índice acima: sem `kind`, chave `(created_at)`, literais que a consulta do worker repete.
     */
    index('trip_delivery_proofs_canhoto_ocr_pending_idx')
      .on(table.createdAt)
      .where(
        sql`${table.canhotoReview} = 'pending' and ${table.canhotoReadSource} is null and ${table.canhotoOcrAttemptedAt} is null`,
      ),
  ],
)

/**
 * Spec 079 T020: o que houve com um item da carga.
 *
 * ⚠️ **Append-only por desenho**, como `audit_logs` e `trip_dispatch_snapshots`: ocorrência é
 * registro do que aconteceu, e o que aconteceu não se edita. Corrigir é registrar outra.
 *
 * ⚠️ **Ela só anota.** Não bloqueia transição e não muda `separation_status` — misturar o estado da
 * nota com o que houve com ela deixaria o operador sem saída, porque não existe tela de resolução
 * de ocorrência. Quando existir, é decisão nova, por escrito.
 */
export const tripDocumentOccurrences = pgTable(
  'trip_document_occurrences',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    /** Spec 237 (ADR-0094 §9.1): nulo na ocorrência de recebimento — o CHECK de dono exige exatamente um. */
    tripDocumentId: uuid('trip_document_id'),
    /** Spec 237: a nota da chegada, antes de existir viagem. Etapa `receiving` ⇔ preenchida. */
    cargoArrivalDocumentId: uuid('cargo_arrival_document_id'),
    /** O código do item em `nfe_products`. Vazio na ocorrência da nota inteira — recusa total não tem item. */
    productCode: text('product_code').notNull().default(''),
    stage: text().notNull().$type<TripOccurrenceStage>(),
    /** Spec 079: o tipo que a empresa cadastrou. Deixou de ser texto de catálogo fechado. */
    occurrenceTypeId: uuid('occurrence_type_id').notNull(),
    note: text().notNull().default(''),
    actorUserId: uuid('actor_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * ADR-0067 §2: quem gravou. Sem backfill: o default descreve o histórico.
     *
     * ⚠️ Sem `recorded_at` própria: a ocorrência é append-only e não tem hora "de acontecimento"
     * separada — `created_at` já é quando foi contada ao sistema, para os três canais.
     */
    channel: varchar('channel', { length: 16 })
      .$type<TripFieldChannel>()
      .notNull()
      .default(TRIP_FIELD_CHANNELS.driverApp),
    /** ADR-0067 §2: só quando `channel = 'office'` — o motorista em nome de quem se registrou. */
    onBehalfOfDriverId: uuid('on_behalf_of_driver_id'),
    /**
     * Spec 156 T7b (D7 §3.5): a foto opcional do lote — um objeto só, referenciado pelas N linhas
     * que o mesmo lote gravou. No molde de `trip_stop_occurrences.attachment_object_id`.
     */
    attachmentObjectId: uuid('attachment_object_id'),
    /**
     * Spec 246 (RF9, D-d): a assinatura de quem recusou. Coluna, nunca linha de
     * `trip_document_occurrence_attachments` — como linha contaria como foto no mínimo, no expurgo e
     * no demonstrativo.
     */
    signatureObjectId: uuid('signature_object_id'),
    /**
     * Spec 247 (RF8): o número do documento do cliente (ex.: a NFD), quando o tipo o pede. Nulo na
     * ocorrência antiga e no tipo com `reference_number_mode = 'off'`.
     */
    referenceNumber: varchar('reference_number', { length: 30 }),
    /**
     * A nova data de vencimento que o motorista informou (opcional; só o tipo com `asks_new_due_date` a aceita). Dia civil,
     * sem hora; nulo é não informada.
     */
    requestedDueDate: date('requested_due_date', { mode: 'string' }),
    /**
     * Spec 247 (RF9): o valor pago digitado pela ocorrência inteira (`declared_amount_scope =
     * 'occurrence'`). Dinheiro em `numeric`, nunca float; nulo cai na soma das linhas.
     */
    declaredAmount: numeric('declared_amount', { precision: 14, scale: 4 }),
    /**
     * Spec 167 (RF6): cancelamento é três colunas, não tabela nova — no máximo uma linha por
     * ocorrência, e uma tabela 1-para-0..1 pagaria join em toda leitura para representar isto. O
     * CHECK abaixo casa a presença dos três: existem juntos ou nenhum existe.
     */
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: uuid('cancelled_by_user_id'),
    /** Teto de 500 (RF6) é validado na política — o banco só garante presença, não tamanho. */
    cancellationReason: text('cancellation_reason'),
    /** Spec 196 D2 / `plan.md` §Dados: as cinco colunas de posição do evento. */
    ...buildEventLocationColumns(),
  },
  (table) => [
    /**
     * Spec 161 T1: pré-requisito da FK composta de `trip_document_occurrence_attachments` — sem
     * este unique, a tabela nova não consegue referenciar `(company_id, id)` desta.
     */
    unique('trip_document_occurrences_company_id_id_unique').on(table.companyId, table.id),
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_document_occurrences_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.tripDocumentId],
      foreignColumns: [tripDocuments.companyId, tripDocuments.id],
      name: 'trip_document_occurrences_company_document_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.onBehalfOfDriverId],
      foreignColumns: [fleetDrivers.companyId, fleetDrivers.id],
      name: 'trip_document_occurrences_company_driver_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /**
     * Spec 156 T15: o índice da chave estrangeira em nome de quem — sem ele, apagar ou renumerar um
     * motorista varre a tabela inteira. Parcial: só o canal `office` preenche a coluna.
     */
    index('trip_document_occurrences_company_on_behalf_driver_idx')
      .on(table.companyId, table.onBehalfOfDriverId)
      .where(sql`${table.onBehalfOfDriverId} is not null`),
    foreignKey({
      columns: [table.companyId, table.attachmentObjectId],
      foreignColumns: [storedObjects.companyId, storedObjects.id],
      name: 'trip_document_occurrences_company_object_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.signatureObjectId],
      foreignColumns: [storedObjects.companyId, storedObjects.id],
      name: 'trip_document_occurrences_company_signature_object_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    check(
      'trip_document_occurrences_stage_check',
      sql`${table.stage} in (${raw(inList(Object.values(TRIP_OCCURRENCE_STAGE)))})`,
    ),
    check(
      'trip_document_occurrences_owner_check',
      sql`num_nonnulls(${table.tripDocumentId}, ${table.cargoArrivalDocumentId}) = 1`,
    ),
    check(
      'trip_document_occurrences_receiving_owner_check',
      sql`(${table.stage} = ${raw(`'${TRIP_OCCURRENCE_STAGE.receiving}'`)}) = (${table.cargoArrivalDocumentId} is not null)`,
    ),
    foreignKey({
      columns: [table.companyId, table.cargoArrivalDocumentId],
      foreignColumns: [cargoArrivalDocuments.companyId, cargoArrivalDocuments.id],
      name: 'trip_document_occurrences_company_arrival_document_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /** Leitura por nota da chegada e alvo da FK do motivo da devolução (`cargo_arrival_documents`). */
    unique('trip_document_occurrences_company_arrival_document_id_unique').on(
      table.companyId,
      table.cargoArrivalDocumentId,
      table.id,
    ),
    check(
      'trip_document_occurrences_channel_check',
      sql`${table.channel} in (${raw(inList(Object.values(TRIP_FIELD_CHANNELS)))})`,
    ),
    check(
      'trip_document_occurrences_office_driver_check',
      sql`${table.channel} <> 'office' or ${table.onBehalfOfDriverId} is not null`,
    ),
    index('trip_document_occurrences_company_document_idx').on(
      table.companyId,
      table.tripDocumentId,
      table.createdAt,
    ),
    foreignKey({
      columns: [table.companyId, table.cancelledByUserId],
      foreignColumns: [userCompanyMemberships.companyId, userCompanyMemberships.userId],
      name: 'trip_document_occurrences_company_cancelled_by_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    check(
      'trip_document_occurrences_reference_number_check',
      sql`${table.referenceNumber} is null or (${table.referenceNumber} ~ ${raw(`'${OCCURRENCE_REFERENCE_NUMBER_PATTERN}'`)} and length(btrim(${table.referenceNumber})) > 0)`,
    ),
    check(
      'trip_document_occurrences_declared_amount_check',
      sql`${table.declaredAmount} is null or (${table.declaredAmount} >= 0 and ${table.declaredAmount} = round(${table.declaredAmount}, 2))`,
    ),
    check(
      'trip_document_occurrences_cancellation_presence_check',
      sql`(${table.cancelledAt} is null) = (${table.cancelledByUserId} is null)
        and (${table.cancelledAt} is null) = (${table.cancellationReason} is null)`,
    ),
    ...buildEventLocationChecks({
      columns: table,
      coordinateChannels: EVENT_LOCATION_COORDINATE_CHANNELS,
      statefulChannels: EVENT_LOCATION_STATEFUL_CHANNELS,
      tableName: 'trip_document_occurrences',
    }),
    buildEventLocationIndex({
      latitude: table.latitude,
      tableName: 'trip_document_occurrences',
      timeColumn: table.createdAt,
    }),
    buildEventLocationCompanyIndex({
      companyId: table.companyId,
      latitude: table.latitude,
      tableName: 'trip_document_occurrences',
      timeColumn: table.createdAt,
    }),
  ],
)

/**
 * Spec 167 (RF1): a correção guarda o **passado**, não duplica o presente — o conjunto atual
 * continua em `trip_document_occurrence_products`. `previousItems` é o retrato (código, quantidade,
 * unidade) de como a ocorrência estava imediatamente antes desta correção.
 *
 * FK composta `(company_id, occurrence_id)` para `trip_document_occurrences`, `on delete restrict`:
 * histórico de correção nunca some por efeito de uma exclusão em cascata de outra tabela.
 */
export const tripDocumentOccurrenceCorrections = pgTable(
  'trip_document_occurrence_corrections',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    occurrenceId: uuid('occurrence_id').notNull(),
    /** `[{ code, quantity, unit }]` — o conjunto anterior, na ordem em que estava marcado. */
    previousItems: jsonb('previous_items').notNull(),
    correctedByUserId: uuid('corrected_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('trip_document_occurrence_corrections_company_id_id_unique').on(
      table.companyId,
      table.id,
    ),
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_document_occurrence_corrections_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.occurrenceId],
      foreignColumns: [tripDocumentOccurrences.companyId, tripDocumentOccurrences.id],
      name: 'trip_document_occurrence_corrections_company_occurrence_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.correctedByUserId],
      foreignColumns: [userCompanyMemberships.companyId, userCompanyMemberships.userId],
      name: 'trip_document_occurrence_corrections_company_corrected_by_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /** A chave de leitura do histórico: por ocorrência, do mais antigo ao mais novo. */
    index('trip_document_occurrence_corrections_company_occurrence_idx').on(
      table.companyId,
      table.occurrenceId,
      table.createdAt,
    ),
  ],
)

export const TRIP_OCCURRENCE_UPLOAD_STATUSES = ['pending', 'confirmed', 'expired'] as const
export type TripOccurrenceUploadStatus = (typeof TRIP_OCCURRENCE_UPLOAD_STATUSES)[number]

/**
 * Spec 179 T201 (RF2/RF2a/RF2b): o link entre a URL assinada que o app pediu e a viagem que pediu —
 * o que `stored_objects` **não tem** (só `company_id`, nunca viagem). `id` é o próprio `objectId` da
 * chave do objeto: nasce aqui, na emissão da URL, e vira `stored_objects.id` na confirmação, sem
 * troca de identificador no meio do caminho.
 *
 * ⚠️ **O `Content-Type` não entra na assinatura da URL** (`@aws-sdk/s3-request-presigner` marca
 * `content-type` como cabeçalho não-assinável). `mimeType`/`declaredSizeBytes` aqui são só a forma
 * declarada na emissão — quem garante que o objeto de verdade bate com eles é a confirmação
 * (`head()` + bytes reais), nunca esta linha sozinha.
 */
export const tripOccurrenceUploads = pgTable(
  'trip_occurrence_uploads',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict', onUpdate: 'cascade' }),
    tripId: uuid('trip_id').notNull(),
    driverId: uuid('driver_id').notNull(),
    bucket: text().notNull(),
    objectKey: text('object_key').notNull(),
    mimeType: text('mime_type').notNull(),
    declaredSizeBytes: bigint('declared_size_bytes', { mode: 'bigint' }).notNull(),
    status: text().$type<TripOccurrenceUploadStatus>().notNull().default('pending'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('trip_occurrence_uploads_company_id_id_unique').on(table.companyId, table.id),
    foreignKey({
      columns: [table.companyId, table.tripId],
      foreignColumns: [trips.companyId, trips.id],
      name: 'trip_occurrence_uploads_company_trip_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    index('trip_occurrence_uploads_company_trip_idx').on(table.companyId, table.tripId),
    check(
      'trip_occurrence_uploads_status_check',
      sql`${table.status} in (${raw(inList(TRIP_OCCURRENCE_UPLOAD_STATUSES))})`,
    ),
    check('trip_occurrence_uploads_declared_size_check', sql`${table.declaredSizeBytes} > 0`),
    check(
      'trip_occurrence_uploads_confirmed_check',
      sql`(${table.status} = 'confirmed') = (${table.confirmedAt} is not null)`,
    ),
  ],
)

/**
 * Spec 161 (D2/D12): as fotos da ocorrência de galpão — até cinco por ocorrência, cada uma com um
 * original (`stored_object_id`, prova) e uma miniatura opcional (`thumbnail_object_id`, o que as
 * listas carregam). Spec 246 (RF1d): a foto da ocorrência de rua também passa a ter linha aqui
 * (posição 1, sem miniatura) — escrita dupla com `attachment_object_id` (T1d.5) e backfill próprio
 * (T1d.2); o lote do escritório põe o mesmo objeto em N linhas.
 *
 * ⚠️ O teto de cinco está **duplicado no banco**: o CHECK de `position` (1 a 5) e a política de
 * aplicação (`OCCURRENCE_ATTACHMENT_LIMIT`, T2). Mudar o teto exige migration nos dois lugares.
 *
 * ⚠️ `position` é monotônica, nunca reciclada. É escolhida **dentro do `INSERT`**
 * (`coalesce(max(position), 0) + 1`, T3), nunca por um `SELECT count(*)` antes — reciclar um buraco
 * (ex.: a foto 3 falhou e a próxima reusa a posição 3) reintroduziria a corrida de duas abas
 * disputando a mesma posição. O unique de `(company_id, occurrence_id, position)` é quem resolve a
 * corrida da sexta foto: a violação vira 409, e o mapeamento para
 * `TripOccurrenceAttachmentLimitError`/`TRIP_OCCURRENCE_ATTACHMENT_LIMIT` cobre os dois SQLSTATE por
 * nome de constraint — `23505` (este unique) e `23514` (o CHECK de posição). Esse mapeamento é do
 * caso de uso (T6/T7), fora do escopo desta task; fica registrado aqui para quem chegar antes.
 */
export const tripDocumentOccurrenceAttachments = pgTable(
  'trip_document_occurrence_attachments',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    occurrenceId: uuid('occurrence_id').notNull(),
    storedObjectId: uuid('stored_object_id').notNull(),
    /** Nulo: foto do WhatsApp (D14), coluna antiga sem miniatura, ou falha de geração no cliente. */
    thumbnailObjectId: uuid('thumbnail_object_id'),
    position: smallint().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('trip_document_occurrence_attachments_company_id_id_unique').on(
      table.companyId,
      table.id,
    ),
    unique('trip_document_occurrence_attachments_unique_position').on(
      table.companyId,
      table.occurrenceId,
      table.position,
    ),
    check(
      'trip_document_occurrence_attachments_position_check',
      sql`${table.position} between 1 and 5`,
    ),
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_document_occurrence_attachments_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.occurrenceId],
      foreignColumns: [tripDocumentOccurrences.companyId, tripDocumentOccurrences.id],
      name: 'trip_document_occurrence_attachments_company_occurrence_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.storedObjectId],
      foreignColumns: [storedObjects.companyId, storedObjects.id],
      name: 'trip_document_occurrence_attachments_company_object_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.thumbnailObjectId],
      foreignColumns: [storedObjects.companyId, storedObjects.id],
      name: 'trip_document_occurrence_attachments_company_thumbnail_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /** FK não-parcial da coluna NOT NULL, RESTRICT — a mais cara de deixar sem índice. */
    index('trip_document_occurrence_attachments_company_object_idx').on(
      table.companyId,
      table.storedObjectId,
    ),
    /** FK parcial: só a linha que tem miniatura, no molde do índice de `on_behalf_of_driver_id`. */
    index('trip_document_occurrence_attachments_company_thumbnail_idx')
      .on(table.companyId, table.thumbnailObjectId)
      .where(sql`${table.thumbnailObjectId} is not null`),
    index('trip_document_occurrence_attachments_company_occurrence_idx').on(
      table.companyId,
      table.occurrenceId,
      table.position,
    ),
  ],
)

/**
 * Os itens da nota que **uma mesma** ocorrência aponta. Uma caixa violada costuma levar mais de um
 * item, e a foto, a observação e o tipo são os mesmos — repetir a ocorrência por item multiplicaria
 * o mesmo fato e faria a estatística contar avarias que não aconteceram.
 *
 * ⚠️ **`trip_document_occurrences.product_code` continua existindo e continua sendo escrita** com o
 * primeiro item (vazia na ocorrência da nota inteira). Ocorrência antiga não tem linha aqui, e o
 * fluxo do WhatsApp grava só a coluna — a leitura deriva `productCodes` de uma ou de outra
 * (`resolveOccurrenceProductCodes`). Migrar a coluna para cá seria reescrever histórico por
 * conveniência de formato.
 *
 * `position` guarda a ordem em que o conferente marcou os itens: o e-mail os cita nessa ordem, e
 * sem ela o texto mudaria de uma leitura para a outra.
 */
export const tripDocumentOccurrenceProducts = pgTable(
  'trip_document_occurrence_products',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    occurrenceId: uuid('occurrence_id').notNull(),
    /** O código do item em `nfe_products`, conferido contra a nota antes de gravar. */
    productCode: text('product_code').notNull(),
    position: smallint().notNull(),
    /**
     * Spec 166 (RF1/RF2): quanto do item foi atingido — opcional, e sempre ao lado da unidade
     * (o CHECK abaixo casa os dois). Escala 3 para caber contagem de peça fracionada sem ficar
     * larga demais para uma coisa que hoje só é digitada.
     */
    quantity: numeric('quantity', { precision: 12, scale: 3 }),
    /**
     * Spec 172 (RF1): deixou de caber só `unit`/`box` — a unidade comercial da nota (`KG`, `L`,
     * `CX`...) grava como veio, inclusive sigla exótica fora do vocabulário conhecido. `20` cabe
     * folgado a maior unidade comercial já vista em `nfe_products.commercial_unit` (texto livre do
     * XML) sem virar `text` sem teto.
     */
    quantityUnit: varchar('quantity_unit', { length: 20 }).$type<OccurrenceItemQuantityUnit>(),
    /**
     * Spec 247 (D9): cópia do `vUnCom` da nota no registro — a ocorrência aponta o produto por
     * código, e a nota pode repetir o código em duas linhas; a cópia fixa o valor que o registro
     * usou. Nula nas linhas antigas.
     */
    unitValue: numeric('unit_value', { precision: 19, scale: 4 }),
    /** Spec 247 (RF9): o valor pago digitado na linha (`declared_amount_scope = 'item'`). */
    declaredAmount: numeric('declared_amount', { precision: 14, scale: 4 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('trip_document_occurrence_products_company_id_id_unique').on(table.companyId, table.id),
    /** Item repetido na mesma ocorrência é engano de quem marcou — o banco também não o aceita. */
    unique('trip_document_occurrence_products_unique_code').on(
      table.companyId,
      table.occurrenceId,
      table.productCode,
    ),
    /** Serve de índice da leitura por ocorrência, em ordem — sem índice extra ao lado. */
    unique('trip_document_occurrence_products_unique_position').on(
      table.companyId,
      table.occurrenceId,
      table.position,
    ),
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_document_occurrence_products_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.occurrenceId],
      foreignColumns: [tripDocumentOccurrences.companyId, tripDocumentOccurrences.id],
      name: 'trip_document_occurrence_products_company_occurrence_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    /**
     * Os dois andam juntos (RF1): quantidade sem unidade é número sem significado, e unidade sem
     * quantidade é escolha que não diz de quê.
     */
    check(
      'trip_document_occurrence_products_quantity_presence_check',
      sql`(${table.quantity} is null) = (${table.quantityUnit} is null)`,
    ),
    /** RF2: zero é "não aconteceu" — isso se diz não registrando o item, nunca com zero gravado. */
    check(
      'trip_document_occurrence_products_quantity_positive_check',
      sql`${table.quantity} is null or ${table.quantity} > 0`,
    ),
    /**
     * Spec 172 (RF1/CA01): deixou de ser a lista fechada `unit`/`box` — a unidade comercial da
     * nota é aceita como veio, inclusive sigla exótica fora de qualquer vocabulário conhecido
     * (spec 172 § Casos extremos). O CHECK só recusa o vazio/só-espaço; **quem confere valor
     * contra o cadastro da nota é a política de domínio**, não o banco — o banco não teria como
     * saber qual é o item para consultar a unidade dele.
     */
    check(
      'trip_document_occurrence_products_quantity_unit_check',
      sql`${table.quantityUnit} is null or length(btrim(${table.quantityUnit})) > 0`,
    ),
    check(
      'trip_document_occurrence_products_unit_value_check',
      sql`${table.unitValue} is null or ${table.unitValue} >= 0`,
    ),
    check(
      'trip_document_occurrence_products_declared_amount_check',
      sql`${table.declaredAmount} is null or (${table.declaredAmount} >= 0 and ${table.declaredAmount} = round(${table.declaredAmount}, 2))`,
    ),
  ],
)

/**
 * Spec 079: os tipos de ocorrência que **a empresa cadastrou**.
 *
 * ⚠️ Deixou de ser catálogo fechado do produto em 2026-09-03. O `stage` é escolhido no cadastro
 * porque é ele que decide **quem registra** — `separation` é do galpão (`trip.manage`) e `delivery`
 * é da rua (`trip.report`); sem ele não há como derivar a permissão, e a linha entre barracão e rua
 * da ADR-0043 se perderia.
 *
 * ⚠️ **A flag de aviso é coluna daqui**, não tabela ao lado: eram a mesma decisão chaveada pelo
 * mesmo valor, e separá-las obrigava a tela a casar duas listas para mostrar uma.
 *
 * `active` aposenta o tipo sem apagar histórico — apagar deixaria ocorrência órfã.
 */
export const companyOccurrenceTypes = pgTable(
  'company_occurrence_types',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    name: text().notNull(),
    stage: text().notNull().$type<TripOccurrenceStage>(),
    notifies: boolean().notNull().default(false),
    active: boolean().notNull().default(true),
    /**
     * O e-mail ao embarcador, com marcadores. Vazio é tipo que não gera e-mail — nem toda
     * ocorrência precisa avisar o cliente.
     */
    emailSubject: text('email_subject').notNull().default(''),
    emailBody: text('email_body').notNull().default(''),
    /**
     * A chave do template do módulo de notificações que este tipo **seleciona**. Com ela, o texto
     * mora no catálogo de templates — assunto/corpo acima viram legado e ficam vazios no cadastro
     * novo. Nula é o legado (ou tipo sem e-mail).
     */
    emailTemplateKey: varchar('email_template_key', { length: 120 }),
    /**
     * Spec 143 (P4): liga o envio automático à contratante quando a ocorrência é registrada, sem
     * clique do operador — pela mesma porta do P1 (`send-occurrence-mail.use-case.ts`). Padrão
     * `false`: nenhuma instalação passa a mandar e-mail sozinha ao aplicar esta migration.
     */
    emailsContractor: boolean('emails_contractor').notNull().default(false),
    /**
     * Spec 269 (ADR-0106): o modelo `occurrence` do cadastro "E-mail com contratantes → Modelos" que
     * escreve o e-mail deste tipo. Nulo é "sem modelo": nenhum e-mail sai, nem à mão, e o aviso
     * aparece quando `emails_contractor` está ligado. Sem padrão e sem backfill de propósito.
     */
    contractorMailTemplateId: uuid('contractor_mail_template_id'),
    /**
     * Spec 269 (decisão de 2026-10-17): quando o modelo foi escolhido (qualquer troca para um id não nulo; `null`
     * limpa). O aviso automático só vale para ocorrência registrada a partir daqui.
     */
    contractorMailTemplateSelectedAt: timestamp('contractor_mail_template_selected_at', {
      withTimezone: true,
    }),
    /**
     * Spec 271 (ADR-0108): a chave do modelo de e-mail do módulo de notificação (`notification.templates`) que
     * escreve o e-mail deste tipo à contratante. Sem FK: a identidade do módulo é versionada e o envio lê a
     * versão ativa mais alta. Nula é "sem modelo".
     */
    contractorNotificationTemplateKey: varchar('contractor_notification_template_key', {
      length: 128,
    }),
    /** Spec 271 (D2): quando a chave foi escolhida (troca para outra chave; `null` limpa). O automático só vale daqui. */
    contractorNotificationTemplateSelectedAt: timestamp(
      'contractor_notification_template_selected_at',
      { withTimezone: true },
    ),
    /**
     * Spec 270 (ADR-0107): para quem o tipo vale. `all` (padrão) é toda contratante; `listed` é a
     * lista de `company_occurrence_type_contractors`. Todo tipo existente fica `all`.
     */
    contractorScope: varchar('contractor_scope', { length: 16 })
      .$type<OccurrenceTypeContractorScope>()
      .notNull()
      .default(OCCURRENCE_TYPE_CONTRACTOR_SCOPE.all),
    /**
     * Spec 164 T1: se a nota atingida por este tipo de ocorrência pode ser reentregue
     * (`allowed`/`blocked`) ou se o tipo não decide isso (`unset`, o padrão — nenhuma instalação
     * ganha tratativa nova ao aplicar esta migration). `unset` nunca abre `trip_occurrence_cases`
     * (D1); é o CHECK da tabela nova, não deste, que proíbe o valor na tratativa em si.
     */
    redeliveryPolicy: text('redelivery_policy')
      .notNull()
      .$type<RedeliveryPolicy>()
      .default('unset'),
    /**
     * Spec 166 (RF3): se este tipo aceita mais de um item marcado. Padrão `true` preserva o
     * comportamento de hoje — nenhuma instalação muda de comportamento ao aplicar esta migration.
     */
    allowsMultipleItems: boolean('allows_multiple_items').notNull().default(true),
    /**
     * Spec 179 (RF1): se o registro do motorista exige comprovante — o mesmo vocabulário de
     * `DELIVERY_PROOF_FIELD_MODES`, para "exigir foto" continuar sendo uma ideia só no produto.
     * Padrão `'off'`: nenhuma instalação passa a exigir nada ao aplicar esta migration.
     */
    attachmentMode: varchar('attachment_mode', { length: 16 })
      .$type<DeliveryProofFieldMode>()
      .notNull()
      .default('off'),
    /**
     * Spec 185 (RF6, ADR-0074 §4): só para tipo de separação — ocorrência aberta deste tipo, sobre
     * a nota inteira, tira a nota da conta de "carga fechada" (`dispatch-readiness.policy.ts`) e o
     * despacho a libera da viagem. Padrão `false`: nenhuma instalação passa a soltar nota nenhuma ao
     * aplicar esta migration. O CHECK abaixo é a rede; a validação de negócio mora no caso de uso
     * (`save-occurrence-type.use-case.ts`).
     */
    leavesDocumentBehind: boolean('leaves_document_behind').notNull().default(false),
    /**
     * Spec 218 (D1, RF-B5): qual dos dois caminhos de registro este tipo alimenta — `document`
     * (nota, sem fila) ou `stop` (parada, fila offline). Padrão `'document'`: todo tipo cadastrado
     * antes desta spec é implicitamente "de nota", nunca foi usado em `trip_stop_occurrences`.
     */
    flow: text().notNull().$type<OccurrenceTypeFlow>().default(OCCURRENCE_TYPE_FLOWS.document),
    /**
     * Spec 218 D2: qual dos 5 valores fixos de parada este tipo representa — a sugestão de cobrança
     * da 060 e o template do aviso ainda decidem por ele. Nulo em tipo de nota; o cadastro grava
     * `other` quando um tipo passa a `flow: stop` sem valor. Nunca derivado do nome (renomeável).
     */
    stopKind: text('stop_kind').$type<TripStopOccurrenceKind>(),
    /**
     * Spec 241 (RF1, D-A): se a ocorrência deste tipo carrega produtos — o vocabulário de
     * `DELIVERY_PROOF_FIELD_MODES`. Padrão `'optional'` é o seletor de hoje; `'off'` é o tipo que
     * vale para a nota inteira (a segunda via do boleto). `'required'` fica aceito no banco para a
     * 246, e recusado pelo cadastro até lá.
     */
    itemsMode: varchar('items_mode', { length: 16 })
      .$type<DeliveryProofFieldMode>()
      .notNull()
      .default(OCCURRENCE_ITEMS_MODE.optional),
    /**
     * Spec 246 (RF1, RF3): a exigência da observação, separada da foto (`attachment_mode`). Padrão
     * `'optional'` — a observação hoje é sempre opcional; a migration sobe para `'required'` onde a
     * foto é `required`, a regra fixa da 179 que sai do caso de uso e vira dado.
     */
    noteMode: varchar('note_mode', { length: 16 })
      .$type<DeliveryProofFieldMode>()
      .notNull()
      .default(OCCURRENCE_TYPE_REQUIREMENT_DEFAULTS.noteMode),
    /** Spec 246 (RF1): a exigência da assinatura de quem recusou. Padrão `'off'`: não existia. */
    signatureMode: varchar('signature_mode', { length: 16 })
      .$type<DeliveryProofFieldMode>()
      .notNull()
      .default(OCCURRENCE_TYPE_REQUIREMENT_DEFAULTS.signatureMode),
    /**
     * Spec 246 (RF1c): a quantidade mínima de fotos, lida só quando a foto é `required` (e só na
     * ocorrência de nota). Padrão 1: o que a foto obrigatória sempre exigiu.
     */
    photoMinimumCount: smallint('photo_minimum_count')
      .notNull()
      .default(OCCURRENCE_PHOTO_MINIMUM_COUNT.default),
    /**
     * Spec 246 (RF1c2): a quantidade mínima de produtos, lida só quando `items_mode = 'required'`.
     * Nulo = todos os itens da nota (a recusa total).
     */
    itemsMinimumCount: smallint('items_minimum_count'),
    /**
     * Spec 247 (RF1): se o registro pede o número do documento do cliente, e com que rótulo. Padrão
     * `'off'`: nenhum tipo existente passa a pedir nada ao aplicar a migration.
     */
    referenceNumberMode: varchar('reference_number_mode', { length: 16 })
      .$type<DeliveryProofFieldMode>()
      .notNull()
      .default(OCCURRENCE_TYPE_DECLARED_AMOUNT_DEFAULTS.referenceNumberMode),
    referenceNumberLabel: varchar('reference_number_label', {
      length: OCCURRENCE_REQUIREMENT_LABEL_MAX_LENGTH,
    })
      .notNull()
      .default(OCCURRENCE_TYPE_DECLARED_AMOUNT_DEFAULTS.referenceNumberLabel),
    /**
     * Spec 315 (D1, D10): se o registro de parada pede a localização, o horário de chegada (quando a parada
     * não tem "Cheguei") e a espera mínima depois do "Cheguei". Padrão `'off'`/nulo: nenhum tipo existente muda.
     */
    locationMode: varchar('location_mode', { length: 16 })
      .$type<DeliveryProofFieldMode>()
      .notNull()
      .default(OCCURRENCE_TYPE_LOCATION_ARRIVAL_DEFAULTS.locationMode),
    arrivalTimeMode: varchar('arrival_time_mode', { length: 16 })
      .$type<DeliveryProofFieldMode>()
      .notNull()
      .default(OCCURRENCE_TYPE_LOCATION_ARRIVAL_DEFAULTS.arrivalTimeMode),
    minWaitAfterArrivalMinutes: smallint('min_wait_after_arrival_minutes'),
    /**
     * Spec 317 (E7/RF13): se o app do motorista mostra, no cartão da parada, o aviso "possível cobrança na
     * entrega" do cliente. O escritório vê o selo sempre; esta coluna só governa o motorista. Padrão `true`.
     */
    showClientChargeSealToDriver: boolean('show_client_charge_seal_to_driver')
      .notNull()
      .default(true),
    /**
     * Spec 321 (D2): o tipo **nunca** avisa a contratante, em canal nenhum (e-mail automático, varredor do worker,
     * envio/chat/portal manual do escritório e grupo da 318). Quem decide é `occurrenceTypeNeverNotifiesContractor`,
     * lida pelos quatro pontos; `notifies` (aviso interno) não muda. Padrão `false`: nenhum tipo existente muda.
     */
    blocksContractorNotice: boolean('blocks_contractor_notice').notNull().default(false),
    /**
     * Spec 321 (D4c): se a coleta de canhoto soma peso e dimensão da nota na viagem que a busca. Padrão `true` (o
     * comportamento natural de qualquer vínculo); o tipo da coleta é cadastrado com `false`. Na fase 1 só `false` é
     * implementado: o cadastro recusa voltar a `true` um tipo gravado com `false`.
     */
    countsCargoOnPickupTrip: boolean('counts_cargo_on_pickup_trip').notNull().default(true),
    /**
     * Spec 321 T2 (D4): o tipo **com coleta** — registrar o tipo numa nota cria a coleta de canhoto
     * (`trip_canhoto_pickups`, `pending`) na mesma transação da ocorrência. É a marca que o cadastro lê para recusar
     * `counts_cargo_on_pickup_trip = true` (D4c) e que a trava de repetido lê para valer `until_resolved` (D6).
     * Padrão `false`: nenhum tipo existente passa a criar coleta.
     */
    createsCanhotoPickup: boolean('creates_canhoto_pickup').notNull().default(false),
    /** Spec 247 (RF1): se o registro pede o valor pago digitado — por item ou pela ocorrência. */
    declaredAmountMode: varchar('declared_amount_mode', { length: 16 })
      .$type<DeliveryProofFieldMode>()
      .notNull()
      .default(OCCURRENCE_TYPE_DECLARED_AMOUNT_DEFAULTS.declaredAmountMode),
    declaredAmountScope: varchar('declared_amount_scope', { length: 16 })
      .$type<OccurrenceDeclaredAmountScope>()
      .notNull()
      .default(OCCURRENCE_TYPE_DECLARED_AMOUNT_DEFAULTS.declaredAmountScope),
    declaredAmountLabel: varchar('declared_amount_label', {
      length: OCCURRENCE_REQUIREMENT_LABEL_MAX_LENGTH,
    })
      .notNull()
      .default(OCCURRENCE_TYPE_DECLARED_AMOUNT_DEFAULTS.declaredAmountLabel),
    /** Spec 247 (RF6): o modelo de cada linha de `{{linhasItens}}`; vazio é a linha padrão. */
    emailItemLineTemplate: text('email_item_line_template').notNull().default(''),
    /** A design-system icon name from the closed catalog; `NULL` keeps the type without an icon. */
    iconName: varchar('icon_name', { length: 32 }).$type<OccurrenceTypeIconName>(),
    /**
     * Spec 248 (RF1): what the occurrence does with the contractor's answer. Constant defaults, so no
     * existing type changes behavior on migrate; nothing is switched on by type name.
     */
    contractorReplyMode: varchar('contractor_reply_mode', { length: 32 })
      .$type<ContractorReplyMode>()
      .notNull()
      .default(CONTRACTOR_REPLY_TYPE_DEFAULTS.mode),
    contractorReplyAttachmentKind: varchar('contractor_reply_attachment_kind', { length: 16 })
      .$type<ContractorReplyAttachmentKind>()
      .notNull()
      .default(CONTRACTOR_REPLY_TYPE_DEFAULTS.attachmentKind),
    driverReplyChannel: varchar('driver_reply_channel', { length: 16 })
      .$type<DriverReplyChannel>()
      .notNull()
      .default(CONTRACTOR_REPLY_TYPE_DEFAULTS.driverReplyChannel),
    driverReplyWindowClosedAction: varchar('driver_reply_window_closed_action', { length: 24 })
      .$type<DriverReplyWindowClosedAction>()
      .notNull()
      .default(CONTRACTOR_REPLY_TYPE_DEFAULTS.driverReplyWindowClosedAction),
    driverReplyTemplate: text('driver_reply_template').notNull().default(''),
    /** Null means no deadline. */
    contractorReplyWaitHours: smallint('contractor_reply_wait_hours'),
    contractorReplyAlertMode: varchar('contractor_reply_alert_mode', { length: 16 })
      .$type<ContractorReplyAlertMode>()
      .notNull()
      .default(CONTRACTOR_REPLY_TYPE_DEFAULTS.alertMode),
    contractorReplyAlertIntervalMinutes: smallint('contractor_reply_alert_interval_minutes')
      .notNull()
      .default(CONTRACTOR_REPLY_TYPE_DEFAULTS.alertIntervalMinutes),
    contractorReplyAlertMaxCount: smallint('contractor_reply_alert_max_count')
      .notNull()
      .default(CONTRACTOR_REPLY_TYPE_DEFAULTS.alertMaxCount),
    /**
     * Spec 276 T3b: entregue o documento da contratante ao motorista, a ocorrência fica solucionada
     * sozinha (evento `system` do andamento da 266). Desligado de fábrica.
     */
    contractorReplyResolveOnDelivery: boolean('contractor_reply_resolve_on_delivery')
      .notNull()
      .default(false),
    /** Spec 276 T4: a trava de pedido repetido do mesmo tipo na mesma nota. */
    /** Spec 276 T5: a resposta rápida (`company_quick_replies`, público `contractor`) que sai sozinha à contratante depois da
     * entrega ao motorista; nula é desligada. Sem FK (a resposta rápida se apaga sem tocar no tipo): quem grava confere. */
    contractorReplyAcknowledgementQuickReplyId: uuid(
      'contractor_reply_acknowledgement_quick_reply_id',
    ),
    duplicateRequestPolicy: varchar('duplicate_request_policy', { length: 24 })
      .$type<DuplicateRequestPolicy>()
      .notNull()
      .default(DUPLICATE_REQUEST_POLICY_DEFAULT),
    /** Minutos em que o motorista fica travado depois de existir (dele ou do escritório) a mesma ocorrência do tipo na mesma nota da viagem; nulo é sem trava. O escritório nunca é travado. */
    driverLockMinutes: integer('driver_lock_minutes'),
    /** Spec 279 RF9: `off` ou o tipo de e-mail do cliente que o botão "Enviar ao cliente" usa. Desligado de fábrica. */
    clientEmailType: varchar('client_email_type', { length: 16 })
      .$type<ClientEmailType>()
      .notNull()
      .default(CLIENT_EMAIL_TYPE_DEFAULT),
    /** Spec 279 RF10: `manual` (padrão) ou `automatic` — o boleto aceito sai sozinho aos e-mails do cliente. */
    clientEmailSendMode: varchar('client_email_send_mode', { length: 16 })
      .$type<ClientEmailSendMode>()
      .notNull()
      .default(CLIENT_EMAIL_SEND_MODE_DEFAULT),
    /**
     * Spec 281 D11 (RF8): por qual canal a ocorrência fala com o cliente — `off`, `email`, `whatsapp` ou `both`. Padrão
     * `email`: o que a 279 já faz não muda (o `client_email_type` segue ligando o e-mail).
     */
    clientChannel: varchar('client_channel', { length: 16 })
      .$type<ClientChannel>()
      .notNull()
      .default(CLIENT_CHANNEL_DEFAULT),
    /**
     * Spec 281 T8b (D13): o app do motorista pede, na abertura da ocorrência, o contato do cliente que falta (WhatsApp e/ou
     * e-mail, conforme o `client_channel`). Padrão desligado: nenhum tipo existente muda.
     */
    asksClientContact: boolean('asks_client_contact').notNull().default(false),
    /**
     * O app do motorista oferece o campo opcional "nova data de vencimento" ao abrir a ocorrência (pedido de prorrogação do
     * boleto). Padrão desligado: nenhum tipo existente muda.
     */
    asksNewDueDate: boolean('asks_new_due_date').notNull().default(false),
    /** Sending the invoice to the e-mail of the note's customer is always an explicit choice. */
    forwardToNoteRecipient: varchar('forward_to_note_recipient', { length: 16 })
      .$type<ForwardToNoteRecipientMode>()
      .notNull()
      .default(CONTRACTOR_REPLY_TYPE_DEFAULTS.forwardToNoteRecipient),
    forwardToInformedEmail: varchar('forward_to_informed_email', { length: 16 })
      .$type<ForwardToInformedEmailMode>()
      .notNull()
      .default(CONTRACTOR_REPLY_TYPE_DEFAULTS.forwardToInformedEmail),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'company_occurrence_types_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    check(
      'company_occurrence_types_stage_check',
      sql`${table.stage} in (${raw(inList(Object.values(TRIP_OCCURRENCE_STAGE)))})`,
    ),
    check('company_occurrence_types_name_check', sql`length(btrim(${table.name})) > 0`),
    check(
      'company_occurrence_types_redelivery_policy_check',
      sql`${table.redeliveryPolicy} in (${raw(inList(REDELIVERY_POLICIES))})`,
    ),
    check(
      'company_occurrence_types_attachment_mode_check',
      sql`${table.attachmentMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'company_occurrence_types_leaves_document_behind_check',
      sql`${table.stage} = 'separation' or not ${table.leavesDocumentBehind}`,
    ),
    check(
      'company_occurrence_types_flow_check',
      sql`${table.flow} in (${raw(inList(Object.values(OCCURRENCE_TYPE_FLOWS)))})`,
    ),
    check(
      'company_occurrence_types_stop_kind_check',
      sql`${table.stopKind} in (${raw(inList(TRIP_STOP_OCCURRENCE_KINDS))})`,
    ),
    check(
      'company_occurrence_types_items_mode_check',
      sql`${table.itemsMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'company_occurrence_types_note_mode_check',
      sql`${table.noteMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'company_occurrence_types_signature_mode_check',
      sql`${table.signatureMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'company_occurrence_types_photo_minimum_count_check',
      sql`${table.photoMinimumCount} between ${raw(String(OCCURRENCE_PHOTO_MINIMUM_COUNT.min))} and ${raw(String(OCCURRENCE_PHOTO_MINIMUM_COUNT.max))}`,
    ),
    check(
      'company_occurrence_types_items_minimum_count_check',
      sql`${table.itemsMinimumCount} >= 1`,
    ),
    check(
      'company_occurrence_types_items_minimum_shape_check',
      sql`${table.itemsMinimumCount} is null or ${table.itemsMode} = 'required'`,
    ),
    /**
     * Spec 241 RF11 (D-E): tipo sem itens não abre tratativa. É a rede; o cadastro recusa antes,
     * com código próprio.
     */
    check(
      OCCURRENCE_TYPE_ITEMS_OFF_SHAPE_CHECK,
      sql`${table.itemsMode} <> 'off' or ${table.redeliveryPolicy} = 'unset'`,
    ),
    check(
      'company_occurrence_types_location_mode_check',
      sql`${table.locationMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'company_occurrence_types_arrival_time_mode_check',
      sql`${table.arrivalTimeMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'company_occurrence_types_min_wait_check',
      sql`${table.minWaitAfterArrivalMinutes} is null or (${table.minWaitAfterArrivalMinutes} between 1 and 1440 and ${table.arrivalTimeMode} = 'off')`,
    ),
    check(
      'company_occurrence_types_reference_number_mode_check',
      sql`${table.referenceNumberMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'company_occurrence_types_reference_number_label_check',
      sql`length(btrim(${table.referenceNumberLabel})) > 0`,
    ),
    check(
      'company_occurrence_types_declared_amount_mode_check',
      sql`${table.declaredAmountMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'company_occurrence_types_declared_amount_scope_check',
      sql`${table.declaredAmountScope} in (${raw(inList(OCCURRENCE_DECLARED_AMOUNT_SCOPES))})`,
    ),
    check(
      'company_occurrence_types_declared_amount_label_check',
      sql`length(btrim(${table.declaredAmountLabel})) > 0`,
    ),
    check(
      'company_occurrence_types_email_item_line_template_check',
      sql`char_length(${table.emailItemLineTemplate}) <= ${raw(String(OCCURRENCE_ITEM_LINE_TEMPLATE_MAX_LENGTH))}`,
    ),
    /**
     * Spec 247 (RF1): valor pago por item exige linha para digitar. Três termos — com o modo `off` a
     * forma não se aplica, senão o `ADD CONSTRAINT` recusaria todo tipo existente com `items_mode =
     * 'off'` (o padrão do escopo é `item`).
     */
    check(
      OCCURRENCE_TYPE_DECLARED_AMOUNT_ITEMS_CHECK,
      sql`${table.declaredAmountMode} = ${raw(`'${OCCURRENCE_ITEMS_MODE.off}'`)} or ${table.declaredAmountScope} = ${raw(`'${OCCURRENCE_DECLARED_AMOUNT_SCOPE.occurrence}'`)} or ${table.itemsMode} <> ${raw(`'${OCCURRENCE_ITEMS_MODE.off}'`)}`,
    ),
    check(
      'company_occurrence_types_icon_name_check',
      sql`${table.iconName} is null or ${table.iconName} in (${raw(inList(OCCURRENCE_TYPE_ICON_NAMES))})`,
    ),
    check(
      'company_occurrence_types_contractor_reply_mode_check',
      sql`${table.contractorReplyMode} in (${raw(inList(CONTRACTOR_REPLY_MODES))})`,
    ),
    check(
      'company_occurrence_types_client_email_type_check',
      sql`${table.clientEmailType} in (${raw(inList(CLIENT_EMAIL_TYPES))})`,
    ),
    check(
      'company_occurrence_types_client_email_send_mode_check',
      sql`${table.clientEmailSendMode} in (${raw(inList(CLIENT_EMAIL_SEND_MODES))})`,
    ),
    check(
      'company_occurrence_types_client_channel_check',
      sql`${table.clientChannel} in (${raw(inList(CLIENT_CHANNELS))})`,
    ),
    check(
      'company_occurrence_types_driver_lock_minutes_check',
      sql`${table.driverLockMinutes} is null or ${table.driverLockMinutes} between 1 and 10080`,
    ),
    check(
      'company_occurrence_types_duplicate_request_policy_check',
      sql`${table.duplicateRequestPolicy} in (${raw(inList(DUPLICATE_REQUEST_POLICIES))})`,
    ),
    check(
      'company_occurrence_types_contractor_reply_attachment_kind_check',
      sql`${table.contractorReplyAttachmentKind} in (${raw(inList(CONTRACTOR_REPLY_ATTACHMENT_KINDS))})`,
    ),
    check(
      'company_occurrence_types_driver_reply_channel_check',
      sql`${table.driverReplyChannel} in (${raw(inList(DRIVER_REPLY_CHANNELS))})`,
    ),
    check(
      'company_occurrence_types_driver_reply_window_action_check',
      sql`${table.driverReplyWindowClosedAction} in (${raw(inList(DRIVER_REPLY_WINDOW_CLOSED_ACTIONS))})`,
    ),
    check(
      'company_occurrence_types_driver_reply_template_check',
      sql`char_length(${table.driverReplyTemplate}) <= ${raw(String(DRIVER_REPLY_TEMPLATE_MAX_LENGTH))}`,
    ),
    check(
      'company_occurrence_types_contractor_reply_wait_hours_check',
      sql`${table.contractorReplyWaitHours} between ${raw(String(CONTRACTOR_REPLY_WAIT_HOURS.min))} and ${raw(String(CONTRACTOR_REPLY_WAIT_HOURS.max))}`,
    ),
    check(
      'company_occurrence_types_contractor_reply_alert_mode_check',
      sql`${table.contractorReplyAlertMode} in (${raw(inList(CONTRACTOR_REPLY_ALERT_MODES))})`,
    ),
    check(
      'company_occurrence_types_contractor_reply_alert_interval_check',
      sql`${table.contractorReplyAlertIntervalMinutes} between ${raw(String(CONTRACTOR_REPLY_ALERT_INTERVAL_MINUTES.min))} and ${raw(String(CONTRACTOR_REPLY_ALERT_INTERVAL_MINUTES.max))}`,
    ),
    check(
      'company_occurrence_types_contractor_reply_alert_max_count_check',
      sql`${table.contractorReplyAlertMaxCount} between ${raw(String(CONTRACTOR_REPLY_ALERT_MAX_COUNT.min))} and ${raw(String(CONTRACTOR_REPLY_ALERT_MAX_COUNT.max))}`,
    ),
    check(
      'company_occurrence_types_forward_to_note_recipient_check',
      sql`${table.forwardToNoteRecipient} in (${raw(inList(FORWARD_TO_NOTE_RECIPIENT_MODES))})`,
    ),
    check(
      'company_occurrence_types_forward_to_informed_email_check',
      sql`${table.forwardToInformedEmail} in (${raw(inList(FORWARD_TO_INFORMED_EMAIL_MODES))})`,
    ),
    /**
     * Spec 248: the four cross-field rules. They read only the type row; the contractor exception can
     * still change the effective mode, so the use cases validate the effective configuration too.
     */
    check(
      'company_occurrence_types_contractor_reply_requires_mail_check',
      sql`${table.contractorReplyMode} = 'off' or (${table.emailsContractor} and btrim(${table.driverReplyTemplate}) <> '')`,
    ),
    check(
      'company_occurrence_types_contractor_reply_alert_wait_check',
      sql`${table.contractorReplyAlertMode} = 'off' or ${table.contractorReplyWaitHours} is not null`,
    ),
    check(
      'company_occurrence_types_forward_automatic_needs_reply_check',
      sql`${table.forwardToNoteRecipient} <> 'automatic' or ${table.contractorReplyMode} <> 'off'`,
    ),
    unique('company_occurrence_types_company_id_id_unique').on(table.companyId, table.id),
    check(
      'company_occurrence_types_contractor_scope_check',
      sql`${table.contractorScope} in (${sql.raw(inList(OCCURRENCE_TYPE_CONTRACTOR_SCOPES))})`,
    ),
    foreignKey({
      columns: [table.companyId, table.contractorMailTemplateId],
      foreignColumns: [contractorMailTemplates.companyId, contractorMailTemplates.id],
      name: 'company_occurrence_types_mail_template_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    index('company_occurrence_types_mail_template_idx')
      .on(table.companyId, table.contractorMailTemplateId)
      .where(sql`${table.contractorMailTemplateId} is not null`),
    check(
      'company_occurrence_types_contractor_notification_template_key_check',
      sql`${table.contractorNotificationTemplateKey} is null or length(btrim(${table.contractorNotificationTemplateKey})) > 0`,
    ),
  ],
)

/**
 * Spec 218 RF-B1: a exceção do `attachmentMode` de um tipo de ocorrência, por contratante
 * (embarcador/emitente) — mesma forma de `deliveryProofSettingContractorOverrides`. A FK para o
 * tipo é `cascade`: a exceção não sobrevive ao tipo que ela ajusta.
 */
export const companyOccurrenceTypeContractorOverrides = pgTable(
  'company_occurrence_type_contractor_overrides',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    occurrenceTypeId: uuid('occurrence_type_id').notNull(),
    contractorId: uuid('contractor_id').notNull(),
    attachmentMode: varchar('attachment_mode', { length: 16 })
      .$type<DeliveryProofFieldMode>()
      .notNull()
      .default('optional'),
    /** Spec 246 (D-a): nulo herda o `note_mode` do tipo, campo a campo — sem padrão de propósito. */
    noteMode: varchar('note_mode', { length: 16 }).$type<DeliveryProofFieldMode>(),
    signatureMode: varchar('signature_mode', { length: 16 }).$type<DeliveryProofFieldMode>(),
    /**
     * Spec 246 (D-a, RF1c2): o par `items_mode` + `items_minimum_count` herda junto — `items_mode`
     * nulo herda o par do tipo; declarado, vale o par da exceção e `items_minimum_count` nulo é
     * "todos os itens". Nulo e sem padrão, como as colunas irmãs.
     */
    itemsMode: varchar('items_mode', { length: 16 }).$type<DeliveryProofFieldMode>(),
    photoMinimumCount: smallint('photo_minimum_count'),
    itemsMinimumCount: smallint('items_minimum_count'),
    /** Spec 247 (D8): só os dois modos novos têm exceção; nulo herda do tipo, sem padrão. */
    referenceNumberMode: varchar('reference_number_mode', {
      length: 16,
    }).$type<DeliveryProofFieldMode>(),
    declaredAmountMode: varchar('declared_amount_mode', {
      length: 16,
    }).$type<DeliveryProofFieldMode>(),
    /** Spec 248: the reply behavior belongs to the contractor; null inherits the type, no default. */
    contractorReplyMode: varchar('contractor_reply_mode', {
      length: 32,
    }).$type<ContractorReplyMode>(),
    contractorReplyWaitHours: smallint('contractor_reply_wait_hours'),
    forwardToNoteRecipient: varchar('forward_to_note_recipient', {
      length: 16,
    }).$type<ForwardToNoteRecipientMode>(),
    /** Spec 269: the mail template of this contractor; null inherits the type's template, no default. */
    contractorMailTemplateId: uuid('contractor_mail_template_id'),
    /**
     * Spec 269 (decisão de 2026-10-17): quando o modelo foi escolhido (qualquer troca para um id não nulo; `null`
     * limpa). O aviso automático só vale para ocorrência registrada a partir daqui.
     */
    contractorMailTemplateSelectedAt: timestamp('contractor_mail_template_selected_at', {
      withTimezone: true,
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'company_occurrence_type_contractor_overrides_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.occurrenceTypeId],
      foreignColumns: [companyOccurrenceTypes.companyId, companyOccurrenceTypes.id],
      name: 'company_occurrence_type_contractor_overrides_company_id_occurrence_type_id_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.contractorId],
      foreignColumns: [contractors.companyId, contractors.id],
      name: 'company_occurrence_type_contractor_overrides_company_id_contractor_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('company_occurrence_type_contractor_overrides_type_contractor_unique').on(
      table.companyId,
      table.occurrenceTypeId,
      table.contractorId,
    ),
    check(
      'company_occurrence_type_contractor_overrides_attachment_mode_check',
      sql`${table.attachmentMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    /** Spec 246: sem o prefixo `company_` — com ele o nome passaria de 63 caracteres. */
    check(
      'occurrence_type_contractor_overrides_note_mode_check',
      sql`${table.noteMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'occurrence_type_contractor_overrides_signature_mode_check',
      sql`${table.signatureMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'occurrence_type_contractor_overrides_items_mode_check',
      sql`${table.itemsMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'occurrence_type_contractor_overrides_photo_minimum_count_check',
      sql`${table.photoMinimumCount} between ${raw(String(OCCURRENCE_PHOTO_MINIMUM_COUNT.min))} and ${raw(String(OCCURRENCE_PHOTO_MINIMUM_COUNT.max))}`,
    ),
    check(
      'occurrence_type_contractor_overrides_items_minimum_count_check',
      sql`${table.itemsMinimumCount} >= 1`,
    ),
    check(
      'occurrence_type_contractor_overrides_items_minimum_shape_check',
      sql`${table.itemsMinimumCount} is null or coalesce(${table.itemsMode}, '') = 'required'`,
    ),
    /**
     * Spec 247: `reference_mode`, não `reference_number_mode` — com o nome inteiro a CHECK passaria
     * de 63 caracteres (o Postgres truncaria em silêncio).
     */
    check(
      'occurrence_type_contractor_overrides_reference_mode_check',
      sql`${table.referenceNumberMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'occurrence_type_contractor_overrides_declared_amount_mode_check',
      sql`${table.declaredAmountMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'occurrence_type_contractor_overrides_reply_mode_check',
      sql`${table.contractorReplyMode} in (${raw(inList(CONTRACTOR_REPLY_MODES))})`,
    ),
    check(
      'occurrence_type_contractor_overrides_reply_wait_hours_check',
      sql`${table.contractorReplyWaitHours} between ${raw(String(CONTRACTOR_REPLY_WAIT_HOURS.min))} and ${raw(String(CONTRACTOR_REPLY_WAIT_HOURS.max))}`,
    ),
    check(
      'occurrence_type_contractor_overrides_forward_note_check',
      sql`${table.forwardToNoteRecipient} in (${raw(inList(FORWARD_TO_NOTE_RECIPIENT_MODES))})`,
    ),
    foreignKey({
      columns: [table.companyId, table.contractorMailTemplateId],
      foreignColumns: [contractorMailTemplates.companyId, contractorMailTemplates.id],
      name: 'occurrence_type_contractor_overrides_mail_template_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    index('occurrence_type_contractor_overrides_mail_template_idx')
      .on(table.companyId, table.contractorMailTemplateId)
      .where(sql`${table.contractorMailTemplateId} is not null`),
  ],
)

/**
 * Spec 218 RF-B1: a mesma exceção, por destinatário — chave canônica `tax_id`, no mesmo corte de
 * `deliveryProofSettingOverrides`. Sem backfill: granularidade nova, não existe dado anterior.
 */
export const companyOccurrenceTypeRecipientOverrides = pgTable(
  'company_occurrence_type_recipient_overrides',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    occurrenceTypeId: uuid('occurrence_type_id').notNull(),
    /** Forma canônica, sem máscara e em caixa alta — o mesmo corte de `delivery_clients`. */
    taxId: text('tax_id').notNull(),
    attachmentMode: varchar('attachment_mode', { length: 16 })
      .$type<DeliveryProofFieldMode>()
      .notNull()
      .default('optional'),
    /** Spec 246 (D-a): nulo herda o `note_mode` do tipo, campo a campo — sem padrão de propósito. */
    noteMode: varchar('note_mode', { length: 16 }).$type<DeliveryProofFieldMode>(),
    signatureMode: varchar('signature_mode', { length: 16 }).$type<DeliveryProofFieldMode>(),
    /**
     * Spec 246 (D-a, RF1c2): o par `items_mode` + `items_minimum_count` herda junto — `items_mode`
     * nulo herda o par do tipo; declarado, vale o par da exceção e `items_minimum_count` nulo é
     * "todos os itens". Nulo e sem padrão, como as colunas irmãs.
     */
    itemsMode: varchar('items_mode', { length: 16 }).$type<DeliveryProofFieldMode>(),
    photoMinimumCount: smallint('photo_minimum_count'),
    itemsMinimumCount: smallint('items_minimum_count'),
    /** Spec 247 (D8): só os dois modos novos têm exceção; nulo herda do tipo, sem padrão. */
    referenceNumberMode: varchar('reference_number_mode', {
      length: 16,
    }).$type<DeliveryProofFieldMode>(),
    declaredAmountMode: varchar('declared_amount_mode', {
      length: 16,
    }).$type<DeliveryProofFieldMode>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'company_occurrence_type_recipient_overrides_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.occurrenceTypeId],
      foreignColumns: [companyOccurrenceTypes.companyId, companyOccurrenceTypes.id],
      name: 'company_occurrence_type_recipient_overrides_company_id_occurrence_type_id_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.taxId],
      foreignColumns: [deliveryClients.companyId, deliveryClients.taxId],
      name: 'company_occurrence_type_recipient_overrides_company_id_tax_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    unique('company_occurrence_type_recipient_overrides_type_tax_id_unique').on(
      table.companyId,
      table.occurrenceTypeId,
      table.taxId,
    ),
    check(
      'company_occurrence_type_recipient_overrides_attachment_mode_check',
      sql`${table.attachmentMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    /** Spec 246: sem o prefixo `company_` — com ele o nome passaria de 63 caracteres. */
    check(
      'occurrence_type_recipient_overrides_note_mode_check',
      sql`${table.noteMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'occurrence_type_recipient_overrides_signature_mode_check',
      sql`${table.signatureMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'occurrence_type_recipient_overrides_items_mode_check',
      sql`${table.itemsMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'occurrence_type_recipient_overrides_photo_minimum_count_check',
      sql`${table.photoMinimumCount} between ${raw(String(OCCURRENCE_PHOTO_MINIMUM_COUNT.min))} and ${raw(String(OCCURRENCE_PHOTO_MINIMUM_COUNT.max))}`,
    ),
    check(
      'occurrence_type_recipient_overrides_items_minimum_count_check',
      sql`${table.itemsMinimumCount} >= 1`,
    ),
    check(
      'occurrence_type_recipient_overrides_items_minimum_shape_check',
      sql`${table.itemsMinimumCount} is null or coalesce(${table.itemsMode}, '') = 'required'`,
    ),
    /**
     * Spec 247: `reference_mode`, não `reference_number_mode` — com o nome inteiro a CHECK passaria
     * de 63 caracteres (o Postgres truncaria em silêncio).
     */
    check(
      'occurrence_type_recipient_overrides_reference_mode_check',
      sql`${table.referenceNumberMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
    check(
      'occurrence_type_recipient_overrides_declared_amount_mode_check',
      sql`${table.declaredAmountMode} in (${raw(inList(DELIVERY_PROOF_FIELD_MODES))})`,
    ),
  ],
)

/**
 * Spec 164 T1: a tratativa da nota atingida por ocorrência — decisão sobre o que houve, em cima do
 * registro append-only de `trip_document_occurrences`. Uma tratativa por ocorrência
 * (`trip_occurrence_cases_occurrence_unique`); a ocorrência continua imutável e é esta tabela que
 * muda de estado. O item do acerto (`trip_occurrence_item_settlements`) foi para a T16 (Fase 5),
 * junto da migration de `delivery_charges` que ele alimenta — as duas mexem no mesmo dinheiro.
 *
 * ⚠️ **`redelivery_policy` nunca guarda `'unset'`** (correção do `architect`, D1): tipo `unset` não
 * abre tratativa — aceitar o valor aqui deixaria a tabela guardar uma linha que a política diz não
 * existir. O CHECK só aceita `allowed`/`blocked`; quem decide `unset` não abre é
 * `occurrence-case.policy.ts` (T2), fora do escopo desta task.
 *
 * ⚠️ **`status` nasce sem `default`** (correção do `architect`): estado inicial escolhido pelo banco
 * é estado que um escritor esquecido grava sem querer — precedente medido:
 * `delivery_charges.status` (`delivery-client.schema.ts`). Quem abre a tratativa (T4) grava
 * `'recorded'` explicitamente.
 *
 * ⚠️ **`resolved_at`, não `closed_at`** (decisão registrada por escrito, correção do `architect`): a
 * coluna também é preenchida por `returned_to_warehouse` — devolvida ao barracão fecha o ciclo tanto
 * quanto `closed` — e `closed_at` sugeriria só o fechamento formal. Renomeada em vez de só comentada,
 * para a leitura do nome não mentir.
 *
 * ⚠️ **Sem FK composta para `trip_document_occurrence_products`** (tentação registrada e recusada,
 * correção do `architect`): ocorrência antiga e a do WhatsApp gravam só `product_code` em
 * `trip_document_occurrences`, e a nota inteira grava `''` — não há chave composta que sirva às três
 * formas ao mesmo tempo. A leitura do item continua por `resolveOccurrenceProductCodes`.
 *
 * ⚠️ **`trip_document_occurrences.occurrence_type_id` continua sem FK para `company_occurrence_types`**
 * (tentação registrada e recusada, correção do `architect`) — não é esta spec que conserta isso.
 */
export const tripOccurrenceCases = pgTable(
  'trip_occurrence_cases',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    occurrenceId: uuid('occurrence_id').notNull(),
    status: text().notNull().$type<TripOccurrenceCaseStatus>(),
    redeliveryPolicy: text('redelivery_policy').notNull().$type<RedeliveryPolicy>(),
    decisionKind: text('decision_kind').$type<TripOccurrenceCaseDecisionKind>(),
    decisionNote: text('decision_note').notNull().default(''),
    decidedByUserId: uuid('decided_by_user_id'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    /** Fechamento **ou** devolução ao barracão — ver a nota acima sobre o nome da coluna. */
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    /** RF18 (T14): o que aconteceu com a proposta de reentrega — ver o comentário do tipo acima. */
    redeliveryApplication:
      text('redelivery_application').$type<TripOccurrenceCaseRedeliveryApplication>(),
    /**
     * Spec 164 T14b: quem aplicou a proposta e quando — sem isto a coluna acima registra o fato
     * mas não a auditoria. Par obrigatório com `redeliveryApplication` (ver CHECK abaixo).
     */
    redeliveryAppliedAt: timestamp('redelivery_applied_at', { withTimezone: true }),
    redeliveryAppliedByUserId: uuid('redelivery_applied_by_user_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('trip_occurrence_cases_company_id_id_unique').on(table.companyId, table.id),
    unique('trip_occurrence_cases_occurrence_unique').on(table.companyId, table.occurrenceId),
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_occurrence_cases_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.occurrenceId],
      foreignColumns: [tripDocumentOccurrences.companyId, tripDocumentOccurrences.id],
      name: 'trip_occurrence_cases_company_occurrence_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    check(
      'trip_occurrence_cases_status_check',
      sql`${table.status} in (${raw(inList(TRIP_OCCURRENCE_CASE_STATUSES))})`,
    ),
    check(
      'trip_occurrence_cases_policy_check',
      sql`${table.redeliveryPolicy} in ('allowed','blocked')`,
    ),
    check(
      'trip_occurrence_cases_redelivery_application_check',
      sql`${table.redeliveryApplication} is null or ${table.redeliveryApplication} in (${raw(inList(TRIP_OCCURRENCE_CASE_REDELIVERY_APPLICATIONS))})`,
    ),
    /** Spec 164 T14b: aplicar a proposta só faz sentido sobre uma decisão de reentrega autorizada. */
    check(
      'trip_occurrence_cases_redelivery_application_decision_check',
      sql`${table.redeliveryApplication} is null or ${table.decisionKind} = 'redelivery_authorized'`,
    ),
    check(
      'trip_occurrence_cases_redelivery_applied_by_check',
      sql`(${table.redeliveryAppliedAt} is null) = (${table.redeliveryAppliedByUserId} is null)`,
    ),
    /** A auditoria só existe quando a proposta foi de fato aplicada/recusada. */
    check(
      'trip_occurrence_cases_redelivery_applied_check',
      sql`(${table.redeliveryApplication} is null) = (${table.redeliveryAppliedAt} is null)`,
    ),
    check(
      'trip_occurrence_cases_decision_check',
      sql`(${table.decisionKind} is null) = (${table.decidedAt} is null)`,
    ),
    check(
      'trip_occurrence_cases_decision_kind_check',
      sql`${table.decisionKind} is null or ${table.decisionKind} in (${raw(inList(TRIP_OCCURRENCE_CASE_DECISION_KINDS))})`,
    ),
    /** `decided`/`closed` sem `decision_kind` é tratativa fechada sem motivo registrado. */
    check(
      'trip_occurrence_cases_decided_status_check',
      sql`${table.status} not in ('decided','closed') or ${table.decisionKind} is not null`,
    ),
    /** O inverso: decisão gravada exige que o status já reflita isso. */
    check(
      'trip_occurrence_cases_decision_status_check',
      sql`${table.decisionKind} is null or ${table.status} in ('decided','closed')`,
    ),
    check(
      'trip_occurrence_cases_decided_by_check',
      sql`(${table.decidedAt} is null) = (${table.decidedByUserId} is null)`,
    ),
    check(
      'trip_occurrence_cases_decision_note_check',
      sql`${table.decisionKind} <> 'other' or length(btrim(${table.decisionNote})) > 0`,
    ),
    check(
      'trip_occurrence_cases_resolved_check',
      sql`(${table.status} in ('closed','returned_to_warehouse','cancelled')) = (${table.resolvedAt} is not null)`,
    ),
    /**
     * O feed lê por empresa e estado; nenhuma consulta da spec pagina por `updated_at` — o cursor do
     * feed de ocorrências é `(created_at, id)` da própria ocorrência (correção do `architect`, que
     * derrubou o índice original com `updated_at desc`).
     */
    index('trip_occurrence_cases_company_status_idx').on(table.companyId, table.status),
  ],
)

/**
 * Spec 321 T2 (D4): a coleta de canhoto retido pelo cliente. **Não** é linha de `trip_documents`: a entrega de origem
 * segue entregue e intocada (a trava `trip_documents_delivered_locks_release_check` e o vínculo vivo não mudam, D3), e
 * nenhum leitor de carga, contagem, score ou portal a soma por construção (T0 §8–9).
 *
 * Nasce `pending` na mesma transação da ocorrência do tipo com coleta (`saveTripOccurrence`); `pickup_trip_id` e
 * `pickup_stop_id` ficam nulos até o escritório encaixá-la (T3). Uma coleta por ocorrência, e uma aberta por vínculo
 * de origem (índice parcial): duas ocorrências com coleta na mesma entrega nunca correm juntas.
 *
 * FKs para viagem e parada da coleta são `restrict` (mesmo motivo de `trip_documents.stop_id`: `set null` numa FK
 * composta zeraria `company_id`). Quem soltar a parada ou a viagem (T3) devolve a coleta a `pending` antes.
 */
export const tripCanhotoPickups = pgTable(
  'trip_canhoto_pickups',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    /** A NF-e da entrega de origem; nula só quando o vínculo é de cálculo de frete (sem NF-e). */
    nfeDocumentId: uuid('nfe_document_id'),
    /** O vínculo da entrega em que o cliente segurou o canhoto — nunca alterado pela coleta. */
    originTripDocumentId: uuid('origin_trip_document_id').notNull(),
    occurrenceId: uuid('occurrence_id').notNull(),
    pickupTripId: uuid('pickup_trip_id'),
    pickupStopId: uuid('pickup_stop_id'),
    status: varchar({ length: 16 }).notNull().default('pending').$type<CanhotoPickupStatus>(),
    collectedAt: timestamp('collected_at', { withTimezone: true }),
    /**
     * Spec 321 T4 (D4b): quando o motorista da viagem da coleta mandou a foto do canhoto. A foto vira o canhoto da nota de
     * origem e espera a conferência (220/222); até ela decidir, a coleta segue `scheduled`, e o fim da viagem da coleta não
     * a devolve a `pending` (o canhoto já veio). Reprovar a foto zera a marca e reabre a coleta.
     */
    photoSentAt: timestamp('photo_sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('trip_canhoto_pickups_company_id_id_unique').on(table.companyId, table.id),
    unique('trip_canhoto_pickups_occurrence_unique').on(table.companyId, table.occurrenceId),
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_canhoto_pickups_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.nfeDocumentId],
      foreignColumns: [nfeDocuments.companyId, nfeDocuments.id],
      name: 'trip_canhoto_pickups_company_nfe_document_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.originTripDocumentId],
      foreignColumns: [tripDocuments.companyId, tripDocuments.id],
      name: 'trip_canhoto_pickups_company_origin_document_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.occurrenceId],
      foreignColumns: [tripDocumentOccurrences.companyId, tripDocumentOccurrences.id],
      name: 'trip_canhoto_pickups_company_occurrence_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.pickupTripId],
      foreignColumns: [trips.companyId, trips.id],
      name: 'trip_canhoto_pickups_company_pickup_trip_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.pickupStopId],
      foreignColumns: [tripStops.companyId, tripStops.id],
      name: 'trip_canhoto_pickups_company_pickup_stop_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    check(
      'trip_canhoto_pickups_status_check',
      sql`${table.status} in (${raw(inList(CANHOTO_PICKUP_STATUSES))})`,
    ),
    /** `pending` não tem viagem nem parada; `scheduled` exige a viagem da coleta. */
    check(
      'trip_canhoto_pickups_pending_unscheduled_check',
      sql`${table.status} <> 'pending' or (${table.pickupTripId} is null and ${table.pickupStopId} is null)`,
    ),
    check(
      'trip_canhoto_pickups_scheduled_trip_check',
      sql`${table.status} <> 'scheduled' or ${table.pickupTripId} is not null`,
    ),
    check(
      'trip_canhoto_pickups_stop_needs_trip_check',
      sql`${table.pickupStopId} is null or ${table.pickupTripId} is not null`,
    ),
    check(
      'trip_canhoto_pickups_photo_sent_check',
      sql`${table.photoSentAt} is null or ${table.status} in ('scheduled', 'collected')`,
    ),
    check(
      'trip_canhoto_pickups_collected_at_check',
      sql`(${table.status} = 'collected') = (${table.collectedAt} is not null)`,
    ),
    uniqueIndex('trip_canhoto_pickups_open_origin_unique')
      .on(table.companyId, table.originTripDocumentId)
      .where(sql`${table.status} in (${raw(inList(CANHOTO_PICKUP_OPEN_STATUSES))})`),
    index('trip_canhoto_pickups_company_status_idx').on(table.companyId, table.status),
    index('trip_canhoto_pickups_company_nfe_document_idx').on(table.companyId, table.nfeDocumentId),
    index('trip_canhoto_pickups_company_pickup_trip_idx').on(table.companyId, table.pickupTripId),
    index('trip_canhoto_pickups_company_pickup_stop_idx').on(table.companyId, table.pickupStopId),
    index('trip_canhoto_pickups_company_origin_document_idx').on(
      table.companyId,
      table.originTripDocumentId,
    ),
  ],
)

/**
 * Spec 164 T1: histórico append-only da tratativa — escritor único
 * (`drizzle-occurrence-case.repository.ts`, T4), evento só quando o status muda de verdade. Molde de
 * `trip_status_events` (ADR-0068).
 *
 * ⚠️ **Leva FK direta para `companies`** — ao contrário de `delivery_charge_events`, que é a exceção
 * sem essa FK (histórico de cobrança herdado, fora do módulo `trip`). Todo módulo `trip` sempre tem a
 * FK para `companies`; esta tabela segue a regra do módulo, não a exceção do outro módulo.
 */
export const tripOccurrenceCaseEvents = pgTable(
  'trip_occurrence_case_events',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    caseId: uuid('case_id').notNull(),
    /** Nulo é a abertura — a primeira linha da tratativa não tem "de onde veio". */
    fromStatus: text('from_status').$type<TripOccurrenceCaseStatus>(),
    toStatus: text('to_status').notNull().$type<TripOccurrenceCaseStatus>(),
    actorKind: text('actor_kind').notNull().$type<TripOccurrenceCaseActorKind>(),
    /**
     * Spec 164 T9 (correção do `architect`, Fase 3): obrigatória para **os dois** atores — a
     * decisão do contratante grava o `userId` da conta dele (RF14), e "só existe para ator
     * interno" (redação original) mentia sobre o que a RF14 pede. Coluna de auditoria com
     * comentário que mente é o pior modo de falha possível.
     */
    actorUserId: uuid('actor_user_id').notNull(),
    note: text().notNull().default(''),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('trip_occurrence_case_events_company_id_id_unique').on(table.companyId, table.id),
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_occurrence_case_events_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.caseId],
      foreignColumns: [tripOccurrenceCases.companyId, tripOccurrenceCases.id],
      name: 'trip_occurrence_case_events_company_case_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    check(
      'trip_occurrence_case_events_actor_kind_check',
      sql`${table.actorKind} in (${raw(inList(TRIP_OCCURRENCE_CASE_ACTOR_KINDS))})`,
    ),
    check(
      'trip_occurrence_case_events_from_status_check',
      sql`${table.fromStatus} is null or ${table.fromStatus} in (${raw(inList(TRIP_OCCURRENCE_CASE_STATUSES))})`,
    ),
    check(
      'trip_occurrence_case_events_to_status_check',
      sql`${table.toStatus} in (${raw(inList(TRIP_OCCURRENCE_CASE_STATUSES))})`,
    ),
    check(
      'trip_occurrence_case_events_transition_check',
      sql`${table.fromStatus} is null or ${table.fromStatus} <> ${table.toStatus}`,
    ),
    /** `closed`, `returned_to_warehouse` e `cancelled` são terminais — nenhum evento parte deles de novo. */
    check(
      'trip_occurrence_case_events_terminal_check',
      sql`${table.fromStatus} is null or ${table.fromStatus} not in ('closed','returned_to_warehouse','cancelled')`,
    ),
    /** Uma abertura por tratativa — uma segunda linha com `from_status` nulo é escritor duplicado. */
    uniqueIndex('trip_occurrence_case_events_opening_unique')
      .on(table.companyId, table.caseId)
      .where(sql`${table.fromStatus} is null`),
    check(
      'trip_occurrence_case_events_warehouse_note_check',
      sql`${table.toStatus} <> 'returned_to_warehouse' or length(btrim(${table.note})) > 0`,
    ),
    /** Decisão do usuário na T2: cancelar exige motivo — ocorrência aberta por engano se explica. */
    check(
      'trip_occurrence_case_events_cancel_note_check',
      sql`${table.toStatus} <> 'cancelled' or length(btrim(${table.note})) > 0`,
    ),
    /** A linha do tempo lê por tratativa, ordenada — sem este índice ela varre a tabela inteira. */
    index('trip_occurrence_case_events_company_case_occurred_at_idx').on(
      table.companyId,
      table.caseId,
      table.occurredAt,
      table.id,
    ),
  ],
)

/**
 * Spec 164 T16 (RF22, movida da T1 pela revisão do `architect`): o acerto por item de uma tratativa
 * decidida `goods_paid`. Chaveia pela **tratativa** (`case_id`), não pela ocorrência — o acerto não
 * existe sem decisão, e a T17 lê esta tabela para somar a cobrança que alimenta `delivery_charges`.
 *
 * ⚠️ **Sem FK composta para `trip_document_occurrence_products`** (tentação recusada, mesma razão de
 * `trip_occurrence_cases`): a ocorrência antiga e a do WhatsApp gravam só `product_code` solto, e a
 * nota inteira grava `''` — nenhuma chave composta serve às três formas.
 *
 * `product_code = ''` é a linha da **nota inteira** (avaria total), e precisa ser aceita — um
 * validador que exigisse casar contra a tabela de itens recusaria o caso mais comum.
 */
export const tripOccurrenceItemSettlements = pgTable(
  'trip_occurrence_item_settlements',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid('company_id').notNull(),
    caseId: uuid('case_id').notNull(),
    productCode: text('product_code').notNull().default(''),
    amount: numeric({ precision: 14, scale: 4 }).notNull(),
    amountSource: text('amount_source').notNull().$type<TripOccurrenceSettlementAmountSource>(),
    payerKind: text('payer_kind').notNull().$type<TripOccurrenceSettlementPayerKind>(),
    /** Só preenchido quando `payerKind = 'driver'` — ver o CHECK de par abaixo. */
    payerId: uuid('payer_id'),
    reimbursedAt: timestamp('reimbursed_at', { withTimezone: true }),
    reimbursedByUserId: uuid('reimbursed_by_user_id'),
    recordedByUserId: uuid('recorded_by_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('trip_occurrence_item_settlements_company_id_id_unique').on(table.companyId, table.id),
    /** Um acerto por item da ocorrência — substituir a lista é `delete` + `insert`, nunca duplicar. */
    unique('trip_occurrence_item_settlements_company_case_product_unique').on(
      table.companyId,
      table.caseId,
      table.productCode,
    ),
    foreignKey({
      columns: [table.companyId],
      foreignColumns: [companies.id],
      name: 'trip_occurrence_item_settlements_company_id_companies_id_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.caseId],
      foreignColumns: [tripOccurrenceCases.companyId, tripOccurrenceCases.id],
      name: 'trip_occurrence_item_settlements_company_case_fk',
    })
      .onDelete('cascade')
      .onUpdate('cascade'),
    foreignKey({
      columns: [table.companyId, table.payerId],
      foreignColumns: [fleetDrivers.companyId, fleetDrivers.id],
      name: 'trip_occurrence_item_settlements_company_driver_fk',
    })
      .onDelete('restrict')
      .onUpdate('cascade'),
    /**
     * Spec 156 T15 (achado repetido): FK sem índice faz renumerar/apagar motorista varrer a tabela.
     * Parcial: só `driver` preenche a coluna.
     */
    index('trip_occurrence_item_settlements_company_driver_idx')
      .on(table.companyId, table.payerId)
      .where(sql`${table.payerId} is not null`),
    check(
      'trip_occurrence_item_settlements_amount_source_check',
      sql`${table.amountSource} in (${raw(inList(TRIP_OCCURRENCE_SETTLEMENT_AMOUNT_SOURCES))})`,
    ),
    check(
      'trip_occurrence_item_settlements_payer_kind_check',
      sql`${table.payerKind} in (${raw(inList(TRIP_OCCURRENCE_SETTLEMENT_PAYER_KINDS))})`,
    ),
    /** Só `driver` tem cadastro nesta tabela — `payer_id` é o par exato dele. */
    check(
      'trip_occurrence_item_settlements_payer_id_check',
      sql`(${table.payerKind} = 'driver') = (${table.payerId} is not null)`,
    ),
    /** `carrier` é a própria transportadora — ela não se ressarce de si mesma. */
    check(
      'trip_occurrence_item_settlements_reimbursement_check',
      sql`${table.payerKind} <> 'carrier' or ${table.reimbursedAt} is null`,
    ),
    check(
      'trip_occurrence_item_settlements_reimbursed_by_check',
      sql`(${table.reimbursedAt} is null) = (${table.reimbursedByUserId} is null)`,
    ),
    /** Dinheiro é `Decimal`: zero ou negativo é lançamento que ninguém precisava fazer. */
    check('trip_occurrence_item_settlements_amount_check', sql`${table.amount} > 0`),
  ],
)
