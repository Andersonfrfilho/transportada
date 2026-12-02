/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { and, eq } from 'drizzle-orm'

import {
  nfeDocuments,
  nfeEvents,
  nfeImportItems,
  storedObjects,
} from '../../src/database/nfe.schema.js'
import {
  createStatusHarness,
  DATABASE_URL,
  documentXml,
  eventXml,
  newAccessKey,
} from '../nfe-document-status/nfe-document-status.fixture.js'

const describeDatabase = DATABASE_URL ? describe : describe.skip

const BUCKET = 'transportada-private'
const SHA256 = 'c'.repeat(64)

describeDatabase('import reuses a stored object that already exists under the same key', () => {
  const harness = createStatusHarness('nfe-import-existing-object')
  const companyId = harness.companyA
  const db = harness.db
  const writers = harness.connect()

  beforeAll(async () => {
    await harness.setup()
  })

  afterAll(async () => {
    await harness.cleanup()
  })

  async function insertPendingItem(importId: string): Promise<string> {
    const sourceObjectId = crypto.randomUUID()
    await db.insert(storedObjects).values({
      bucket: BUCKET,
      companyId,
      id: sourceObjectId,
      mimeType: 'application/xml',
      objectKey: `staging/existing-object/${sourceObjectId}.xml`,
      provider: 'minio',
      purpose: 'import_source',
      sha256: SHA256,
      sizeBytes: 128n,
      status: 'staging',
    })
    const itemId = crypto.randomUUID()
    await db.insert(nfeImportItems).values({
      companyId,
      id: itemId,
      importId,
      ordinal: 1n,
      sourceEntry: 'item.xml',
      sourceName: 'item.xml',
      sourceObjectId,
      sourceSha256: SHA256,
      status: 'pending',
    })
    return itemId
  }

  async function insertExistingObject(params: {
    readonly key: string
    readonly purpose: 'nfe_document' | 'nfe_event'
  }): Promise<string> {
    const existingId = crypto.randomUUID()
    await db.insert(storedObjects).values({
      bucket: BUCKET,
      companyId,
      id: existingId,
      mimeType: 'application/xml',
      objectKey: params.key,
      provider: 'minio',
      purpose: params.purpose,
      sha256: SHA256,
      sizeBytes: 256n,
      status: 'final',
    })
    return existingId
  }

  it('stores the event pointing at the object that already holds the key', async () => {
    const accessKey = newAccessKey()
    harness.accessKeys.add(accessKey)
    const importId = await harness.createImport({
      companyId,
      requestedByUserId: harness.userId,
      source: 'upload',
    })
    const itemId = await insertPendingItem(importId)
    const key = `tenants/${companyId}/nfe-events/${accessKey}/110110-1.xml`
    const existingId = await insertExistingObject({ key, purpose: 'nfe_event' })

    await writers.imports.completeItem({
      finalObject: {
        bucket: BUCKET,
        key,
        objectId: crypto.randomUUID(),
        sha256: SHA256,
        sizeBytes: 256,
      },
      itemId,
      normalizedXml: eventXml({
        accessKey,
        protocol: '135260000000078',
        sequence: '1',
        statusCode: '135',
        type: '110110',
      }),
      status: 'imported',
    })

    const [event] = await db
      .select()
      .from(nfeEvents)
      .where(and(eq(nfeEvents.companyId, companyId), eq(nfeEvents.targetAccessKey, accessKey)))
    expect(event?.xmlObjectId).toBe(existingId)
  })

  it('stores the document pointing at the object that already holds the key', async () => {
    const accessKey = newAccessKey()
    harness.accessKeys.add(accessKey)
    const importId = await harness.createImport({
      companyId,
      requestedByUserId: harness.userId,
      source: 'upload',
    })
    const itemId = await insertPendingItem(importId)
    const key = `tenants/${companyId}/nfe-documents/${accessKey}/original.xml`
    const existingId = await insertExistingObject({ key, purpose: 'nfe_document' })

    await writers.imports.completeItem({
      finalObject: {
        bucket: BUCKET,
        key,
        objectId: crypto.randomUUID(),
        sha256: SHA256,
        sizeBytes: 256,
      },
      itemId,
      normalizedXml: documentXml({ accessKey }),
      status: 'imported',
    })

    const [document] = await db
      .select()
      .from(nfeDocuments)
      .where(and(eq(nfeDocuments.companyId, companyId), eq(nfeDocuments.accessKey, accessKey)))
    expect(document?.xmlObjectId).toBe(existingId)
  })
})
