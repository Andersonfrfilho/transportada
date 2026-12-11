/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.6/T3.8: o mundo semeado (notas, perfis, responsável) e os casos de uso reais do grupo do escritório,
 * contra Postgres, compartilhados pelas integrações do ciclo. Só criar/emitir lote de CT-e são dublês.
 */
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'

import { eq } from 'drizzle-orm'

import type { CreateCteBatchInput } from '../../src/cte-batches/application/cte-batch.port.js'
import {
  companies,
  cteEmissionProfileMatchers,
  cteEmissionProfiles,
  freightRules,
  freightRuleVersions,
  identityUsers,
  membershipRoles,
  nfeAddresses,
  nfeDocuments,
  nfeImports,
  nfeParticipants,
  nfeProducts,
  nfeVolumes,
  nfseEmissionProfiles,
  storedObjects,
  userCompanyMemberships,
  whatsAppCommandRequests,
} from '../../src/database/database.schema.js'
import { AuthorizationService } from '../../src/identity/application/authorization.service.js'
import { TenantContextService } from '../../src/identity/application/tenant-context.service.js'
import { DrizzleMembershipRepository } from '../../src/identity/infrastructure/drizzle-membership.repository.js'
import { DrizzleNfeDocumentRepository } from '../../src/nfe-documents/infrastructure/drizzle-nfe-document.repository.js'
import { createNfseInvoiceUseCase } from '../../src/nfse-invoices/application/nfse-invoice.use-case.js'
import { DrizzleNfseInvoiceRepository } from '../../src/nfse-invoices/infrastructure/drizzle-nfse-invoice.repository.js'
import type { NfeStorageGateway } from '../../src/storage/infrastructure/nfe-storage-gateway.js'
import {
  type ConfirmDocumentSelectionDependencies,
  createConfirmDocumentSelectionUseCase,
} from '../../src/whatsapp-commands/application/confirm-document-selection.use-case.js'
import { createOfficeGroupConfirmUseCase } from '../../src/whatsapp-commands/application/office-group-confirm.use-case.js'
import { createOfficeGroupPreviewUseCase } from '../../src/whatsapp-commands/application/office-group-preview.use-case.js'
import { createNfseCredentialGapFinder } from '../../src/whatsapp-commands/application/preview-nfse-blocks.service.js'
import { DrizzleDocumentSelectionRepository } from '../../src/whatsapp-commands/infrastructure/drizzle-document-selection.repository.js'
import { DrizzleOfficeNumberResolutionRepository } from '../../src/whatsapp-commands/infrastructure/drizzle-office-number-resolution.repository.js'
import { DrizzleWhatsAppCommandRepository } from '../../src/whatsapp-commands/infrastructure/drizzle-whatsapp-command.repository.js'

type TestDatabase = ReturnType<typeof createDrizzleProvider>
export type Database = TestDatabase['db']

export const NOT_STORAGE = {} as NfeStorageGateway
export const SHA = 'd'.repeat(64)
export const EMITTER_TAX_ID = '11222333000181'
export const FOREIGN_EMITTER_TAX_ID = '99888777000166'
export const RECIPIENT_CTE_TAX_ID = '44555666000109'
export const RECIPIENT_NFSE_TAX_ID = '77888999000105'
export const GROUP_JID = '120363000000000001@g.us'
export const PHONE_ANA = '5511911110001'
export const PHONE_BIA = '5511911110002'
export const NUMBER_CTE_A = 1300
export const NUMBER_CTE_B = 1301
export const NUMBER_NFSE = 1302
export const NUMBER_NO_PROFILE = 1303

export type World = Awaited<ReturnType<typeof seedWorld>>

