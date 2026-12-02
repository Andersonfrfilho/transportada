/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import type { ImportedNfeXml, NfeXmlDocument, NfeXmlParty } from '@adatechnology/fiscal-provider'
import { and, eq, sql } from 'drizzle-orm'

import {
  companyFiscalProfiles,
  type NfeImportSource,
  nfeAddresses,
  nfeDocuments,
  nfeImportItems,
  nfeImports,
  nfeParticipants,
  nfePackageBoxes,
  nfeProducts,
  nfeVolumes,
  storedObjects,
} from '../../database/nfe.schema.js'
import { contractors } from '../../database/delivery-client.schema.js'
import { resolveNfeEventOrigin } from '../../nfe-documents/domain/nfe-event-origin.policy.js'
import { lockAccessKey } from '../../nfe-documents/infrastructure/drizzle-nfe-document-status.persistence.js'
import {
  logNfeStatusWriteResult,
  recordDocumentInsertChange,
  resolveInitialDocumentStatus,
  writeEventWithStatus,
} from '../../nfe-documents/infrastructure/nfe-document-status-write.persistence.js'
import type {
  NfeDocumentStatusLogger,
  NfeStatusWriteResult,
} from '../../nfe-documents/types/nfe-document-status.types.js'
import type { NfeWriteTransaction } from '../../nfe-documents/types/nfe-write-transaction.types.js'
import {
  buildPackageBoxRows,
  deriveBoxGrossWeightGrams,
  type PackageBoxRow,
} from '../domain/package-box.policy.js'
import { NFE_PARTICIPANT_ROLE } from '../domain/nfe-participant-role.constant.js'
import { resolveRecipientEmail } from '../domain/recipient-email.policy.js'
import { requestCargoPreviewReevaluation } from './cargo-preview-reevaluation.writer.js'
import { ensureDeliveryRegistry, type DeliveryRegistryLogger } from './delivery-registry.writer.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const XML_MIME_TYPE = 'application/xml'
const DEFAULT_STORAGE_PROVIDER = 'minio'

type NfeImportSafeError = {
  readonly code: string
  readonly message: string
}

type NfeImportItemProcessingStatus = 'duplicated' | 'failed' | 'imported' | 'invalid' | 'rejected'

type NfeImportStoredObject = {
  readonly bucket: string
  readonly key: string
  readonly objectId: string
  readonly sha256: string
  readonly sizeBytes: number
}

type PendingImportItem = {
  readonly attempt: number
  readonly id: string
  readonly importId: string
  readonly ordinal: number
  readonly sourceContentType: 'application/xml' | 'application/zip'
  readonly sourceEntry: string
  readonly sourceKey: string
  readonly sourceName: string
  readonly sourceSha256: string
}

type PendingImportAggregate = {
  readonly companyCnpj: string
  readonly companyId: string
  readonly contractorTaxIds: readonly string[]
  readonly id: string
  readonly items: readonly PendingImportItem[]
}

type NfeImportConsumerSummary = {
  readonly duplicatedCount: number
  readonly failedCount: number
  readonly id: string
  readonly importedCount: number
  readonly invalidCount: number
  readonly processedCount: number
  readonly receivedCount: number
  readonly rejectedCount: number
  readonly status: 'completed' | 'failed' | 'partially_processed'
}

type CompleteItemInput = {
  readonly accessKey?: string
  readonly error?: NfeImportSafeError
  readonly finalObject?: NfeImportStoredObject
  readonly itemId: string
  readonly normalizedXml?: ImportedNfeXml
  readonly status: NfeImportItemProcessingStatus
  readonly variant?: 'complete' | 'event'
}

type DrizzleNfeImportConsumerRepositoryOptions = {
  readonly logger: NfeDocumentStatusLogger
  readonly storageProvider?: string
}

export class DrizzleNfeImportConsumerRepository {
  readonly #database: Database
  readonly #logger: NfeDocumentStatusLogger
  readonly #storageProvider: string

  constructor(database: Database, options: DrizzleNfeImportConsumerRepositoryOptions) {
    this.#database = database
    this.#logger = options.logger
    this.#storageProvider = options.storageProvider ?? DEFAULT_STORAGE_PROVIDER
  }

