/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { TRACTOR_UNIT_VEHICLE_TYPE } from '../../shared/vehicle-type.constant.js'
import { assertTripDocumentReference } from '../domain/trip.policy.js'
import { TRIP_FIELD_CHANNELS } from '../domain/trip-field-channel.constant.js'
import { checkTripAcceptsTrailer } from '../domain/trip-trailer.policy.js'
import {
  TRIP_ACTION,
  checkTripAcceptsLinkage,
  checkTripTransition,
} from '../domain/trip-state.policy.js'
import { checkTripCloseRequiresReason } from '../domain/trip-close.policy.js'
import {
  TripCloseReasonRequiredError,
  TripDocumentAlreadyDeliveredError,
  TripDocumentAlreadyReleasedError,
  TripDocumentNotFoundError,
  TripNotFoundError,
  TripStopHasDeliveredDocumentError,
  TripStopNotFoundError,
  TripStateTransitionNotAllowedError,
  TripTrailerInUseError,
  TripTrailerNotATrailerError,
  TripTrailerRequiresTractorError,
  TripVehicleNotFoundError,
} from '../domain/trip.error.js'
import {
  freezeTripRouteGracefully,
  type TripRouteFreezeLogger,
} from './freeze-trip-route-gracefully.js'
import {
  orderDraftTripStopsGracefully,
  snapshotStopIdsGracefully,
} from './order-draft-trip-stops-gracefully.js'
import type { OrderDraftTripStops } from './order-draft-trip-stops.use-case.js'
import type { PlanTripRouteTollFreezer } from './plan-trip-route.use-case.js'
import type {
  LinkTripDocumentsAfterDispatchInput,
  LinkTripDocumentsAfterDispatchResponse,
} from './trip-document-link-after-dispatch.types.js'
import type { TransferTripCrewInput, TransferTripCrewResult } from './trip-crew-transfer.types.js'
import type { TripListOccupancy } from '../domain/trip-list-occupancy.policy.js'
import { TRIP_LIST_ENRICHMENT_LOG } from './trip-list-enrichment.constant.js'
import type { TripListFinancials } from './read-trip-list-financials.use-case.js'
import type { TripAmounts } from './read-trip-revenue-totals.use-case.js'
import { resolveTripCrewForCreation, resolveTripVehicleForCreation } from './trip-crew.service.js'
import type {
  TripCompanyContext,
  TripDetail,
  TripDocument,
  TripFilters,
  TripPage,
  TripRepositoryPort,
} from './trip.port.js'

export type CreateTripInput = {
  readonly context: TripCompanyContext
  /**
   * Spec 143 D4: ausente é "sugere pela duração estimada" — decisão da política, não daqui.
   * `| undefined` explícito porque o corpo chega direto do zod (`z.number().int().optional()`),
   * que sempre tipa o campo assim sob `exactOptionalPropertyTypes` — nunca `.default()` aqui.
   */
  readonly dailyAllowanceDays?: number | undefined
  readonly driverIds: readonly string[]
  /** Spec 149 (ADR-0065): ajudantes da tripulação — opcional, entram depois dos motoristas. */
  readonly helperIds?: readonly string[]
  /** Spec 327: valor combinado por pessoa (`driverId` → decimal). Chave fora da tripulação é descartada. */
  readonly paidAmounts?: Readonly<Record<string, string>> | undefined
  /** Spec 217 RF2: ausente é "sem veículo ainda" — a viagem nasce `awaiting_crew` (D1). */
  readonly vehicleId?: string | undefined
}

export type CloseTripInput = {
  readonly context: TripCompanyContext
  readonly correlationId: string
  readonly ipAddress: string
  /** Spec 156 T8c: obrigatório só quando a viagem tem nota em aberto — a política decide isso. */
  readonly reason: string | null
  readonly tripId: string
}

export type GetTripInput = {
  readonly context: TripCompanyContext
  readonly tripId: string
}

export type ListTripsInput = {
  readonly context: TripCompanyContext
  readonly cursor: string | null
  readonly direction?: 'backward' | 'forward'
  readonly offset?: number
  readonly filters?: TripFilters
  /**
   * Spec 259: custo e margem só se calculam para quem pode vê-los (`trip.financials`). Ausente é
   * `false` — quem não pediu não paga pela conta.
   */
  readonly includeFinancials?: boolean
  readonly limit: number
}

