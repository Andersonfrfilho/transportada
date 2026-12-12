/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T1.3 e T2.2, contra Postgres real: o grupo de WhatsApp tem um dono só entre as três tabelas — motorista,
 * contratante e escritório. Os dois cadastros que já existem recusam o grupo do escritório, e o cadastro do escritório
 * é o `DrizzleOfficeWhatsappGroupRepository` de verdade (não uma cópia da transação), também sob concorrência.
 */
import { describe, expect } from 'bun:test'
import { and, eq } from 'drizzle-orm'

import { auditLogs, contractors, officeWhatsappGroups } from '../../src/database/database.schema.js'
import { findWhatsappGroupOfficeOwner } from '../../src/database/whatsapp-group-identity.support.js'
import {
  FleetDriverWhatsappGroupTakenByContractorError,
  FleetDriverWhatsappGroupTakenByOfficeError,
} from '../../src/fleet/domain/fleet.error.js'
import { DrizzleDriverWhatsappGroupRepository } from '../../src/fleet/infrastructure/drizzle-driver-whatsapp-group.repository.js'
import { DrizzleFleetDriverRepository } from '../../src/fleet/infrastructure/drizzle-fleet-driver.repository.js'
import { createDrizzleOfficeWhatsappGroupAudit } from '../../src/office-whatsapp-groups/infrastructure/drizzle-office-whatsapp-group-audit.gateway.js'
import { DrizzleOfficeWhatsappGroupRepository } from '../../src/office-whatsapp-groups/infrastructure/drizzle-office-whatsapp-group.repository.js'
import { OfficeWhatsappGroupTakenError } from '../../src/office-whatsapp-groups/domain/office-whatsapp-group.error.js'
import { ContractorOccurrenceGroupTakenError } from '../../src/occurrence-conversation/domain/contractor-occurrence-channel.error.js'
import { DrizzleContractorOccurrenceChannelRepository } from '../../src/occurrence-conversation/infrastructure/drizzle-contractor-occurrence-channel.repository.js'
import { DRIVER_FIELDS } from '../fixtures/fleet-http-payload.fixture.js'
import {
  seedMailScenario,
  withConversationDatabase,
} from '../fixtures/occurrence-conversation-database.fixture.js'
import { testWithPostgres } from '../fixtures/trip-field-office-database.fixture.js'
import type { TestDatabase } from '../fixtures/trip-field-office-database.fixture.js'

const GROUP_JID = '120363000000000355@g.us'
const MENTION_PHONE = '5516999990355'

type RegisterOutcome = 'contractor' | 'driver' | 'ok' | 'office'

async function setUp(database: TestDatabase) {
  const seeded = await seedMailScenario(database)
  const { companyId, userId } = seeded.company
  const [contractor] = await database.db
    .select({ id: contractors.id })
    .from(contractors)
    .where(eq(contractors.companyId, companyId))
  if (contractor === undefined) throw new Error('EXPECTED_CONTRACTOR')
  const driver = await new DrizzleFleetDriverRepository(database.db).create({
    canDrive: true,
    companyId,
    driver: {
      ...DRIVER_FIELDS,
      licenseNumber: '35535535535',
      membershipId: null,
      taxId: '35535535535',
    },
  })
  const channels = new DrizzleContractorOccurrenceChannelRepository(database.db)
  const driverGroups = new DrizzleDriverWhatsappGroupRepository(database.db)
  const officeGroups = new DrizzleOfficeWhatsappGroupRepository(database.db)

  const saveContractor = () =>
    channels.save({
      actorUserId: userId,
      channel: 'whatsapp_group',
      companyId,
      contractorId: contractor.id,
      correlationId: 'c',
      emailFallback: true,
      groupJid: GROUP_JID,
      groupName: '',
      mentionPhone: MENTION_PHONE,
    })
  const saveDriver = () =>
    driverGroups.set({
      actorUserId: userId,
      companyId,
      correlationId: 'c',
      driverId: driver.id,
      groupJid: GROUP_JID,
      groupName: '',
    })
  /** O cadastro do escritório de verdade: o repositório toma a trava e confere motorista e contratante. */
  const registerOffice = (): Promise<RegisterOutcome> =>
    officeGroups
      .create({
        companyId,
        createdByUserId: userId,
        groupJid: GROUP_JID,
        groupName: 'Escritório',
        responsibleUserId: userId,
      })
      .then((): RegisterOutcome => 'ok')
      .catch((error: unknown): RegisterOutcome => {
        if (error instanceof OfficeWhatsappGroupTakenError) return error.owner
        throw error
      })
  const removeOffice = () =>
    database.db.delete(officeWhatsappGroups).where(eq(officeWhatsappGroups.companyId, companyId))

  return {
    channels,
    companyId,
    contractorId: contractor.id,
    registerOffice,
    removeOffice,
    saveContractor,
    saveDriver,
    userId,
  }
}

