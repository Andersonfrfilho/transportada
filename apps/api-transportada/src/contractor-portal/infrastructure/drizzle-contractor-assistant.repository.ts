/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.2: o que os respondedores do assistente leem. Cada método delega a uma consulta que o portal já usa
 * (lista, resumo, relatório, ocorrências, comprovantes) ou à busca por número; o recorte chega inteiro e a empresa vem
 * só do contexto autenticado.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'

import type {
  ContractorAssistantDataPort,
  ContractorAssistantScopeParams,
} from '../application/assistant/contractor-assistant.types.js'
import { ASSISTANT_NOTE_MATCH_LIMIT } from '../domain/assistant/assistant.constant.js'
import { resolveContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'
import { listContractorScopeCities } from './contractor-assistant-city.query.js'
import {
  summarizeDeliveryHoursForCity,
  summarizeReturnsByReason,
} from './contractor-delivery-breakdown.query.js'
import {
  summarizeContractorDeliveries,
  summarizeContractorDeliveryTimes,
} from './contractor-delivery-summary.query.js'
import {
  findContractorDeliveriesByNumber,
  listContractorDeliveryPage,
} from './contractor-delivery.query.js'
import {
  countContractorOpenOccurrences,
  listContractorOccurrences,
  summarizeContractorOccurrencesByType,
} from './contractor-occurrence.query.js'
import { DrizzleContractorDeliveryProofRepository } from './drizzle-contractor-delivery-proof.repository.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']
type Params<TMethod extends keyof ContractorAssistantDataPort> = Parameters<
  ContractorAssistantDataPort[TMethod]
>[0]

/** Ocorrências de uma nota: o teto só protege de dado anômalo; uma nota tem poucas. */
const NOTE_OCCURRENCE_LIMIT = 50

export class DrizzleContractorAssistantRepository implements ContractorAssistantDataPort {
  private readonly proofs: DrizzleContractorDeliveryProofRepository

  public constructor(private readonly database: Database) {
    this.proofs = new DrizzleContractorDeliveryProofRepository(database)
  }

  public readonly findDeliveriesByNumber = (input: Params<'findDeliveriesByNumber'>) =>
    findContractorDeliveriesByNumber(this.database, {
      companyId: input.context.companyId,
      limit: ASSISTANT_NOTE_MATCH_LIMIT,
      note: input.note,
      scope: input.scope,
    })

  /** O período padrão da lista do portal: a caminho entra sempre; atrasada já entregue, só a dos últimos 30 dias. */
  public readonly listDeliveries = async (input: Params<'listDeliveries'>) => {
    const period = resolveContractorDeliveryPeriod({}, input.now)
    if (period === null) throw new Error('the default contractor period is always valid')
    const page = await listContractorDeliveryPage(this.database, {
      after: undefined,
      companyId: input.context.companyId,
      destination: input.city ?? undefined,
      estimatedArrival: input.estimatedArrival ?? undefined,
      limit: input.limit,
      now: input.now,
      period,
      scope: input.scope,
      status: input.status,
    })
    return { deliveries: page.deliveries, hasMore: page.last !== undefined }
  }

  public readonly listNoteOccurrences = (input: Params<'listNoteOccurrences'>) =>
    listContractorOccurrences(this.database, {
      companyId: input.context.companyId,
      limit: NOTE_OCCURRENCE_LIMIT,
      nfeDocumentIds: input.documentIds,
      scope: input.scope,
    })

  public readonly listNoteProofs = (input: Params<'listNoteProofs'>) =>
    this.proofs.listDocumentProofs({
      companyId: input.context.companyId,
      nfeDocumentIds: input.documentIds,
    })

  /** A fonte do cache de cidades (`createContractorAssistantCityCache`). */
  public readonly listScopeCities = (input: ContractorAssistantScopeParams) =>
    listContractorScopeCities(this.database, {
      companyId: input.context.companyId,
      scope: input.scope,
    })

  public readonly summarizeCityDeliveryTime = (input: Params<'summarizeCityDeliveryTime'>) =>
    summarizeDeliveryHoursForCity(this.database, {
      city: input.city,
      companyId: input.context.companyId,
      period: input.period,
      scope: input.scope,
    })

  public readonly summarizeOpenOccurrences = async (input: Params<'summarizeOpenOccurrences'>) => {
    const companyId = input.context.companyId
    const [open, byType] = await Promise.all([
      countContractorOpenOccurrences(this.database, {
        companyId,
        from: input.period.from,
        scope: input.scope,
        until: input.period.until,
      }),
      summarizeContractorOccurrencesByType(this.database, {
        companyId,
        from: input.period.from,
        scope: input.scope,
        until: input.period.until,
      }),
    ])
    return { byType, open }
  }

  public readonly summarizePeriod = async (input: Params<'summarizePeriod'>) => {
    const scoped = {
      companyId: input.context.companyId,
      now: input.now,
      period: input.period,
      scope: input.scope,
    }
    const [counts, times] = await Promise.all([
      summarizeContractorDeliveries(this.database, scoped),
      summarizeContractorDeliveryTimes(this.database, scoped),
    ])
    return { ...counts, times }
  }

  public readonly summarizeReturns = (input: Params<'summarizeReturns'>) =>
    summarizeReturnsByReason(this.database, {
      companyId: input.context.companyId,
      period: input.period,
      scope: input.scope,
    })
}