export type LinkTripDocumentInput = {
  readonly context: TripCompanyContext
  readonly freightCalculationId: string | null
  readonly nfeDocumentId: string | null
  /**
   * Spec 323: `false` quando quem chama vincula várias notas em seguida e ordena uma vez no fim (o aceite da sugestão
   * multiveículo). Ausente é `true`: a nota avulsa reordena as paradas.
   */
  readonly orderStops?: boolean
  readonly tripId: string
}

export type RetireTripStopInput = {
  readonly context: TripCompanyContext
  readonly note?: string
  readonly stopId: string
  readonly tripId: string
}

export type ReleaseTripDocumentInput = {
  readonly context: TripCompanyContext
  readonly documentId: string
  readonly tripId: string
}

export type UpdateTripCrewInput = {
  readonly context: TripCompanyContext
  readonly driverIds: readonly string[]
  /** Spec 149: lista completa de ajudantes — a tripulação é regravada inteira. */
  readonly helperIds?: readonly string[]
  readonly tripId: string
  readonly vehicleId: string | undefined
}

export type SetTripTrailerInput = {
  readonly context: TripCompanyContext
  readonly trailerVehicleId: string | null
  readonly tripId: string
}

export type TripUseCase = {
  close(input: CloseTripInput): Promise<TripDetail>
  create(input: CreateTripInput): Promise<TripDetail>
  get(input: GetTripInput): Promise<TripDetail>
  linkDocument(input: LinkTripDocumentInput): Promise<TripDocument>
  linkDocumentsAfterDispatch(
    input: LinkTripDocumentsAfterDispatchInput,
  ): Promise<LinkTripDocumentsAfterDispatchResponse>
  list(input: ListTripsInput): Promise<TripPage>
  releaseDocument(input: ReleaseTripDocumentInput): Promise<TripDocument>
  /** Retira a parada do rascunho: desvincula de uma vez todas as notas vivas dela. */
  retireStop(input: RetireTripStopInput): Promise<readonly TripDocument[]>
  updateCrew(input: UpdateTripCrewInput): Promise<TripDetail>
  setTrailer(input: SetTripTrailerInput): Promise<TripDetail>
  transferCrew(input: TransferTripCrewInput): Promise<TransferTripCrewResult>
}