describe('o grupo tem um dono só entre motorista, contratante e escritório (spec 355 T1.3)', () => {
  testWithPostgres(
    'grupo do escritório não vira grupo de motorista nem canal de contratante',
    async () => {
      await withConversationDatabase(async (database) => {
        const scenario = await setUp(database)
        expect(await scenario.registerOffice()).toBe('ok')
        expect(
          await findWhatsappGroupOfficeOwner(database.db, {
            companyId: scenario.companyId,
            groupJid: GROUP_JID,
          }),
        ).toEqual({ groupName: 'Escritório', officeGroupId: expect.any(String) })

        await expect(scenario.saveDriver()).rejects.toBeInstanceOf(
          FleetDriverWhatsappGroupTakenByOfficeError,
        )
        await expect(scenario.saveContractor()).rejects.toBeInstanceOf(
          ContractorOccurrenceGroupTakenError,
        )

        // remover o grupo do escritório libera o grupo para o motorista
        await scenario.removeOffice()
        await scenario.saveDriver()
      })
    },
    60_000,
  )

  testWithPostgres(
    'grupo de motorista ou de contratante não vira grupo do escritório',
    async () => {
      await withConversationDatabase(async (database) => {
        const scenario = await setUp(database)
        await scenario.saveDriver()
        expect(await scenario.registerOffice()).toBe('driver')

        const other = await setUp(database)
        await other.saveContractor()
        expect(await other.registerOffice()).toBe('contractor')
        await expect(other.saveDriver()).rejects.toBeInstanceOf(
          FleetDriverWhatsappGroupTakenByContractorError,
        )
        expect(
          await findWhatsappGroupOfficeOwner(database.db, {
            companyId: other.companyId,
            groupJid: GROUP_JID,
          }),
        ).toBeNull()
      })
    },
    60_000,
  )

  testWithPostgres(
    'disputa simultânea pelo mesmo grupo: só um dos três donos fica com ele',
    async () => {
      await withConversationDatabase(async (database) => {
        const { registerOffice, saveContractor, saveDriver } = await setUp(database)
        const outcome = (promise: Promise<unknown>) =>
          promise
            .then(() => 'ok' as const)
            .catch((error: unknown) =>
              error instanceof ContractorOccurrenceGroupTakenError ||
              error instanceof FleetDriverWhatsappGroupTakenByContractorError ||
              error instanceof FleetDriverWhatsappGroupTakenByOfficeError
                ? ('taken' as const)
                : Promise.reject(error),
            )

        const results = await Promise.all([
          registerOffice().then((result) =>
            result === 'ok' ? ('ok' as const) : ('taken' as const),
          ),
          outcome(saveContractor()),
          outcome(saveDriver()),
        ])

        expect(results.toSorted()).toEqual(['ok', 'taken', 'taken'])
      })
    },
    60_000,
  )

  testWithPostgres(
    'a auditoria do escritório grava office_whatsapp_group.* sem telefone na tabela de auditoria (spec 355 T2.3)',
    async () => {
      await withConversationDatabase(async (database) => {
        const { userId, companyId } = await setUp(database)
        const entityId = '00000000-0000-4000-8000-0000000355c1'
        await createDrizzleOfficeWhatsappGroupAudit(database.db).record({
          action: 'office_whatsapp_group.created',
          actorUserId: userId,
          companyId,
          correlationId: 'c',
          entityId,
        })

        const rows = await database.db
          .select({
            action: auditLogs.action,
            entityId: auditLogs.entityId,
            entityType: auditLogs.entityType,
            permission: auditLogs.permission,
          })
          .from(auditLogs)
          .where(
            and(
              eq(auditLogs.companyId, companyId),
              eq(auditLogs.action, 'office_whatsapp_group.created'),
            ),
          )
        expect(rows).toEqual([
          {
            action: 'office_whatsapp_group.created',
            entityId,
            entityType: 'office_whatsapp_group',
            permission: 'settings.manage',
          },
        ])
      })
    },
    60_000,
  )
})
