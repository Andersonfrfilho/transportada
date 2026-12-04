/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, eq } from 'drizzle-orm'

import { contractors } from '../../database/delivery-client.schema.js'

import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import type {
  ContractorBreakdownList,
  ContractorDeliveryBreakdowns,
  ContractorDeliveryHoursRow,
} from '../application/contractor-delivery-breakdown.types.js'
import type {
  ContractorOccurrenceStages,
  ContractorRecipientDwell,
} from '../application/contractor-delivery-timing.types.js'
import { ContractorConversationNotAuthorizedError } from '../domain/contractor-portal.error.js'
import type { ContractorDeliveryRoute } from '../domain/contractor-delivery-route.policy.js'
import type {
  ContractorCoverageCity,
  ContractorServedRecipients,
} from '../application/contractor-recommendation.types.js'
import type {
  ContractorDelivery,
  ContractorDeliveryEvents,
  ContractorDeliveryPosition,
  ContractorDeliverySummary,
  ContractorPortalRepositoryPort,
  ContractorScheduleTarget,
} from '../application/contractor-portal.types.js'
import {
  canContractorConverse,
  canContractorUsePickups,
  resolveContractorConversationScope,
  resolveContractorPickupScope,
  resolveContractorScope,
  type ContractorBindingPickups,
  type ContractorScope,
} from '../domain/contractor-scope.policy.js'
import {
  isBatchWithinScope,
  listContractorBatchIds,
  listContractorBindings,
  listContractorProfileCompanies,
} from './contractor-binding.query.js'
import { findContractorDeliveryEvents } from './contractor-delivery-events.query.js'
import {
  findScheduleTargetByAccessKey,
  listContractorDeliveries,
  listContractorDeliveryPage,
} from './contractor-delivery.query.js'
import {
  listStoppedRecipients,
  listTopRecipients,
  previousPeriodOf,
  summarizeDeliveredValueByMonth,
  summarizeDeliveredValueByWeek,
  summarizeDeliveryHoursByCity,
  summarizeOnTimeByCity,
  summarizeOnTimeByRecipient,
  summarizeReturnsByReason,
  summarizeReturnsByRecipient,
} from './contractor-delivery-breakdown.query.js'
import { summarizeContractorOccurrenceStages } from './contractor-occurrence-stage.query.js'
import {
  summarizeArrivalToDeliveryByCity,
  summarizeContractorRecipientDwell,
} from './contractor-recipient-dwell.query.js'
import { listContractorDeliveryRoutes } from './contractor-delivery-route.query.js'
import { listCoverageCities } from './contractor-coverage-city.query.js'
import { listServedRecipients } from './contractor-recommendation.query.js'
import {
  summarizeContractorDeliveries,
  summarizeContractorDeliveryTimes,
} from './contractor-delivery-summary.query.js'
import type { ContractorDeliveryStatusFilter } from './contractor-delivery-stage.support.js'
import {
  countContractorOpenOccurrences,
  summarizeContractorOccurrencesByType,
} from './contractor-occurrence.query.js'
import type { ContractorDeliveryPeriod } from '../domain/contractor-delivery-period.policy.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

export class DrizzleContractorPortalRepository implements ContractorPortalRepositoryPort {
  public constructor(private readonly database: Database) {}

  public async findScheduleTarget(input: {
    readonly accessKey: string
    readonly context: CompanyContext
    readonly scope: ContractorScope
  }): Promise<ContractorScheduleTarget | null> {
    return findScheduleTargetByAccessKey(this.database, {
      accessKey: input.accessKey,
      companyId: input.context.companyId,
      scope: input.scope,
    })
  }

  public async listDeliveryEvents(input: {
    readonly accessKey: string
    readonly context: CompanyContext
    readonly scope: ContractorScope
  }): Promise<ContractorDeliveryEvents | null> {
    return findContractorDeliveryEvents(this.database, {
      accessKey: input.accessKey,
      companyId: input.context.companyId,
      scope: input.scope,
    })
  }

