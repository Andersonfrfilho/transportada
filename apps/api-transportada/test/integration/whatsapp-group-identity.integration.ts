/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T1.3, contra Postgres real: o grupo de WhatsApp tem um dono só entre as três tabelas — motorista,
 * contratante e escritório. Os dois cadastros que já existem recusam o grupo do escritório; o cadastro do escritório
 * (que chega na T2.2) vai usar a mesma trava e `findWhatsappGroupNonOfficeOwner`, aqui exercitados numa transação
 * igual à dele, também sob concorrência.
 */
import { describe, expect } from 'bun:test'
import { eq } from 'drizzle-orm'

import { contractors, officeWhatsappGroups } from '../../src/database/database.schema.js'
import {
  findWhatsappGroupNonOfficeOwner,
  findWhatsappGroupOfficeOwner,
  lockWhatsappGroupIdentity,
} from '../../src/database/whatsapp-group-identity.support.js'
import {
  FleetDriverWhatsappGroupTakenByContractorError,
  FleetDriverWhatsappGroupTakenByOfficeError,
} from '../../src/fleet/domain/fleet.error.js'
import { DrizzleDriverWhatsappGroupRepository } from '../../src/fleet/infrastructure/drizzle-driver-whatsapp-group.repository.js'
import { DrizzleFleetDriverRepository } from '../../src/fleet/infrastructure/drizzle-fleet-driver.repository.js'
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

type RegisterOutcome = 'contractor' | 'driver' | 'ok'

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
  /** A transação do cadastro do escritório: trava, confere as outras duas tabelas e grava. */
  const registerOffice = (): Promise<RegisterOutcome> =>
    database.db.transaction(async (transaction) => {
      await lockWhatsappGroupIdentity(transaction, { companyId, groupJid: GROUP_JID })
      const other = await findWhatsappGroupNonOfficeOwner(transaction, {
        companyId,
        groupJid: GROUP_JID,
      })
      if (other !== null) return other
      await transaction.insert(officeWhatsappGroups).values({
        companyId,
        createdByUserId: userId,
        groupJid: GROUP_JID,
        groupName: 'Escritório',
        responsibleUserId: userId,
      })
      return 'ok'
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
})