export function createTripUseCase(dependencies: {
  /** O expurgo do rastro ao vivo no fechamento (ADR-0050 §5). */
  readonly locations: {
    purgeByTrip(input: { readonly companyId: string; readonly tripId: string }): Promise<void>
  }
  /**
   * Quanto a carga vale e quanto ela rende, por viagem da página. Opcional porque a listagem tem de
   * continuar respondendo sem ela — a coluna some, a tela não.
   */
  readonly amounts?: {
    read(input: {
      readonly companyId: string
      readonly tripIds: readonly string[]
    }): Promise<ReadonlyMap<string, TripAmounts>>
  }
  /**
   * Spec 259: custo e margem por viagem da página, em lote. Opcional pelo mesmo motivo de `amounts`.
   */
  readonly financials?: {
    read(input: {
      readonly companyId: string
      readonly tripIds: readonly string[]
    }): Promise<ReadonlyMap<string, TripListFinancials>>
  }
  /**
   * Spec 259: a ocupação por viagem da página, em lote. Opcional pelo mesmo motivo de `amounts`: a
   * lista continua respondendo sem ela.
   */
  readonly occupancies?: {
    read(input: {
      readonly companyId: string
      readonly tripIds: readonly string[]
    }): Promise<ReadonlyMap<string, TripListOccupancy | null>>
  }
  readonly repository: TripRepositoryPort
  /** T704 L7: a falha do congelamento vira aviso com os ids, nunca silêncio. */
  readonly logger?: TripRouteFreezeLogger
  /** Spec 153 D6: viagem ainda não despachada recalcula com `cheapest`. Ausente, comportamento igual a antes. */
  readonly routeFreezer?: PlanTripRouteTollFreezer
  /** Spec 323: ordena as paradas pela estrada depois de vincular uma nota. Ausente, a ordem é a de chegada. */
  readonly stopOrderer?: OrderDraftTripStops
  /**
   * Spec 349 T2b (D12): as notas que entraram depois do despacho (spec 257), já comitadas. Dispara e esquece; quem
   * implementa nunca lança. Ausente, o vínculo tardio não envia o XML sozinho.
   */
  readonly onDocumentsLinkedAfterDispatch?: (input: {
    readonly companyId: string
    readonly tripDocumentIds: readonly string[]
    readonly tripId: string
  }) => void
}): TripUseCase {
  const { logger, repository, routeFreezer } = dependencies

  return {
    async close({ context, correlationId, ipAddress, reason, tripId }) {
      const trip = await findTripOrThrow({ companyId: context.companyId, repository, tripId })

      /**
       * Spec 158 T12 (PERGUNTAS-ABERTAS #28): `close` passa pela mesma máquina de estados das
       * demais transições manuais — sem isso, `cancelled → completed` era aceito.
       */
      const transition = checkTripTransition({
        action: TRIP_ACTION.close,
        hasRoute: false,
        tripStatus: trip.status,
      })
      if (transition.outcome === 'blocked') {
        throw new TripStateTransitionNotAllowedError(transition.reason)
      }
      if (transition.outcome === 'unchanged') return trip

      if (reason === null && checkTripCloseRequiresReason(trip.documents)) {
        throw new TripCloseReasonRequiredError()
      }

      const closed = await repository.close({
        actorUserId: context.userId,
        channel: TRIP_FIELD_CHANNELS.backoffice,
        closeReason: reason,
        companyId: context.companyId,
        correlationId,
        ipAddress,
        onBehalfOfDriverId: null,
        tripId,
      })
      if (closed === null) throw new TripNotFoundError()

      /**
       * ADR-0050 §5: **o rastro morre com a viagem.** Fora da transição de propósito, como o
       * congelamento do resultado financeiro (ADR-0049): apagar dentro dela seguraria o fechamento
       * por uma varredura de tabela que só o portal lê. O que sobrevive é o carimbo da entrega.
       */
      await dependencies.locations.purgeByTrip({ companyId: context.companyId, tripId })

      return closed
    },

    async create({ context, dailyAllowanceDays, driverIds, helperIds, paidAmounts, vehicleId }) {
      const companyId = context.companyId
      /**
       * Spec 217 RF2/RF3 (D1): `vehicleId` ausente é "sem veículo ainda" — `vehicle` sai `null` sem
       * consultar o repositório, e o status de nascimento (`resolveCrewStatus`, aplicado pelo
       * repositório) deriva daí. Um `vehicleId` **informado** e não encontrado continua erro: essa
       * distinção é o que `resolveTripVehicleForCreation` resolve.
       */
      const vehicle = await resolveTripVehicleForCreation({ companyId, repository, vehicleId })
      const resolvedCrew = await resolveTripCrewForCreation({
        companyId,
        driverIds,
        ...(helperIds === undefined ? {} : { helperIds }),
        repository,
      })
      const crew = resolvedCrew.map((line) => {
        const paidAmount = paidAmounts?.[line.driverId]
        return paidAmount === undefined ? line : { ...line, paidAmount }
      })
      /**
       * Feature 147 T10: a carreta padrão só se aplica quando a viagem já nasce com veículo — sem
       * ele não há cavalo para consultar `defaultTrailerVehicleId`.
       */
      const trailerVehicleId =
        vehicle === null
          ? null
          : await resolveDefaultTrailerForCreation({ companyId, repository, vehicle })
      return repository.create({
        actorUserId: context.userId,
        channel: TRIP_FIELD_CHANNELS.backoffice,
        companyId,
        crew,
        ...(dailyAllowanceDays === undefined ? {} : { dailyAllowanceDays }),
        trailerVehicleId,
        vehicleId: vehicle === null ? null : vehicle.id,
      })
    },

    async get({ context, tripId }) {
      return findTripOrThrow({ companyId: context.companyId, repository, tripId })
    },

    async linkDocument({ context, freightCalculationId, nfeDocumentId, orderStops, tripId }) {
      assertTripDocumentReference({ freightCalculationId, nfeDocumentId })
      const companyId = context.companyId
      await assertTripOpen({ companyId, repository, tripId })
      const stopOrderScope = {
        companyId,
        ...(logger === undefined ? {} : { logger }),
        orderer: orderStops === false ? undefined : dependencies.stopOrderer,
        tripId,
      }
      const knownStopIds = await snapshotStopIdsGracefully(stopOrderScope)
      const linked = await repository.linkDocument({
        actorUserId: context.userId,
        companyId,
        freightCalculationId,
        nfeDocumentId,
        tripId,
      })
      await orderDraftTripStopsGracefully({ ...stopOrderScope, knownStopIds })
      await freezeRouteGracefully({ companyId, logger, routeFreezer, tripId })
      return linked
    },

    /**
     * Spec 257: acrescenta notas soltas a uma viagem que já saiu — rota, snapshot, pedágio e ETA ficam
     * como estavam. A janela aqui é a checagem prévia (UX); o repositório a reconfere sob lock.
     */
    async linkDocumentsAfterDispatch({
      context,
      correlationId,
      ipAddress,
      nfeDocumentIds,
      reason,
      tripId,
    }) {
      const companyId = context.companyId
      const trip = await findTripOrThrow({ companyId, repository, tripId })

      const transition = checkTripTransition({
        action: TRIP_ACTION.linkDocumentsAfterDispatch,
        hasRoute: false,
        tripStatus: trip.status,
      })
      if (transition.outcome === 'blocked') {
        throw new TripStateTransitionNotAllowedError(transition.reason)
      }

      const link = await repository.linkDocumentsAfterDispatch({
        actorUserId: context.userId,
        channel: TRIP_FIELD_CHANNELS.backoffice,
        companyId,
        correlationId,
        ipAddress,
        nfeDocumentIds,
        reason,
        tripId,
      })
      if (link === null) throw new TripNotFoundError()
      if (link.linked.length > 0) {
        dependencies.onDocumentsLinkedAfterDispatch?.({
          companyId,
          tripDocumentIds: link.linked.map((document) => document.tripDocumentId),
          tripId,
        })
      }
      return { link, trip: await findTripOrThrow({ companyId, repository, tripId }) }
    },

    async list({ context, cursor, direction, filters, includeFinancials, limit, offset }) {
      const page = await repository.list({
        companyId: context.companyId,
        cursor,
        ...(direction === undefined ? {} : { direction }),
        ...(offset === undefined ? {} : { offset }),
        ...(filters === undefined ? {} : { filters }),
        limit,
      })

      return enrichTripPage({
        companyId: context.companyId,
        dependencies,
        includeFinancials: includeFinancials === true,
        page,
      })
    },

    async releaseDocument({ context, documentId, tripId }) {
      const companyId = context.companyId
      await assertTripOpen({ companyId, repository, tripId })

      const document = await findTripDocumentOrThrow({ companyId, documentId, repository, tripId })
      if (document.deliveredAt !== null) throw new TripDocumentAlreadyDeliveredError()
      if (document.releasedAt !== null) throw new TripDocumentAlreadyReleasedError()

      const released = await repository.releaseDocument({
        actor: { channel: TRIP_FIELD_CHANNELS.backoffice, userId: context.userId },
        companyId,
        documentId,
        tripId,
      })
      // Corrida rara: a nota foi entregue/liberada entre a leitura acima e este update.
      if (released === null) throw new TripDocumentAlreadyDeliveredError()
      await freezeRouteGracefully({ companyId, logger, routeFreezer, tripId })
      return released
    },

    async retireStop({ context, note, stopId, tripId }) {
      const companyId = context.companyId
      await assertTripOpen({ companyId, repository, tripId })

      const result = await repository.retireStop({
        actor: { channel: TRIP_FIELD_CHANNELS.backoffice, userId: context.userId },
        companyId,
        ...(note === undefined ? {} : { note }),
        stopId,
        tripId,
      })
      if (result === null) throw new TripStopNotFoundError()
      if (result.hasDeliveredDocument) throw new TripStopHasDeliveredDocumentError()

      await freezeRouteGracefully({ companyId, logger, routeFreezer, tripId })
      return result.released
    },

    /**
     * Spec 216: define a tripulação de `awaiting_crew` (vira `draft`) ou troca a de uma viagem já
     * `draft` — antes do roteiro planejado, nada calculado a partir do veículo (pedágio) foi
     * congelado ainda. `checkTripTransition` aqui é a checagem prévia (UX); `repository.updateCrew`
     * reconfere sob lock, porque este status é anterior à transação (mesmo padrão de `close`).
     */
    async updateCrew({ context, driverIds, helperIds, tripId, vehicleId }) {
      const companyId = context.companyId
      const trip = await findTripOrThrow({ companyId, repository, tripId })

      /**
       * Spec 217 D1: a checagem prévia usa o par **pedido**, não o resolvido — resolver antes só
       * para checar mudaria a precedência do erro (veículo inexistente passaria à frente de viagem
       * em separação). Quem decide de verdade é `repository.updateCrew`, sob lock, com os valores já
       * resolvidos.
       */
      const transition = checkTripTransition({
        action: TRIP_ACTION.defineCrew,
        crew: { hasDriver: driverIds.length > 0, hasVehicle: vehicleId !== undefined },
        /**
         * `TripDetail` não expõe o carimbo do congelamento, e esta checagem é só UX: para `defineCrew`
         * o bloqueio não depende de `hasRoute`, só o status resultante — e quem o grava é a checagem
         * sob lock no repositório, que lê a coluna de verdade. O status serve de aproximação aqui.
         */
        hasRoute: trip.status === 'route_planned',
        tripStatus: trip.status,
        /**
         * Spec 217 D3-ter: normalizado para `null` dos dois lados — pedir a troca **sem** veículo numa
         * viagem que tem um é trocar o veículo (para nenhum), e o roteiro morre igual.
         */
        vehicleChanged: (vehicleId ?? null) !== (trip.vehicleId ?? null),
      })
      if (transition.outcome === 'blocked') {
        throw new TripStateTransitionNotAllowedError(transition.reason)
      }

      const vehicle = await resolveTripVehicleForCreation({ companyId, repository, vehicleId })
      const crew = await resolveTripCrewForCreation({
        companyId,
        driverIds,
        ...(helperIds === undefined ? {} : { helperIds }),
        repository,
      })

      const updated = await repository.updateCrew({
        actorUserId: context.userId,
        channel: TRIP_FIELD_CHANNELS.backoffice,
        companyId,
        crew,
        tripId,
        vehicleId: vehicle?.id ?? null,
      })
      if (updated === null) throw new TripNotFoundError()
      return updated
    },

    /**
     * Spec 249: passa a viagem que já saiu para outra tripulação, sem tocar em veículo, rota, valor
     * de frete nem status. A janela aqui é a checagem prévia (UX); `repository.transferCrew` a
     * reconfere sob lock e decide se o pedido muda alguma coisa.
     */
    async transferCrew({
      context,
      correlationId,
      driverIds,
      helperIds,
      ipAddress,
      reason,
      tripId,
    }) {
      const companyId = context.companyId
      const trip = await findTripOrThrow({ companyId, repository, tripId })

      const transition = checkTripTransition({
        action: TRIP_ACTION.transferCrew,
        hasRoute: false,
        tripStatus: trip.status,
      })
      if (transition.outcome === 'blocked') {
        throw new TripStateTransitionNotAllowedError(transition.reason)
      }

      const crew = await resolveTripCrewForCreation({ companyId, driverIds, helperIds, repository })
      const transferred = await repository.transferCrew({
        actorUserId: context.userId,
        channel: TRIP_FIELD_CHANNELS.backoffice,
        companyId,
        correlationId,
        crew,
        ipAddress,
        reason,
        tripId,
      })
      if (transferred === null) throw new TripNotFoundError()
      return transferred
    },

    async setTrailer({ context, tripId, trailerVehicleId }) {
      const companyId = context.companyId
      const trip = await findTripOrThrow({ companyId, repository, tripId })

      const traction =
        trip.vehicleId === null
          ? null
          : await repository.findVehicle({ companyId, vehicleId: trip.vehicleId })
      const outcome = checkTripAcceptsTrailer({
        currentTrailerVehicleId: trip.trailer?.id ?? null,
        nextTrailerVehicleId: trailerVehicleId,
        tractionVehicleType: traction?.vehicleType ?? '',
        tripStatus: trip.status,
      })
      if (outcome.outcome === 'unchanged') return trip
      if (outcome.outcome === 'blocked')
        throw new TripStateTransitionNotAllowedError(outcome.reason)
      if (outcome.outcome === 'requiresTractor') throw new TripTrailerRequiresTractorError()

      if (trailerVehicleId !== null) {
        const trailer = await repository.findVehicle({ companyId, vehicleId: trailerVehicleId })
        if (trailer === null) throw new TripVehicleNotFoundError()
        if (trailer.role !== 'trailer' || trailer.status !== 'active') {
          throw new TripTrailerNotATrailerError()
        }
        const inUse = await repository.isTrailerInOpenTrip({
          companyId,
          excludingTripId: tripId,
          vehicleId: trailerVehicleId,
        })
        if (inUse) throw new TripTrailerInUseError()
      }

      const updated = await repository.setTrailer({ companyId, tripId, trailerVehicleId })
      if (updated === null) throw new TripNotFoundError()
      return updated
    },
  }
}

