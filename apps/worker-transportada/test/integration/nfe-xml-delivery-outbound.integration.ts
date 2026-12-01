/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2, contra Postgres (o storage é o dublê em memória): o e-mail do XML da NF-e ao cliente sai com o XML
 * guardado da nota como anexo `NFe<chave>.xml`, conferido pelo hash que o pedido copiou, sem cadeia de resposta e com o
 * `Reply-To` do escritório. O registro (`nfe_xml_deliveries`) fecha em `sent`, ou em `failed` com o motivo da lista
 * fechada quando o XML sumiu. Outra empresa não enxerga o anexo.
 */
import { createHash } from 'node:crypto'

import { afterAll, describe, expect, test } from 'bun:test'
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { sql } from 'drizzle-orm'

import { sendContractorMailOutboundMessage } from '../../src/contractor-mail/application/send-contractor-mail-outbound-message.use-case.js'
import { createDrizzleContractorMailOutboundWorkerRepository } from '../../src/contractor-mail/infrastructure/drizzle-contractor-mail-outbound-worker.repository.js'
import { createResendMailGateway } from '../../src/contractor-mail/infrastructure/resend-mail.gateway.js'
import { nfeDocuments, storedObjects } from '../../src/database/nfe.schema.js'
import { CONTRACTOR_MAIL_OUTBOUND_EVENT_TYPE } from '../../src/messaging/contractor-mail-outbound-envelope.schema.js'
import { createContractorMailOutboundAttachments } from '../../src/occurrence-conversation/infrastructure/drizzle-conversation-mail-attachments.repository.js'
import { createNfeStorageGateway } from '../../src/storage/infrastructure/nfe-storage-gateway.js'
import { createInMemoryObjectStorageProvider } from '../fixtures/in-memory-object-storage.fixture.js'

const databaseUrl = process.env.DATABASE_URL
const bucket = 'transportada-test'
const describeIntegration = databaseUrl !== undefined ? describe : describe.skip

const XML = new TextEncoder().encode(
  '<?xml version="1.0" encoding="UTF-8"?><nfeProc versao="4.00"><NFe/></nfeProc>',
)
const XML_SHA256 = createHash('sha256').update(XML).digest('hex')