  async getPendingImport(input: {
    readonly companyId: string
    readonly importId: string
  }): Promise<PendingImportAggregate | null> {
    const [importRow] = await this.#database
      .select({ id: nfeImports.id, restrictedContractorId: nfeImports.restrictedContractorId })
      .from(nfeImports)
      .where(and(eq(nfeImports.companyId, input.companyId), eq(nfeImports.id, input.importId)))
      .limit(1)
    if (importRow === undefined) {
      return null
    }

    const [profile] = await this.#database
      .select({ cnpj: companyFiscalProfiles.cnpj })
      .from(companyFiscalProfiles)
      .where(eq(companyFiscalProfiles.companyId, input.companyId))
      .limit(1)
    if (profile === undefined) {
      throw new Error('NFE_IMPORT_MISSING_FISCAL_PROFILE')
    }

    let restrictedContractorTaxId: string | undefined
    if (importRow.restrictedContractorId !== null) {
      const [contractor] = await this.#database
        .select({ taxId: contractors.taxId })
        .from(contractors)
        .where(
          and(
            eq(contractors.companyId, input.companyId),
            eq(contractors.id, importRow.restrictedContractorId),
          ),
        )
        .limit(1)
      // Contratante sumido (não deveria: FK restrict): fecha em vez de abrir — nenhuma nota passa.
      restrictedContractorTaxId = contractor?.taxId ?? ''
    }

    // A nota em que a empresa não aparece (a SEFAZ não a entrega) entra quando o emitente é contratante ativo da empresa.
    const contractorRows = await this.#database
      .select({ taxId: contractors.taxId })
      .from(contractors)
      .where(and(eq(contractors.companyId, input.companyId), eq(contractors.status, 'active')))

    const itemRows = await this.#database
      .select({
        attempt: nfeImportItems.attempt,
        id: nfeImportItems.id,
        importId: nfeImportItems.importId,
        mimeType: storedObjects.mimeType,
        ordinal: nfeImportItems.ordinal,
        sourceEntry: nfeImportItems.sourceEntry,
        sourceKey: storedObjects.objectKey,
        sourceName: nfeImportItems.sourceName,
        sourceSha256: nfeImportItems.sourceSha256,
      })
      .from(nfeImportItems)
      .innerJoin(
        storedObjects,
        and(
          eq(storedObjects.companyId, nfeImportItems.companyId),
          eq(storedObjects.id, nfeImportItems.sourceObjectId),
        ),
      )
      .where(
        and(
          eq(nfeImportItems.companyId, input.companyId),
          eq(nfeImportItems.importId, input.importId),
        ),
      )
      .orderBy(nfeImportItems.ordinal)

    return {
      companyCnpj: profile.cnpj,
      companyId: input.companyId,
      contractorTaxIds: contractorRows.map((row) => row.taxId),
      id: input.importId,
      ...(restrictedContractorTaxId === undefined ? {} : { restrictedContractorTaxId }),
      items: itemRows.map((row) => ({
        attempt: Number(row.attempt),
        id: row.id,
        importId: row.importId,
        ordinal: Number(row.ordinal),
        sourceContentType: row.mimeType === 'application/zip' ? 'application/zip' : XML_MIME_TYPE,
        sourceEntry: row.sourceEntry,
        sourceKey: row.sourceKey,
        sourceName: row.sourceName,
        sourceSha256: row.sourceSha256,
      })),
    }
  }

  async findExistingDocument(input: {
    readonly accessKey: string
    readonly companyId: string
  }): Promise<{ readonly documentId: string } | null> {
    const [row] = await this.#database
      .select({ id: nfeDocuments.id })
      .from(nfeDocuments)
      .where(
        and(
          eq(nfeDocuments.companyId, input.companyId),
          eq(nfeDocuments.accessKey, input.accessKey),
        ),
      )
      .limit(1)

    return row === undefined ? null : { documentId: row.id }
  }