/**
 * D6/D5: vincular ou desvincular muda o conjunto de paradas — a rota gravada descreve uma
 * sequência que não existe mais, e a transação do vínculo já a apagou (T704 M1). O congelamento
 * roda **depois** da escrita principal e nunca a derruba.
 */
type TripPageEnrichmentDependencies = Pick<
  Parameters<typeof createTripUseCase>[0],
  'amounts' | 'financials' | 'logger' | 'occupancies'
>

/**
 * O que a linha da lista ganha além da viagem: receita (`amounts`), custo e margem, ocupação.
 *
 * A conta de dinheiro é **opcional por dependência**, não por flag: instalação que não a injeta
 * continua listando viagem com `amounts: null`, e a tela imprime a coluna vazia em vez de quebrar. É o
 * mesmo desenho da porta de notificação do worker.
 *
 * ⚠️ Custo e ocupação são **refinamento** (code-standart §15): cada bloco falha sozinho, com aviso só de
 * ids, e a página sai sem ele — nunca pior do que era sem eles. A receita segue propagando a falha,
 * como sempre fez.
 */
async function enrichTripPage(input: {
  readonly companyId: string
  readonly dependencies: TripPageEnrichmentDependencies
  readonly includeFinancials: boolean
  readonly page: TripPage
}): Promise<TripPage> {
  const { companyId, dependencies, page } = input
  const tripIds = page.items.map((trip) => trip.id)
  const amounts = await dependencies.amounts?.read({ companyId, tripIds })
  const [financialsResult, occupanciesResult] = await Promise.allSettled([
    input.includeFinancials ? dependencies.financials?.read({ companyId, tripIds }) : undefined,
    dependencies.occupancies?.read({ companyId, tripIds }),
  ])
  const financials = settledOrWarn({
    code: TRIP_LIST_ENRICHMENT_LOG.financialsBlockFailed,
    companyId,
    logger: dependencies.logger,
    result: financialsResult,
    tripIds,
  })
  const occupancies = settledOrWarn({
    code: TRIP_LIST_ENRICHMENT_LOG.occupancyBlockFailed,
    companyId,
    logger: dependencies.logger,
    result: occupanciesResult,
    tripIds,
  })
  if (amounts === undefined && occupancies === undefined) return page

  return {
    ...page,
    items: page.items.map((trip) => ({
      ...trip,
      ...(amounts === undefined
        ? {}
        : {
            amounts: mergeTripAmounts({
              amounts: amounts.get(trip.id) ?? null,
              financials: financials?.get(trip.id),
            }),
          }),
      ...(occupancies?.has(trip.id) === true
        ? { occupancy: occupancies.get(trip.id) ?? null }
        : {}),
    })),
  }
}