export function buildScenario(db: Database, world: World) {
  const batches = new Map<string, string>()
  const issued = new Set<string>()
  const commands = new DrizzleWhatsAppCommandRepository(db)
  const tenantContext = new TenantContextService({
    repository: new DrizzleMembershipRepository(db),
  })
  const resolveActor = (input: { readonly companyId: string; readonly userId: string }) =>
    tenantContext.resolveCompanyForUser({ ...input, channel: 'whatsapp' })
  const nfseInvoiceRepository = new DrizzleNfseInvoiceRepository(db)
  const nfseInvoices = createNfseInvoiceUseCase({
    now: () => new Date(),
    repository: nfseInvoiceRepository,
  })
  const deps: ConfirmDocumentSelectionDependencies = {
    authorization: new AuthorizationService(),
    classifier: new DrizzleNfeDocumentRepository(db, NOT_STORAGE),
    clock: () => new Date(),
    commands,
    // Só os casos de uso de CT-e são dublês: a chave repetida devolve o lote que já existe.
    createCteBatch: async (input: CreateCteBatchInput) => {
      const existing = batches.get(input.idempotencyKey)
      if (existing !== undefined) return { id: existing }
      const id = crypto.randomUUID()
      batches.set(input.idempotencyKey, id)
      return { id }
    },
    createNfseInvoice: (input) => nfseInvoices.create(input),
    findNfseCredentialGap: createNfseCredentialGapFinder(nfseInvoiceRepository),
    generateId: () => crypto.randomUUID(),
    issueCteBatch: async (input) => {
      issued.add(input.batchId)
      return {}
    },
    previewNfseInvoices: (input) => nfseInvoices.preview(input),
    selection: new DrizzleDocumentSelectionRepository(db),
  }
  let responsibleUserId = world.userId
  const previewUseCase = createOfficeGroupPreviewUseCase({
    authorization: deps.authorization,
    numbers: new DrizzleOfficeNumberResolutionRepository(db),
    preview: deps,
    resolveActor,
  })
  const confirmUseCase = createOfficeGroupConfirmUseCase({
    authorization: deps.authorization,
    commands,
    confirmation: createConfirmDocumentSelectionUseCase(deps),
    findGroup: async () => ({ enabled: true, responsibleUserId }),
    resolveActor,
  })
  return {
    batches,
    commands,
    confirmUseCase,
    /** As dependências do preview/confirmação da 144 (só os casos de uso de CT-e são dublês), para a composição real. */
    deps,
    previewUseCase,
    resolveActor,
    confirm: (current: World, code: string, phone: string) =>
      confirmUseCase({
        code,
        companyId: current.companyId,
        groupJid: GROUP_JID,
        now: new Date(),
        requesterPhone: phone,
      }),
    openPreview: async (current: World, phone: string) => {
      const outcome = await previewUseCase({
        command: {
          numbers: [NUMBER_CTE_A, NUMBER_CTE_B, NUMBER_NFSE, NUMBER_NO_PROFILE],
        },
        companyId: current.companyId,
        groupJid: GROUP_JID,
        requesterPhone: phone,
        responsibleUserId: current.userId,
      })
      if (outcome.kind !== 'preview') throw new Error(`a prévia não congelou: ${outcome.kind}`)
      return outcome
    },
    rows: (companyId: string) =>
      db
        .select()
        .from(whatsAppCommandRequests)
        .where(eq(whatsAppCommandRequests.companyId, companyId))
        .orderBy(whatsAppCommandRequests.createdAt),
    setResponsible: (userId: string) => {
      responsibleUserId = userId
    },
  }
}

async function seedUser(db: Database, companyId: string): Promise<string> {
  const userId = crypto.randomUUID()
  const membershipId = crypto.randomUUID()
  await db.insert(identityUsers).values({ id: userId, status: 'active' })
  await db
    .insert(userCompanyMemberships)
    .values({ companyId, id: membershipId, status: 'active', userId })
  await db.insert(membershipRoles).values({ membershipId, role: 'company-admin' })
  return userId
}