  public async isBatchWithinScope(input: {
    readonly batchId: string
    readonly context: CompanyContext
    readonly scope: ContractorScope
  }): Promise<boolean> {
    return isBatchWithinScope(this.database, {
      batchId: input.batchId,
      companyId: input.context.companyId,
      contractorIds: input.scope.contractorIds,
    })
  }

  public async listBatchIds(input: {
    readonly context: CompanyContext
    readonly limit: number
    readonly scope: ContractorScope
  }): Promise<readonly string[]> {
    return listContractorBatchIds(this.database, {
      companyId: input.context.companyId,
      contractorIds: input.scope.contractorIds,
      limit: input.limit,
    })
  }

  public async listDeliveries(input: {
    readonly context: CompanyContext
    readonly limit: number
    readonly scope: ContractorScope
  }): Promise<readonly ContractorDelivery[]> {
    return listContractorDeliveries(this.database, {
      companyId: input.context.companyId,
      limit: input.limit,
      scope: input.scope,
    })
  }

  public async listDeliveryPage(input: {
    readonly after: ContractorDeliveryPosition | undefined
    readonly context: CompanyContext
    readonly limit: number
    readonly now: Date
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
    readonly search?: string | undefined
    readonly status?: ContractorDeliveryStatusFilter | undefined
  }) {
    return listContractorDeliveryPage(this.database, {
      after: input.after,
      companyId: input.context.companyId,
      limit: input.limit,
      now: input.now,
      period: input.period,
      scope: input.scope,
      search: input.search,
      status: input.status,
    })
  }

  public async listCoverageCities(
    input: Parameters<ContractorPortalRepositoryPort['listCoverageCities']>[0],
  ): Promise<readonly ContractorCoverageCity[]> {
    return listCoverageCities(this.database, {
      companyId: input.context.companyId,
      now: input.now,
      scope: input.scope,
    })
  }

  public async listServedRecipients(
    input: Parameters<ContractorPortalRepositoryPort['listServedRecipients']>[0],
  ): Promise<ContractorServedRecipients> {
    return listServedRecipients(this.database, {
      companyId: input.context.companyId,
      filter: input.filter,
      inactiveDays: input.inactiveDays,
      now: input.now,
      period: input.period,
      scope: input.scope,
    })
  }

  public async listDeliveryRoutes(
    input: Parameters<ContractorPortalRepositoryPort['listDeliveryRoutes']>[0],
  ): Promise<readonly ContractorDeliveryRoute[]> {
    return listContractorDeliveryRoutes(this.database, {
      companyId: input.context.companyId,
      scope: input.scope,
    })
  }

  /** Horas por cidade, com o "cheguei → entreguei" trocado pela conta dos eventos (a mesma do "Tempo no cliente"). */
  private async summarizeHoursWithArrival(
    scoped: Parameters<typeof summarizeDeliveryHoursByCity>[1],
  ): Promise<ContractorBreakdownList<ContractorDeliveryHoursRow>> {
    const [hours, byCity] = await Promise.all([
      summarizeDeliveryHoursByCity(this.database, scoped),
      summarizeArrivalToDeliveryByCity(this.database, scoped),
    ])
    const withArrival = (row: ContractorDeliveryHoursRow): ContractorDeliveryHoursRow => {
      const found = byCity.get(row.label ?? '/')
      return found === undefined || found.samples === 0
        ? row
        : {
            ...row,
            arrivedToDeliveredHours: Math.round((found.minutes / found.samples / 60) * 10) / 10,
            arrivedToDeliveredSamples: found.samples,
          }
    }
    const rows = hours.rows.map(withArrival)
    if (hours.others === null) return { others: null, rows }
    const shown = new Set(hours.rows.map((row) => row.label ?? '/'))
    const rest = [...byCity].filter(([key]) => !shown.has(key))
    const samples = rest.reduce((sum, [, value]) => sum + value.samples, 0)
    const minutes = rest.reduce((sum, [, value]) => sum + value.minutes, 0)

    return {
      others: {
        ...hours.others,
        arrivedToDeliveredHours:
          samples === 0 ? null : Math.round((minutes / samples / 60) * 10) / 10,
        arrivedToDeliveredSamples: samples,
      },
      rows,
    }
  }