/** O valor do bloco que deu certo; o que falhou vira aviso só de ids e código, e some da página. */
function settledOrWarn<TValue>(input: {
  readonly code: string
  readonly companyId: string
  readonly logger: TripRouteFreezeLogger | undefined
  readonly result: PromiseSettledResult<TValue | undefined>
  readonly tripIds: readonly string[]
}): TValue | undefined {
  if (input.result.status === 'fulfilled') return input.result.value

  input.logger?.warn(input.code, {
    companyId: input.companyId,
    errorName: input.result.reason instanceof Error ? input.result.reason.name : 'unknown',
    tripIds: input.tripIds,
  })

  return undefined
}

/** Custo e margem só se somam à linha que já tem receita: sem `amounts` não há o que completar. */
function mergeTripAmounts(input: {
  readonly amounts: TripAmounts | null
  readonly financials: TripListFinancials | undefined
}): TripAmounts | null {
  if (input.amounts === null || input.financials === undefined) return input.amounts

  return { ...input.amounts, ...input.financials }
}

async function freezeRouteGracefully(input: {
  readonly companyId: string
  readonly logger: TripRouteFreezeLogger | undefined
  readonly routeFreezer: PlanTripRouteTollFreezer | undefined
  readonly tripId: string
}): Promise<void> {
  await freezeTripRouteGracefully({
    companyId: input.companyId,
    freezer: input.routeFreezer,
    ...(input.logger === undefined ? {} : { logger: input.logger }),
    tripId: input.tripId,
  })
}