export async function seedWorld(db: Database) {
  const companyId = crypto.randomUUID()
  const importId = crypto.randomUUID()
  const xmlObjectId = crypto.randomUUID()
  await db.insert(companies).values({ id: companyId, status: 'active' })
  const userId = await seedUser(db, companyId)
  const otherUserId = await seedUser(db, companyId)
  await db.insert(storedObjects).values({
    bucket: 'integration',
    companyId,
    id: xmlObjectId,
    mimeType: 'application/xml',
    objectKey: `nfe/${companyId}.xml`,
    provider: 's3',
    purpose: 'nfe_document',
    sha256: SHA,
    sizeBytes: 100n,
    status: 'final',
  })
  await db.insert(nfeImports).values({
    companyId,
    correlationId: `correlation-${companyId}`,
    id: importId,
    idempotencyKey: `import-${companyId}`,
    requestFingerprint: `fingerprint-${companyId}`,
    requestedByUserId: userId,
    source: 'upload',
    status: 'completed',
  })
  await seedProfiles(db, { companyId, userId })

  const notes: readonly { number: number; emitter: string; recipient: string }[] = [
    { emitter: EMITTER_TAX_ID, number: NUMBER_CTE_A, recipient: RECIPIENT_CTE_TAX_ID },
    { emitter: EMITTER_TAX_ID, number: NUMBER_CTE_B, recipient: RECIPIENT_CTE_TAX_ID },
    { emitter: EMITTER_TAX_ID, number: NUMBER_NFSE, recipient: RECIPIENT_NFSE_TAX_ID },
    { emitter: FOREIGN_EMITTER_TAX_ID, number: NUMBER_NO_PROFILE, recipient: RECIPIENT_CTE_TAX_ID },
  ]
  const documentIds = new Map<number, string>()
  // Em série: dezenas de inserts concorrentes no pool de 10 do Bun SQL podem nunca voltar.
  for (const note of notes) {
    documentIds.set(
      note.number,
      await seedDocument(db, { ...note, companyId, importId, userId, xmlObjectId }),
    )
  }
  return { companyId, documentIds, otherUserId, userId }
}

/** O CT-e casa pela raiz do emitente; a NFS-e pelo destinatário B completo, que vence a raiz. */
async function seedProfiles(
  db: Database,
  input: { readonly companyId: string; readonly userId: string },
): Promise<void> {
  const { companyId, userId } = input
  const freightRuleId = crypto.randomUUID()
  const nfseProfileId = crypto.randomUUID()
  await db.insert(freightRules).values({
    companyId,
    createdByUserId: userId,
    currentVersion: 1n,
    id: freightRuleId,
    name: 'Frete T36',
    priority: 1n,
    status: 'active',
    type: 'percentage_of_invoice_total',
  })
  await db.insert(freightRuleVersions).values({
    companyId,
    createdByUserId: userId,
    filters: {},
    freightRuleId,
    id: crypto.randomUUID(),
    percentage: '0.035000',
    snapshot: {},
    status: 'active',
    validFrom: new Date('2026-01-01T00:00:00.000Z'),
    version: 1n,
  })
  await db.insert(nfseEmissionProfiles).values({
    chargeComponentLabel: 'Frete',
    cnaeCode: '4930202',
    companyId,
    createdByUserId: userId,
    descriptionTemplate: 'Transporte {{periodo}}',
    freightRuleId,
    id: nfseProfileId,
    municipalityIbgeCode: '3543402',
    municipalityName: 'Ribeirao Preto',
    name: 'NFS-e T36',
    serviceListItem: '1602',
    status: 'active',
    taker: '3',
  })
  await seedEmissionProfile(db, {
    companyId,
    freightRuleId,
    matcher: { matchRole: 'sender', taxId: EMITTER_TAX_ID.slice(0, 8) },
    name: 'Perfil CT-e T36',
    nfseEmissionProfileId: null,
    userId,
  })
  await seedEmissionProfile(db, {
    companyId,
    freightRuleId,
    matcher: { matchRole: 'recipient', taxId: RECIPIENT_NFSE_TAX_ID },
    name: 'Perfil NFS-e T36',
    nfseEmissionProfileId: nfseProfileId,
    userId,
  })
}