  public async summarizeBreakdowns(
    input: Parameters<ContractorPortalRepositoryPort['summarizeBreakdowns']>[0],
  ): Promise<ContractorDeliveryBreakdowns> {
    const scoped = { companyId: input.context.companyId, period: input.period, scope: input.scope }
    const [
      onTimeByCity,
      onTimeByRecipient,
      returnsByReason,
      returnsByRecipient,
      valueByWeek,
      valueByMonth,
      topRecipients,
      deliveryHoursByCity,
      stoppedRecipients,
    ] = await Promise.all([
      summarizeOnTimeByCity(this.database, scoped),
      summarizeOnTimeByRecipient(this.database, scoped),
      summarizeReturnsByReason(this.database, scoped),
      summarizeReturnsByRecipient(this.database, scoped),
      summarizeDeliveredValueByWeek(this.database, scoped),
      summarizeDeliveredValueByMonth(this.database, scoped),
      listTopRecipients(this.database, scoped),
      this.summarizeHoursWithArrival(scoped),
      listStoppedRecipients(this.database, {
        ...scoped,
        inactiveDays: input.inactiveDays,
        now: input.now,
        period: undefined,
      }),
    ])
    const previous = previousPeriodOf(input.period)

    return {
      deliveryHoursByCity,
      onTimeByCity,
      onTimeByRecipient,
      period: { from: input.period.from.toISOString(), until: input.period.until.toISOString() },
      previousPeriod: { from: previous.from.toISOString(), until: previous.until.toISOString() },
      returnsByReason,
      returnsByRecipient,
      stoppedRecipients,
      topRecipients,
      valueByMonth,
      valueByWeek,
    }
  }

  public async summarizeOccurrenceStages(
    input: Parameters<ContractorPortalRepositoryPort['summarizeOccurrenceStages']>[0],
  ): Promise<ContractorOccurrenceStages> {
    return summarizeContractorOccurrenceStages(this.database, {
      companyId: input.context.companyId,
      period: input.period,
      scope: input.scope,
    })
  }

  public async summarizeRecipientDwell(
    input: Parameters<ContractorPortalRepositoryPort['summarizeRecipientDwell']>[0],
  ): Promise<ContractorRecipientDwell> {
    return summarizeContractorRecipientDwell(this.database, {
      companyId: input.context.companyId,
      period: input.period,
      scope: input.scope,
    })
  }

  public async summarizeDeliveries(input: {
    readonly context: CompanyContext
    readonly now: Date
    readonly period: ContractorDeliveryPeriod
    readonly scope: ContractorScope
  }): Promise<ContractorDeliverySummary> {
    const companyId = input.context.companyId
    const scoped = { companyId, now: input.now, period: input.period, scope: input.scope }
    const [counts, times, occurrencesByType, openOccurrences] = await Promise.all([
      summarizeContractorDeliveries(this.database, scoped),
      summarizeContractorDeliveryTimes(this.database, scoped),
      summarizeContractorOccurrencesByType(this.database, {
        companyId,
        from: input.period.from,
        scope: input.scope,
        until: input.period.until,
      }),
      countContractorOpenOccurrences(this.database, {
        companyId,
        from: input.period.from,
        scope: input.scope,
        until: input.period.until,
      }),
    ])

    return {
      ...counts,
      occurrencesByType,
      openOccurrences,
      times,
      period: { from: input.period.from.toISOString(), until: input.period.until.toISOString() },
    }
  }

  public async listProfileCompanies(input: {
    readonly context: CompanyContext
  }): Promise<readonly { readonly displayName: string; readonly taxId: string }[]> {
    const bound = await listContractorProfileCompanies(this.database, {
      companyId: input.context.companyId,
      membershipId: input.context.membershipId,
    })
    if (bound.length > 0 || !input.context.roles.includes('company-admin')) return bound

    // Mesma decisão do dono (03/12/2026) de `resolveScope`: o admin sem vínculo enxerga todos os
    // contratantes. Sem isto o perfil dava 403 enquanto o resto do portal abria.
    return this.database
      .select({ displayName: contractors.displayName, taxId: contractors.taxId })
      .from(contractors)
      .where(
        and(eq(contractors.companyId, input.context.companyId), eq(contractors.status, 'active')),
      )
      .orderBy(contractors.displayName)
  }