  async completeItem(input: CompleteItemInput): Promise<void> {
    const [item] = await this.#database
      .select({
        companyId: nfeImportItems.companyId,
        importId: nfeImportItems.importId,
      })
      .from(nfeImportItems)
      .where(eq(nfeImportItems.id, input.itemId))
      .limit(1)
    if (item === undefined) {
      throw new Error('NFE_IMPORT_ITEM_NOT_FOUND')
    }

    if (input.status !== 'imported') {
      await this.#database
        .update(nfeImportItems)
        .set({
          ...(input.accessKey === undefined ? {} : { accessKey: input.accessKey }),
          ...(input.error === undefined ? {} : { error: input.error }),
          ...(input.variant === undefined ? {} : { variant: input.variant }),
          status: input.status,
          updatedAt: new Date(),
        })
        .where(eq(nfeImportItems.id, input.itemId))
      return
    }

    if (input.finalObject === undefined || input.normalizedXml === undefined) {
      throw new Error('NFE_IMPORT_IMPORTED_ITEM_MISSING_FINAL_OBJECT')
    }

    const [importRow] = await this.#database
      .select({
        requestedByUserId: nfeImports.requestedByUserId,
        source: nfeImports.source,
      })
      .from(nfeImports)
      .where(and(eq(nfeImports.companyId, item.companyId), eq(nfeImports.id, item.importId)))
      .limit(1)
    if (importRow === undefined) {
      throw new Error('NFE_IMPORT_NOT_FOUND')
    }

    const normalizedXml = input.normalizedXml
    const finalObject = input.finalObject
    const provenance = resolveNfeEventOrigin({
      importId: item.importId,
      requestedByUserId: importRow.requestedByUserId,
      source: importRow.source,
    })

    const statusResult = await this.#database.transaction(async (tx) => {
      await lockAccessKey({
        accessKey: resolveAccessKey(normalizedXml),
        companyId: item.companyId,
        tx,
      })
      const [insertedObject] = await tx
        .insert(storedObjects)
        .values({
          bucket: finalObject.bucket,
          companyId: item.companyId,
          id: finalObject.objectId,
          mimeType: XML_MIME_TYPE,
          objectKey: finalObject.key,
          provider: this.#storageProvider,
          purpose: normalizedXml.kind === 'nfe-event' ? 'nfe_event' : 'nfe_document',
          sha256: finalObject.sha256,
          sizeBytes: BigInt(finalObject.sizeBytes),
          status: 'final',
        })
        .onConflictDoNothing({
          target: [
            storedObjects.companyId,
            storedObjects.provider,
            storedObjects.bucket,
            storedObjects.objectKey,
          ],
        })
        .returning({ id: storedObjects.id })
      const xmlObjectId =
        insertedObject?.id ??
        (await findStoredObjectId({
          bucket: finalObject.bucket,
          companyId: item.companyId,
          objectKey: finalObject.key,
          provider: this.#storageProvider,
          tx,
        }))

      let result: NfeStatusWriteResult | null = null
      if (normalizedXml.kind === 'nfe-event') {
        result = await writeEventWithStatus({
          companyId: item.companyId,
          event: normalizedXml.event,
          provenance,
          tx,
          xmlObjectId,
        })
      } else {
        const document = normalizedXml.document
        const recipientEmail = resolveRecipientEmail(document.recipient?.email)
        if (recipientEmail.wasRejected) {
          this.#logger.warn('nfe_recipient_email_rejected', {
            companyId: item.companyId,
            rejectedRecipientEmailCount: 1,
          })
        }
        const initial = await resolveInitialDocumentStatus({
          accessKey: document.accessKey,
          companyId: item.companyId,
          tx,
          xmlStatus: document.status,
        })
        const [created] = await tx
          .insert(nfeDocuments)
          .values({
            accessKey: document.accessKey,
            additionalInformation: document.additionalInformation ?? null,
            authorizationProtocol: document.protocol?.number ?? null,
            companyId: item.companyId,
            createdByUserId: importRow.requestedByUserId,
            discountValue: document.totals.discount ?? '0',
            freightValue: document.totals.freight ?? '0',
            importId: item.importId,
            insuranceValue: document.totals.insurance ?? '0',
            issuedAt: new Date(document.issuedAt),
            model: document.model,
            number: document.number,
            operationNature: document.operationNature,
            operationType: document.operationType,
            otherExpensesValue: document.totals.otherExpenses ?? '0',
            productsValue: document.totals.products,
            recipientEmail: recipientEmail.email,
            series: document.series,
            source: importRow.source as NfeImportSource,
            status: initial.status,
            totalValue: document.totals.invoice,
            xmlObjectId,
            xmlSha256: finalObject.sha256,
          })
          .onConflictDoNothing({ target: [nfeDocuments.companyId, nfeDocuments.accessKey] })
          .returning({
            createdAt: sql<string>`${nfeDocuments.createdAt}::text`,
            id: nfeDocuments.id,
          })