async function seedEmissionProfile(
  db: Database,
  input: {
    readonly companyId: string
    readonly freightRuleId: string
    readonly matcher: { readonly matchRole: 'recipient' | 'sender'; readonly taxId: string }
    readonly name: string
    readonly nfseEmissionProfileId: string | null
    readonly userId: string
  },
): Promise<string> {
  const profileId = crypto.randomUUID()
  await db.insert(cteEmissionProfiles).values({
    cfopInternal: '5353',
    cfopInterstate: '6353',
    chargeComponentLabel: 'FRETE PESO',
    companyId: input.companyId,
    createdByUserId: input.userId,
    freightRuleId: input.freightRuleId,
    groupingMode: 'per_invoice',
    icmsCst: '00',
    icmsRate: '0.120000',
    id: profileId,
    matchMode: 'sender_tax_id',
    name: input.name,
    nfseEmissionProfileId: input.nfseEmissionProfileId,
    operationNature: 'PRESTACAO DE SERVICO DE TRANSPORTE',
    outputDocument: input.nfseEmissionProfileId === null ? 'cte' : 'nfse',
    predominantProductMode: 'highest_value',
    receiverIeIndicator: '1',
    status: 'active',
    taker: '0',
  })
  await db.insert(cteEmissionProfileMatchers).values({
    companyId: input.companyId,
    matchRole: input.matcher.matchRole,
    profileId,
    taxId: input.matcher.taxId,
  })
  return profileId
}

async function seedDocument(
  db: Database,
  input: {
    readonly companyId: string
    readonly emitter: string
    readonly importId: string
    readonly number: number
    readonly recipient: string
    readonly userId: string
    readonly xmlObjectId: string
  },
): Promise<string> {
  const documentId = crypto.randomUUID()
  const emitterId = crypto.randomUUID()
  const recipientId = crypto.randomUUID()
  const number = String(input.number)

  await db.insert(nfeDocuments).values({
    accessKey: `352609${input.emitter}55001${number.padStart(9, '0')}1000000010`,
    authorizationProtocol: `protocol-${documentId}`,
    companyId: input.companyId,
    createdByUserId: input.userId,
    freightValue: '0.0000',
    id: documentId,
    importId: input.importId,
    issuedAt: new Date('2026-09-10T12:00:00.000Z'),
    model: '55',
    number,
    operationNature: 'Venda',
    operationType: '1',
    productsValue: '1000.0000',
    series: '1',
    source: 'upload',
    status: 'authorized',
    totalValue: '1000.0000',
    xmlObjectId: input.xmlObjectId,
    xmlSha256: SHA,
  })
  await db.insert(nfeParticipants).values([
    {
      companyId: input.companyId,
      documentId,
      id: emitterId,
      legalName: 'Emitente T013 Ltda',
      role: 'emitter',
      stateRegistration: '110000000110',
      taxId: input.emitter,
    },
    {
      companyId: input.companyId,
      documentId,
      id: recipientId,
      legalName: 'Destinatario T013 Ltda',
      role: 'recipient',
      stateRegistration: 'ISENTO',
      taxId: input.recipient,
    },
  ])
  await db
    .insert(nfeAddresses)
    .values([
      buildAddress(input.companyId, emitterId, { city: 'Sao Paulo', cityCode: '3550308' }),
      buildAddress(input.companyId, recipientId, { city: 'Rio de Janeiro', cityCode: '3304557' }),
    ])
  // O payload do CT-e resolve o produto predominante pelos itens da nota: sem item, o `issue` recusa.
  await db.insert(nfeProducts).values({
    cfop: '5102',
    code: `PROD-${number}`,
    commercialUnit: 'UN',
    companyId: input.companyId,
    description: 'PRODUTO SINTETICO',
    documentId,
    ncm: '84713012',
    ordinal: 1n,
    quantity: '4.0000',
    totalValue: '1000.0000',
    unitValue: '250.0000',
  })
  await db.insert(nfeVolumes).values({
    companyId: input.companyId,
    documentId,
    grossWeight: '120.0000',
    netWeight: '100.0000',
    ordinal: 1n,
    quantity: '4.0000',
  })
  return documentId
}

function buildAddress(
  companyId: string,
  participantId: string,
  place: { readonly city: string; readonly cityCode: string },
) {
  return {
    city: place.city,
    cityCode: place.cityCode,
    companyId,
    district: 'Centro',
    number: '100',
    participantId,
    postalCode: '01000000',
    state: place.cityCode.startsWith('33') ? 'RJ' : 'SP',
    street: 'Rua das Amostras',
  }
}