/**
 * Feature 147 D3: a carreta padrão é só sugestão — se ela já estiver em viagem aberta, não existir
 * mais nesta empresa, tiver deixado de ser carreta ativa, ou o cavalo não a tiver mais como padrão,
 * a viagem nasce sem carreta (`null`), nunca com erro: o despacho barra depois com
 * `TRIP_TRAILER_REQUIRED` (T18, revisão — a leitura antiga confiava cegamente no ponteiro).
 */
async function resolveDefaultTrailerForCreation(input: {
  readonly companyId: string
  readonly repository: TripRepositoryPort
  readonly vehicle: {
    readonly defaultTrailerVehicleId: string | null
    readonly vehicleType: string
  }
}): Promise<string | null> {
  const { defaultTrailerVehicleId } = input.vehicle
  if (defaultTrailerVehicleId === null || input.vehicle.vehicleType !== TRACTOR_UNIT_VEHICLE_TYPE) {
    return null
  }

  const trailer = await input.repository.findVehicle({
    companyId: input.companyId,
    vehicleId: defaultTrailerVehicleId,
  })
  if (trailer === null || trailer.role !== 'trailer' || trailer.status !== 'active') return null

  const inUse = await input.repository.isTrailerInOpenTrip({
    companyId: input.companyId,
    vehicleId: defaultTrailerVehicleId,
  })
  return inUse ? null : defaultTrailerVehicleId
}