        if (created !== undefined) {
          const change = await recordDocumentInsertChange({
            companyId: item.companyId,
            createdAt: created.createdAt,
            documentId: created.id,
            pendingEventId: initial.pendingEventId,
            provenance,
            status: initial.status,
            tx,
            xmlStatus: document.status,
          })
          result = { change, warning: null }
          await writeDocumentChildren({
            companyId: item.companyId,
            document,
            documentId: created.id,
            logger: this.#logger,
            tx,
          })
        }
      }

      await tx
        .update(nfeImportItems)
        .set({
          accessKey: input.accessKey ?? resolveAccessKey(normalizedXml),
          status: 'imported',
          updatedAt: new Date(),
          variant: input.variant ?? (normalizedXml.kind === 'nfe-event' ? 'event' : 'complete'),
        })
        .where(eq(nfeImportItems.id, input.itemId))
      return result
    })

    logNfeStatusWriteResult({
      companyId: item.companyId,
      logger: this.#logger,
      result: statusResult,
    })
  }

  async finalizeImport(input: {
    readonly importId: string
    readonly summary: NfeImportConsumerSummary
  }): Promise<NfeImportConsumerSummary> {
    await this.#database
      .update(nfeImports)
      .set({
        duplicatedCount: BigInt(input.summary.duplicatedCount),
        failedCount: BigInt(input.summary.failedCount),
        importedCount: BigInt(input.summary.importedCount),
        invalidCount: BigInt(input.summary.invalidCount),
        processedCount: BigInt(input.summary.processedCount),
        receivedCount: BigInt(input.summary.receivedCount),
        rejectedCount: BigInt(input.summary.rejectedCount),
        status: input.summary.status,
        updatedAt: new Date(),
      })
      .where(eq(nfeImports.id, input.importId))

    return input.summary
  }
}

type Transaction = NfeWriteTransaction

export async function writeDocumentChildren(input: {
  readonly companyId: string
  readonly document: NfeXmlDocument
  readonly documentId: string
  readonly logger?: DeliveryRegistryLogger
  readonly tx: Transaction
}): Promise<void> {
  const parties = buildParties(input.document)
  if (parties.length > 0) {
    await input.tx.insert(nfeParticipants).values(
      parties.map((entry) => ({
        companyId: input.companyId,
        documentId: input.documentId,
        id: entry.id,
        legalName: entry.party.name ?? null,
        role: entry.role,
        stateRegistration: entry.party.stateRegistration ?? null,
        taxId: entry.party.taxId ?? null,
        tradeName: entry.party.tradeName ?? null,
      })),
    )

    const addresses = parties.flatMap((entry) =>
      entry.party.address === undefined
        ? []
        : [
            {
              city: entry.party.address.city ?? null,
              cityCode: entry.party.address.cityCode ?? null,
              companyId: input.companyId,
              complement: entry.party.address.complement ?? null,
              countryCode: entry.party.address.countryCode ?? null,
              district: entry.party.address.district ?? null,
              number: entry.party.address.number ?? null,
              participantId: entry.id,
              phone: entry.party.address.phone ?? null,
              postalCode: entry.party.address.postalCode ?? null,
              state: entry.party.address.state ?? null,
              street: entry.party.address.street ?? null,
            },
          ],
    )
    if (addresses.length > 0) {
      await input.tx.insert(nfeAddresses).values(addresses)
    }

    /**
     * ADR-0048 §1: o destinatário vira cliente de entrega e o emitente vira contratante, sozinhos e
     * sem regra. A escrita corre em savepoint próprio e **não pode derrubar a importação** — o
     * cadastro é conveniência, a nota é o produto.
     */
    await ensureDeliveryRegistry({
      companyId: input.companyId,
      ...(input.logger === undefined ? {} : { logger: input.logger }),
      parties: parties.map((entry) => ({
        name: entry.party.name ?? null,
        role: entry.role,
        taxId: entry.party.taxId ?? null,
      })),
      tx: input.tx,
    })
  }

  if (input.document.products.length > 0) {
    await input.tx.insert(nfeProducts).values(
      input.document.products.map((product) => ({
        cfop: product.cfop,
        code: product.code,
        commercialUnit: product.commercialUnit,
        companyId: input.companyId,
        description: product.description,
        documentId: input.documentId,
        ncm: product.ncm,
        ordinal: BigInt(product.lineNumber),
        quantity: product.commercialQuantity,
        totalValue: product.totalValue,
        unitValue: product.unitValue,
      })),
    )

    const boxes = buildPackageBoxRows({
      emitterTaxId: input.document.issuer.taxId,
      products: input.document.products,
    })
    /** Peso só na nota de item único: com duas linhas o `pesoB` é da carga, não da caixa. */
    const grossWeightGrams = deriveBoxGrossWeightGrams({
      products: input.document.products,
      volumes: input.document.volumes,
    })
    await writePackageBoxes({
      boxes,
      companyId: input.companyId,
      grossWeightGrams,
      tx: input.tx,
    })
  }

  if (input.document.volumes.length > 0) {
    await input.tx.insert(nfeVolumes).values(
      input.document.volumes.map((volume, index) => ({
        companyId: input.companyId,
        documentId: input.documentId,
        grossWeight: volume.grossWeight ?? '0',
        netWeight: volume.netWeight ?? '0',
        ordinal: BigInt(index + 1),
        quantity: volume.quantity ?? '0',
        species: volume.species ?? null,
      })),
    )
  }

  /**
   * Spec 237: a nota nova pode ser a que uma prévia espera. Savepoint próprio — nunca derruba nem
   * espera a importação (`cargo-preview-reevaluation.writer.ts`).
   */
  await requestCargoPreviewReevaluation({
    companyId: input.companyId,
    emitterTaxId: input.document.issuer.taxId,
    ...(input.logger === undefined ? {} : { logger: input.logger }),
    tx: input.tx,
  })
}

