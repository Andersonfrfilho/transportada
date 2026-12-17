/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 318 RF5 + 355: um grupo de WhatsApp é a identidade de quem fala nele, então ele pertence a no máximo um dono na
 * empresa — um motorista (`fleet_driver_whatsapp_groups`, spec 292), uma contratante
 * (`contractor_occurrence_channels`) ou o escritório (`office_whatsapp_groups`, spec 355). Cada tabela tem o próprio
 * `unique`; entre as três, quem decide é esta trava: as três escritas a tomam pelo mesmo `(empresa, grupo)` antes de
 * olhar as outras tabelas, e a segunda espera a primeira terminar.
 */
import { and, eq, sql } from 'drizzle-orm'

import { contractorOccurrenceChannels } from './contractor-occurrence-channel.schema.js'
import { contractors } from './delivery-client.schema.js'
import { fleetDriverWhatsappGroups, fleetDrivers } from './fleet.schema.js'
import { officeWhatsappGroups } from './office-whatsapp-group.schema.js'
import type { TripTransaction } from '../trips/infrastructure/trip-queryable.type.js'

export async function lockWhatsappGroupIdentity(
  transaction: Pick<TripTransaction, 'execute'>,
  input: { readonly companyId: string; readonly groupJid: string },
): Promise<void> {
  await transaction.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`whatsapp-group-identity:${input.companyId}:${input.groupJid}`}, 0))`,
  )
}

/** O motorista dono do grupo nesta empresa, ou `null`. */
export async function findWhatsappGroupDriverOwner(
  transaction: Pick<TripTransaction, 'select'>,
  input: { readonly companyId: string; readonly groupJid: string },
): Promise<null | { readonly driverId: string; readonly name: string }> {
  const [row] = await transaction
    .select({ driverId: fleetDriverWhatsappGroups.driverId, name: fleetDrivers.name })
    .from(fleetDriverWhatsappGroups)
    .innerJoin(
      fleetDrivers,
      and(
        eq(fleetDrivers.companyId, fleetDriverWhatsappGroups.companyId),
        eq(fleetDrivers.id, fleetDriverWhatsappGroups.driverId),
      ),
    )
    .where(
      and(
        eq(fleetDriverWhatsappGroups.companyId, input.companyId),
        eq(fleetDriverWhatsappGroups.groupJid, input.groupJid),
      ),
    )
    .limit(1)
  return row ?? null
}

/** A contratante dona do grupo nesta empresa (qualquer canal gravado), ou `null`. */
export async function findWhatsappGroupContractorOwner(
  transaction: Pick<TripTransaction, 'select'>,
  input: { readonly companyId: string; readonly groupJid: string },
): Promise<null | { readonly contractorId: string; readonly name: string }> {
  const [row] = await transaction
    .select({
      contractorId: contractorOccurrenceChannels.contractorId,
      name: contractors.displayName,
    })
    .from(contractorOccurrenceChannels)
    .innerJoin(
      contractors,
      and(
        eq(contractors.companyId, contractorOccurrenceChannels.companyId),
        eq(contractors.id, contractorOccurrenceChannels.contractorId),
      ),
    )
    .where(
      and(
        eq(contractorOccurrenceChannels.companyId, input.companyId),
        eq(contractorOccurrenceChannels.groupJid, input.groupJid),
      ),
    )
    .limit(1)
  return row ?? null
}

/** O grupo do escritório dono do grupo nesta empresa (ligado ou não), ou `null`. */
export async function findWhatsappGroupOfficeOwner(
  transaction: Pick<TripTransaction, 'select'>,
  input: { readonly companyId: string; readonly groupJid: string },
): Promise<null | { readonly officeGroupId: string; readonly groupName: string }> {
  const [row] = await transaction
    .select({ groupName: officeWhatsappGroups.groupName, officeGroupId: officeWhatsappGroups.id })
    .from(officeWhatsappGroups)
    .where(
      and(
        eq(officeWhatsappGroups.companyId, input.companyId),
        eq(officeWhatsappGroups.groupJid, input.groupJid),
      ),
    )
    .limit(1)
  return row ?? null
}

/**
 * Spec 355: o que o cadastro do grupo do escritório confere, depois de `lockWhatsappGroupIdentity`, antes de gravar:
 * o grupo não pode ser de um motorista nem de uma contratante. O `unique` da própria tabela cobre o escritório.
 */
export async function findWhatsappGroupNonOfficeOwner(
  transaction: Pick<TripTransaction, 'select'>,
  input: { readonly companyId: string; readonly groupJid: string },
): Promise<'contractor' | 'driver' | null> {
  if ((await findWhatsappGroupDriverOwner(transaction, input)) !== null) return 'driver'
  if ((await findWhatsappGroupContractorOwner(transaction, input)) !== null) return 'contractor'
  return null
}