  public async resolveScope(input: { readonly context: CompanyContext }): Promise<ContractorScope> {
    const bindings = await listContractorBindings(this.database, {
      companyId: input.context.companyId,
      membershipId: input.context.membershipId,
    })

    // Decisão do dono (03/12/2026): o admin da transportadora sem vínculo vê todos os contratantes.
    if (bindings.length === 0 && input.context.roles.includes('company-admin')) {
      return resolveContractorScope(await this.listAllContractorBindings(input.context.companyId))
    }
    return resolveContractorScope(bindings)
  }

  private async listAllContractorBindings(
    companyId: string,
  ): Promise<readonly ContractorBindingPickups[]> {
    const rows = await this.database
      .select({
        contractorId: contractors.id,
        pickupsEnabled: contractors.showPickupsInPortal,
        taxId: contractors.taxId,
      })
      .from(contractors)
      .where(eq(contractors.companyId, companyId))
    return rows
  }

  /** Spec 348 D21: o recorte de conversa e decisão de ocorrência — 403 sem cliente autorizado. */
  public async resolveConversationScope(input: {
    readonly context: CompanyContext
  }): Promise<ContractorScope> {
    const bindings = await listContractorBindings(this.database, {
      companyId: input.context.companyId,
      membershipId: input.context.membershipId,
    })

    // Admin sem vínculo consulta todos os clientes (resolveScope), mas não conversa nem decide por eles:
    // é "sem cliente autorizado" (403), que a listagem de ocorrências trata como lista sem conversa —
    // e não "conta sem vínculo", que derrubava a listagem inteira para o admin (04/12/2026).
    if (bindings.length === 0 && input.context.roles.includes('company-admin')) {
      throw new ContractorConversationNotAuthorizedError()
    }

    return resolveContractorConversationScope(bindings)
  }

  /** Spec 348 D21: o que a tela do portal precisa saber para mostrar ou esconder conversa e decisão. */
  public async readPermissions(input: {
    readonly context: CompanyContext
  }): Promise<{ readonly occurrenceConversation: boolean }> {
    const bindings = await listContractorBindings(this.database, {
      companyId: input.context.companyId,
      membershipId: input.context.membershipId,
    })

    // Admin sem vínculo consulta tudo, mas não conversa: a tela esconde a conversa em vez de falhar.
    if (bindings.length === 0 && input.context.roles.includes('company-admin')) {
      return { occurrenceConversation: false }
    }

    return { occurrenceConversation: canContractorConverse(bindings) }
  }

  /** Spec 354 RF-B6: o recorte das coletas — 403 `CONTRACTOR_PICKUPS_NOT_ENABLED` sem cliente com a chave ligada. */
  public async resolvePickupScope(input: {
    readonly context: CompanyContext
  }): Promise<ContractorScope> {
    return resolveContractorPickupScope(await this.listPickupBindings(input.context))
  }

  /** Spec 354 RF-B6: a aba Coletas aparece? Para `portal-features`; nunca lança por falta de vínculo. */
  public async readPickupsEnabled(input: { readonly context: CompanyContext }): Promise<boolean> {
    return canContractorUsePickups(await this.listPickupBindings(input.context))
  }

  private async listPickupBindings(
    context: CompanyContext,
  ): Promise<readonly ContractorBindingPickups[]> {
    const bindings = await listContractorBindings(this.database, {
      companyId: context.companyId,
      membershipId: context.membershipId,
    })

    // Mesma regra do recorte de consulta: o admin da transportadora sem vínculo enxerga todos os clientes.
    if (bindings.length === 0 && context.roles.includes('company-admin')) {
      return this.listAllContractorBindings(context.companyId)
    }
    return bindings
  }
}