/**
 * Spec 085: a caixa entra sem medida, e a linha existente carrega a medição do conferente — nota
 * nova do mesmo produto nunca a reescreve. O único campo que ela acrescenta é o GTIN, e só onde
 * ainda é nulo: um GTIN já gravado não troca pelo da nota seguinte.
 */
export async function writePackageBoxes(input: {
  readonly boxes: readonly PackageBoxRow[]
  readonly companyId: string
  readonly grossWeightGrams: number | null
  readonly tx: Transaction
}): Promise<void> {
  if (input.boxes.length === 0) return

  await input.tx
    .insert(nfePackageBoxes)
    .values(
      input.boxes.map((box) => ({
        ...box,
        companyId: input.companyId,
        ...(input.grossWeightGrams === null ? {} : { grossWeightGrams: input.grossWeightGrams }),
      })),
    )
    .onConflictDoUpdate({
      set: { cartonGtin: sql`excluded.carton_gtin` },
      setWhere: sql`${nfePackageBoxes.cartonGtin} is null and excluded.carton_gtin is not null`,
      target: [
        nfePackageBoxes.companyId,
        nfePackageBoxes.emitterTaxId,
        nfePackageBoxes.productCode,
        nfePackageBoxes.commercialUnit,
      ],
    })
}

function buildParties(
  document: NfeXmlDocument,
): readonly { readonly id: string; readonly party: NfeXmlParty; readonly role: string }[] {
  const entries: { readonly party: NfeXmlParty | undefined; readonly role: string }[] = [
    { party: document.issuer, role: NFE_PARTICIPANT_ROLE.EMITTER },
    { party: document.recipient, role: NFE_PARTICIPANT_ROLE.RECIPIENT },
    { party: document.carrier, role: NFE_PARTICIPANT_ROLE.CARRIER },
    { party: document.pickup, role: NFE_PARTICIPANT_ROLE.PICKUP },
    { party: document.delivery, role: NFE_PARTICIPANT_ROLE.DELIVERY },
  ]

  return entries.flatMap((entry) =>
    entry.party === undefined
      ? []
      : [{ id: crypto.randomUUID(), party: entry.party, role: entry.role }],
  )
}

function resolveAccessKey(normalizedXml: ImportedNfeXml): string {
  return normalizedXml.kind === 'nfe-event'
    ? normalizedXml.event.accessKey
    : normalizedXml.document.accessKey
}

async function findStoredObjectId(params: {
  readonly bucket: string
  readonly companyId: string
  readonly objectKey: string
  readonly provider: string
  readonly tx: Transaction
}): Promise<string> {
  const [existing] = await params.tx
    .select({ id: storedObjects.id })
    .from(storedObjects)
    .where(
      and(
        eq(storedObjects.companyId, params.companyId),
        eq(storedObjects.provider, params.provider),
        eq(storedObjects.bucket, params.bucket),
        eq(storedObjects.objectKey, params.objectKey),
      ),
    )
    .limit(1)
  if (existing === undefined) throw new Error('NFE_IMPORT_STORED_OBJECT_MISSING')
  return existing.id
}