async function findTripOrThrow(input: {
  readonly companyId: string
  readonly repository: TripRepositoryPort
  readonly tripId: string
}): Promise<TripDetail> {
  const trip = await input.repository.findById({ companyId: input.companyId, tripId: input.tripId })
  if (trip === null) throw new TripNotFoundError()
  return trip
}

/**
 * ADR-0043 §2, T013: vincular e desvincular selam a partir de `dispatched`, não só em `completed`
 * — a mesma porta de não-retorno de `separate`/`load` (T006), aplicada aqui via
 * `checkTripAcceptsLinkage` para não duplicar a lista de estados terminais em dois lugares.
 */
async function assertTripOpen(input: {
  readonly companyId: string
  readonly repository: TripRepositoryPort
  readonly tripId: string
}): Promise<void> {
  const trip = await findTripOrThrow(input)
  const reason = checkTripAcceptsLinkage(trip.status)
  if (reason !== null) throw new TripStateTransitionNotAllowedError(reason)
}

async function findTripDocumentOrThrow(input: {
  readonly companyId: string
  readonly documentId: string
  readonly repository: TripRepositoryPort
  readonly tripId: string
}): Promise<TripDocument> {
  const document = await input.repository.findDocumentById({
    companyId: input.companyId,
    documentId: input.documentId,
    tripId: input.tripId,
  })
  if (document === null) throw new TripDocumentNotFoundError()
  return document
}