describeIntegration('o XML da NF-e sai anexado ao e-mail do cliente (spec 349 T2)', () => {
  const provider = createDrizzleProvider({ connection: databaseUrl ?? 'postgres://unused' })
  const database = provider.db
  const storage = createNfeStorageGateway({
    provider: createInMemoryObjectStorageProvider({ maxObjectSizeBytes: 25 * 1024 * 1024 }),
    finalBucket: bucket,
    stagingBucket: bucket,
  })
  const keys: string[] = []
  let sequence = 0

  afterAll(async () => {
    await Promise.allSettled(keys.map((key) => storage.deleteObject({ bucket, key })))
    await provider.close?.()
  })

  async function seed(input: { readonly officeEmail: boolean; readonly uploadObject: boolean }) {
    const companyId = crypto.randomUUID()
    const userId = crypto.randomUUID()
    const importId = crypto.randomUUID()
    const objectId = crypto.randomUUID()
    const documentId = crypto.randomUUID()
    const tripId = crypto.randomUUID()
    const tripDocumentId = crypto.randomUUID()
    const deliveryId = crypto.randomUUID()
    const mailMessageId = crypto.randomUUID()
    sequence += 1
    const accessKey = `${'3526'.padEnd(32, '1')}${String(Date.now() % 1e8).padStart(8, '0')}${String(sequence).padStart(4, '0')}`
    const key = `tenants/${companyId}/nfe/${objectId}.xml`

    await database.execute(sql`insert into companies (id, status) values (${companyId}, 'active')`)
    await database.execute(
      sql`insert into identity_users (id, status) values (${userId}, 'active')`,
    )
    await database.execute(
      sql`insert into user_company_memberships (id, user_id, company_id, status)
          values (${crypto.randomUUID()}, ${userId}, ${companyId}, 'active')`,
    )
    if (input.officeEmail) {
      await database.execute(
        sql`insert into company_contacts (company_id, kind, value, position)
            values (${companyId}, 'email', 'escritorio@transportadora.example.test', 0)`,
      )
    }
    await database.execute(
      sql`insert into nfe_imports (id, company_id, correlation_id, idempotency_key, request_fingerprint,
            requested_by_user_id, source, status, received_count)
          values (${importId}, ${companyId}, 'nfe-xml-delivery', ${`idem-${importId}`},
            ${`fingerprint-${importId}`}, ${userId}, 'upload', 'completed', 1)`,
    )
    if (input.uploadObject) {
      keys.push(key)
      await storage.storeObject({
        body: XML,
        bucket,
        contentLength: XML.byteLength,
        contentType: 'application/xml',
        key,
        sha256: XML_SHA256,
      })
    }
    await database.insert(storedObjects).values({
      bucket,
      companyId,
      id: objectId,
      mimeType: 'application/xml',
      objectKey: key,
      provider: 'minio',
      purpose: 'nfe_document',
      sha256: XML_SHA256,
      sizeBytes: BigInt(XML.byteLength),
      status: 'final',
    })
    await database.insert(nfeDocuments).values({
      accessKey,
      authorizationProtocol: '135260000000001',
      companyId,
      createdByUserId: userId,
      id: documentId,
      importId,
      issuedAt: new Date('2026-11-30T12:00:00.000Z'),
      model: '55',
      number: String(sequence),
      operationNature: 'Venda',
      operationType: '1',
      productsValue: '10.0000',
      series: '1',
      source: 'upload',
      status: 'authorized',
      totalValue: '10.0000',
      xmlObjectId: objectId,
      xmlSha256: XML_SHA256,
    })
    await database.execute(sql`insert into trips (id, company_id) values (${tripId}, ${companyId})`)
    await database.execute(
      sql`insert into trip_documents (id, company_id, trip_id, nfe_document_id)
          values (${tripDocumentId}, ${companyId}, ${tripId}, ${documentId})`,
    )
    await database.execute(sql`
      insert into contractor_mail_threads (id, company_id, contractor_id, subject_type, subject_id, reply_token_hash)
      values (${deliveryId}, ${companyId}, null, 'nfe_xml_delivery', ${deliveryId}, ${createHash('sha256').update(crypto.randomUUID()).digest('hex')})
    `)
    await database.execute(sql`
      insert into contractor_mail_messages (id, company_id, thread_id, direction, actor_user_id, from_address, subject, to_addresses, body_text, body_html, delivery_status)
      values (${mailMessageId}, ${companyId}, ${deliveryId}, 'outbound', ${userId}, 'envio@transportadora.example.test', ${`NF-e ${sequence}`}, array['compras@cliente.example.test'], 'Segue o XML.', '<p>Segue o XML.</p>', 'queued')
    `)
    await database.execute(sql`
      insert into nfe_xml_deliveries (id, company_id, request_id, nfe_document_id, trip_id, trip_document_id,
        requester_kind, requested_by_user_id, channel, address, address_source, status, delivery_key, attempt,
        mail_message_id, xml_sha256)
      values (${deliveryId}, ${companyId}, ${crypto.randomUUID()}, ${documentId}, ${tripId}, ${tripDocumentId},
        'driver', ${userId}, 'app', 'compras@cliente.example.test', 'client', 'queued',
        ${`nfe-xml:${documentId}:compras@cliente.example.test`}, 0, ${mailMessageId}, ${XML_SHA256})
    `)
    return { accessKey, companyId, deliveryId, mailMessageId }
  }

  function send(seeded: { readonly companyId: string; readonly mailMessageId: string }) {
    const bodies: Record<string, unknown>[] = []
    const run = sendContractorMailOutboundMessage(
      {
        companyId: seeded.companyId,
        correlationId: 'nfe-xml-delivery-integration',
        eventId: crypto.randomUUID(),
        occurredAt: new Date().toISOString(),
        payload: { messageId: seeded.mailMessageId },
        type: CONTRACTOR_MAIL_OUTBOUND_EVENT_TYPE.MESSAGE_SEND_REQUESTED,
        version: 1,
      },
      {
        attachments: createContractorMailOutboundAttachments({ database, storage }),
        mailGateway: createResendMailGateway({
          fetch: async (_target, init) => {
            bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
            return Response.json({ id: `em_${crypto.randomUUID()}` })
          },
        }),
        repository: {
          ...createDrizzleContractorMailOutboundWorkerRepository(database),
          findSettingsByCompanyId: async () => ({
            id: crypto.randomUUID(),
            replyDomain: 'resposta.transportadora.example.test',
            secretEnvelope: {},
            senderAddress: 'envio@transportadora.example.test',
            senderName: 'Transportadora',
          }),
        },
        secretService: {
          decrypt: async () => ({
            apiKey: 're_test',
            replyTokenSecret: 'a'.repeat(64),
            webhookSigningSecret: 'whsec_test',
          }),
        },
      },
    )
    return { bodies, run }
  }

  async function deliveryRow(deliveryId: string) {
    const [row] = await database.execute<{
      reason: null | string
      sent_at: Date | null
      status: string
    }>(sql`select status, reason, sent_at from nfe_xml_deliveries where id = ${deliveryId}`)
    return row
  }

  test('o XML sai como NFe<chave>.xml, com o Reply-To do escritório e sem cadeia; o registro fecha em sent', async () => {
    const seeded = await seed({ officeEmail: true, uploadObject: true })

    const { bodies, run } = send(seeded)
    expect(await run).toMatchObject({ outcome: 'sent' })

    expect(bodies[0]?.attachments).toEqual([
      {
        content: Buffer.from(XML).toString('base64'),
        content_type: 'application/xml',
        filename: `NFe${seeded.accessKey}.xml`,
      },
    ])
    expect(bodies[0]?.reply_to).toEqual('escritorio@transportadora.example.test')
    expect(JSON.stringify(bodies[0]?.headers ?? {})).not.toContain('In-Reply-To')
    const row = await deliveryRow(seeded.deliveryId)
    expect(row?.status).toBe('sent')
    expect(row?.reason).toBeNull()
    expect(row?.sent_at).not.toBeNull()
  })

  test('sem e-mail do escritório: sai sem Reply-To, nunca com o token da conversa', async () => {
    const seeded = await seed({ officeEmail: false, uploadObject: true })

    const { bodies, run } = send(seeded)
    expect(await run).toMatchObject({ outcome: 'sent' })
    expect(bodies[0]?.reply_to).toBeUndefined()
  })

  test('XML fora do bucket: failed com xml_unavailable, sem chamar o Resend', async () => {
    const seeded = await seed({ officeEmail: true, uploadObject: false })

    const { bodies, run } = send(seeded)
    expect(await run).toMatchObject({ outcome: 'failed', reason: 'attachment_unavailable' })
    expect(bodies).toEqual([])
    const row = await deliveryRow(seeded.deliveryId)
    expect(row?.status).toBe('failed')
    expect(row?.reason).toBe('xml_unavailable')
  })

  test('outra empresa não enxerga o anexo do registro', async () => {
    const seeded = await seed({ officeEmail: true, uploadObject: true })
    const port = createContractorMailOutboundAttachments({ database, storage })

    expect(
      await port.list({ companyId: crypto.randomUUID(), messageId: seeded.mailMessageId }),
    ).toEqual([])
    expect(
      await port.list({ companyId: seeded.companyId, messageId: seeded.mailMessageId }),
    ).toHaveLength(1)
  })
})
