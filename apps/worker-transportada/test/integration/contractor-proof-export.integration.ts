/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1 contra Postgres: o SQL cru do worker (consulta do recorte, claim, nova tentativa,
 * recuperação e expiração) executa de verdade e respeita os CHECKs da migration da API — o que o
 * contrato com dublê não prova.
 */
import { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'

import { DrizzleContractorProofExportOutboxRepository } from '../../src/contractor-proof-export/infrastructure/drizzle-contractor-proof-export-outbox.repository.js'
import { createDrizzleContractorProofExportRepository } from '../../src/contractor-proof-export/infrastructure/drizzle-contractor-proof-export.repository.js'
import { createDrizzleContractorProofExportSweepRepository } from '../../src/contractor-proof-export/infrastructure/drizzle-contractor-proof-export-sweep.repository.js'
import { CONTRACTOR_PROOF_EXPORT_FAILURE } from '../../src/shared/contractor-proof-export.constant.js'
import { createCanhotoGraph, type CanhotoGraph } from '../fixtures/canhoto-graph.fixture.js'

const databaseUrl = process.env.DATABASE_URL
const describeDatabase = databaseUrl ? describe : describe.skip

const SCOPE_TAX_ID = '12345678000199'
const OTHER_TAX_ID = '99999999000100'
const NOW = new Date('2026-12-03T12:00:00.000Z')
const ISSUED_AT = '2026-12-02T15:00:00.000Z'
const PERIOD = {
  from: new Date('2026-12-01T03:00:00.000Z'),
  until: new Date('2026-12-04T03:00:00.000Z'),
}

describeDatabase('o trilho de PDFs do portal contra o banco (integration, spec 354 D1)', () => {
  const provider = createDrizzleProvider({ connection: databaseUrl ?? 'postgres://unused' })
  const db = provider.db
  const repository = createDrizzleContractorProofExportRepository(db)
  const sweepRepository = createDrizzleContractorProofExportSweepRepository(db)
  const outboxRepository = new DrizzleContractorProofExportOutboxRepository(db)
  let graph: CanhotoGraph
  let userId = ''
  let membershipId = ''
  let ownProof: Awaited<ReturnType<CanhotoGraph['seedProof']>>

  async function seedNote(input: {
    accessKey: string
    number: string
    taxId: string
    name: string
  }) {
    const proof = await graph.seedProof({
      accessKey: input.accessKey,
      createdAt: ISSUED_AT,
      noteNumber: input.number,
      noteSeries: '1',
    })
    await db.execute(sql`
      insert into nfe_participants (company_id, document_id, role, tax_id, legal_name)
      values (${graph.companyId}::uuid, ${proof.nfeDocumentId}::uuid, 'recipient', ${input.taxId}, ${input.name})`)
    return proof
  }

  async function insertExport(
    overrides: {
      attempt?: number
      claimExpiresAt?: string | null
      expiresAt?: string | null
      nextAttemptAt?: string | null
      objectKey?: string | null
      scopeKind?: 'bound'
      status?: string
      updatedAt?: string
    } = {},
  ): Promise<string> {
    const id = crypto.randomUUID()
    const status = overrides.status ?? 'pending'
    const isReady = status === 'ready' || status === 'expired'
    const attempt = overrides.attempt ?? 0
    const scopeKind = overrides.scopeKind ?? 'bound'
    await db.execute(sql`
      insert into contractor_proof_exports
        (id, company_id, requested_by_user_id, membership_id, scope_kind, scope_tax_ids, scope_signature,
         filter, idempotency_key, status, proof_count, attempt, max_attempts, next_attempt_at, failure_code,
         object_key, size_bytes, claim_owner, claim_expires_at, ready_at, expires_at, updated_at)
      values (${id}::uuid, ${graph.companyId}::uuid, ${userId}::uuid, ${membershipId}::uuid, ${scopeKind},
        array[${SCOPE_TAX_ID}]::text[],
        ${'s'.repeat(64)},
        jsonb_build_object('from', ${PERIOD.from.toISOString()}::text, 'until', ${PERIOD.until.toISOString()}::text),
        ${id.replaceAll('-', '').padEnd(64, '0')}, ${status}, 1, ${attempt}, 5,
        ${overrides.nextAttemptAt ?? null}::timestamptz,
        ${status === 'failed' ? 'GENERATION_FAILED' : null},
        ${isReady ? (overrides.objectKey ?? `contractor-proof-exports/${id}.pdf`) : null},
        ${isReady ? 10 : null},
        ${overrides.claimExpiresAt === undefined || overrides.claimExpiresAt === null ? null : 'worker-x'},
        ${overrides.claimExpiresAt ?? null}::timestamptz,
        ${isReady ? NOW.toISOString() : null}::timestamptz,
        ${isReady ? (overrides.expiresAt ?? NOW.toISOString()) : null}::timestamptz,
        ${overrides.updatedAt ?? NOW.toISOString()}::timestamptz)`)
    return id
  }

  async function exportRow(id: string) {
    const [row] = [
      ...(await db.execute<{
        attempt: number
        claim_owner: string | null
        expires_at: Date | null
        failure_code: string | null
        next_attempt_at: Date | null
        object_key: string | null
        status: string
      }>(sql`select status, attempt, failure_code, object_key, claim_owner, next_attempt_at, expires_at
             from contractor_proof_exports where id = ${id}::uuid`)),
    ]
    if (row === undefined) throw new Error('export row missing')
    return row
  }

  async function outboxFor(id: string) {
    return [
      ...(await db.execute<{ event_type: string; payload: unknown; next_attempt_at: Date }>(sql`
        select event_type, payload, next_attempt_at from contractor_proof_export_outbox
        where export_id = ${id}::uuid order by created_at`)),
    ]
  }

  beforeAll(async () => {
    graph = await createCanhotoGraph(db)
    const [membership] = [
      ...(await db.execute<{ id: string; user_id: string }>(sql`
        select id, user_id from user_company_memberships where company_id = ${graph.companyId}::uuid`)),
    ]
    userId = membership?.user_id ?? ''
    membershipId = membership?.id ?? ''
    ownProof = await seedNote({
      accessKey: '3'.repeat(44),
      name: 'Mercado Central',
      number: '1001',
      taxId: SCOPE_TAX_ID,
    })
    await seedNote({
      accessKey: '4'.repeat(44),
      name: 'Outro Cliente',
      number: '2002',
      taxId: OTHER_TAX_ID,
    })
  })

  afterAll(async () => {
    await db.execute(
      sql`delete from contractor_proof_export_outbox where company_id = ${graph.companyId}::uuid`,
    )
    await db.execute(
      sql`delete from contractor_proof_exports where company_id = ${graph.companyId}::uuid`,
    )
    await db.execute(sql`delete from nfe_participants where company_id = ${graph.companyId}::uuid`)
    await graph.cleanup()
    await provider.close()
  })

  function claimInput(
    taxIds: readonly string[],
    filter: { search?: string; status?: string } = {},
  ) {
    return {
      claim: {
        attempt: 1,
        companyId: graph.companyId,
        filter: {
          from: PERIOD.from,
          search: filter.search,
          status: filter.status,
          until: PERIOD.until,
        },
        id: crypto.randomUUID(),
        maxAttempts: 5,
        requestedByUserId: userId,
        scopeKind: 'bound' as const,
        scopeTaxIds: taxIds,
      },
      limit: 10,
      now: NOW,
    }
  }

  test('a consulta devolve só a nota do recorte, com destinatário e o objeto original', async () => {
    const proofs = await repository.listProofs(claimInput([SCOPE_TAX_ID]))
    expect(proofs).toHaveLength(1)
    expect(proofs[0]?.nfeDocumentId).toBe(ownProof.nfeDocumentId)
    expect(proofs[0]?.note).toMatchObject({
      number: '1001',
      recipientName: 'Mercado Central',
      series: '1',
    })
    // O cartão do PDF: chave, valor (numeric em texto) e emissão vêm do banco; emitente e cidade só existem se cadastrados.
    expect(proofs[0]?.note.accessKey).toBe('3'.repeat(44))
    expect(proofs[0]?.note.totalValue).toBe('10.0000')
    expect(proofs[0]?.note.issuedAt).toBeInstanceOf(Date)
    expect(proofs[0]?.note).toHaveProperty('emitterName')
    expect(proofs[0]?.note).toHaveProperty('recipientCity')
    expect(proofs[0]?.original.objectKey).toBe(ownProof.objectKey)
    expect(proofs[0]?.original.mimeType).toBe('image/jpeg')
  })

  test('recorte de outro CNPJ não vê a nota; recorte "all" ou sem documentos é erro definitivo (T5.2 B1)', async () => {
    expect(await repository.listProofs(claimInput([OTHER_TAX_ID]))).toHaveLength(1)
    const everything = claimInput([])
    const failure = { failureCode: CONTRACTOR_PROOF_EXPORT_FAILURE.invalidScope }

    await expect(repository.listProofs(everything)).rejects.toMatchObject(failure)
    await expect(
      repository.listProofs({ ...everything, claim: { ...everything.claim, scopeKind: 'all' } }),
    ).rejects.toMatchObject(failure)
    await expect(
      repository.listProofs({
        ...claimInput([SCOPE_TAX_ID]),
        claim: { ...claimInput([SCOPE_TAX_ID]).claim, scopeKind: 'all' },
      }),
    ).rejects.toMatchObject(failure)
  })

  test('busca por prefixo do número e por nome, e filtros de situação executam', async () => {
    expect(await repository.listProofs(claimInput([SCOPE_TAX_ID], { search: '100' }))).toHaveLength(
      1,
    )
    expect(
      await repository.listProofs(claimInput([SCOPE_TAX_ID], { search: 'mercado' })),
    ).toHaveLength(1)
    expect(
      await repository.listProofs(claimInput([SCOPE_TAX_ID], { search: '2002' })),
    ).toHaveLength(0)
    for (const status of ['delivered', 'late', 'returned', 'separating', 'transit']) {
      const rows = await repository.listProofs(claimInput([SCOPE_TAX_ID], { status }))
      expect(rows.length).toBeLessThanOrEqual(1)
    }
  })

  test('nota com um canhoto aceito e outro recusado traz só o aceito', async () => {
    const mixed = await seedNote({
      accessKey: '6'.repeat(44),
      name: 'Mista',
      number: '4004',
      taxId: SCOPE_TAX_ID,
    })
    const rejectedObjectId = crypto.randomUUID()
    await db.execute(sql`
      insert into stored_objects (id, company_id, bucket, object_key, provider, purpose, mime_type, sha256, size_bytes, status)
      values (${rejectedObjectId}::uuid, ${graph.companyId}::uuid, 'canhoto-integration', ${`proof/${rejectedObjectId}.jpg`}, 's3', 'delivery_proof', 'image/jpeg', ${'a'.repeat(64)}, 100, 'final')`)
    const secondEventId = crypto.randomUUID()
    await db.execute(sql`
      insert into trip_stop_events (id, company_id, stop_id, trip_document_id, kind, actor_user_id, created_at)
      select ${secondEventId}::uuid, company_id, stop_id, trip_document_id, 'returned', actor_user_id, created_at
      from trip_stop_events where id = ${mixed.stopEventId}::uuid`)
    await db.execute(sql`
      insert into trip_delivery_proofs
        (id, company_id, stop_event_id, kind, object_id, actor_user_id, canhoto_review, canhoto_review_reason,
         canhoto_review_origin, canhoto_review_at, created_at)
      select gen_random_uuid(), company_id, ${secondEventId}::uuid, kind, ${rejectedObjectId}::uuid, actor_user_id,
             'rejected', 'illegible', 'automatic', now(), created_at
      from trip_delivery_proofs where id = ${mixed.proofId}::uuid`)
    const proofs = await repository.listProofs(claimInput([SCOPE_TAX_ID], { search: '4004' }))
    expect(proofs).toHaveLength(1)
    expect(proofs[0]?.original.objectKey).toBe(mixed.objectKey)
  })

  test('canhoto recusado na conferência não sai, e período sem a nota devolve vazio', async () => {
    const rejected = await seedNote({
      accessKey: '5'.repeat(44),
      name: 'Recusada',
      number: '3003',
      taxId: SCOPE_TAX_ID,
    })
    await db.execute(
      sql`update trip_delivery_proofs set canhoto_review = 'rejected', canhoto_review_reason = 'illegible', canhoto_review_origin = 'automatic', canhoto_review_at = now() where id = ${rejected.proofId}::uuid`,
    )
    const input = claimInput([SCOPE_TAX_ID])
    expect((await repository.listProofs(input)).map((proof) => proof.note.number).sort()).toEqual([
      '1001',
      '4004',
    ])
    const outside = {
      ...input.claim,
      filter: {
        ...input.claim.filter,
        from: new Date('2026-01-01T00:00:00Z'),
        until: new Date('2026-01-02T00:00:00Z'),
      },
    }
    expect(await repository.listProofs({ ...input, claim: outside })).toHaveLength(0)
  })

  test('papel timbrado e nome de quem pediu têm fallback quando a empresa não tem perfil', async () => {
    expect(await repository.findLetterhead({ companyId: graph.companyId })).toEqual({
      legalName: 'Transportadora',
      logoBytes: undefined,
      taxLine: '',
    })
    expect(await repository.findExporterName({ userId })).toBeUndefined()
  })

  test('o claim entrega o pedido uma vez só e a reentrega não o toma de novo', async () => {
    const id = await insertExport()
    const first = await repository.claim({
      claimOwner: 'worker-1',
      companyId: graph.companyId,
      exportId: id,
      leaseMs: 60_000,
      now: NOW,
    })
    expect(first).toMatchObject({ attempt: 1, id, scopeKind: 'bound', scopeTaxIds: [SCOPE_TAX_ID] })
    expect(first?.filter.from.toISOString()).toBe(PERIOD.from.toISOString())
    expect(
      await repository.claim({
        claimOwner: 'worker-2',
        companyId: graph.companyId,
        exportId: id,
        leaseMs: 60_000,
        now: NOW,
      }),
    ).toBeUndefined()
    expect((await exportRow(id)).status).toBe('generating')
  })

  test('pronto: grava a chave, guarda o arquivo por sete dias e libera o claim', async () => {
    const id = await insertExport()
    await repository.claim({
      claimOwner: 'worker-1',
      companyId: graph.companyId,
      exportId: id,
      leaseMs: 60_000,
      now: NOW,
    })
    await repository.markReady({
      claimOwner: 'worker-2',
      companyId: graph.companyId,
      exportId: id,
      now: NOW,
      objectKey: 'k/other.pdf',
      sizeBytes: 5,
    })
    expect((await exportRow(id)).status).toBe('generating')
    await repository.markReady({
      claimOwner: 'worker-1',
      companyId: graph.companyId,
      exportId: id,
      now: NOW,
      objectKey: `k/${id}.pdf`,
      sizeBytes: 5,
    })
    const row = await exportRow(id)
    expect(row).toMatchObject({ claim_owner: null, object_key: `k/${id}.pdf`, status: 'ready' })
    expect(row.expires_at?.toISOString()).toBe('2026-12-10T12:00:00.000Z')
  })

  test('nova tentativa: volta a pending com data, grava o evento devido e só reclama depois dela', async () => {
    const id = await insertExport()
    const retryAt = new Date(NOW.getTime() + 30_000)
    await repository.claim({
      claimOwner: 'worker-1',
      companyId: graph.companyId,
      exportId: id,
      leaseMs: 60_000,
      now: NOW,
    })
    await repository.scheduleRetry({
      claimOwner: 'worker-1',
      companyId: graph.companyId,
      correlationId: 'correlation-9',
      exportId: id,
      nextAttemptAt: retryAt,
      now: NOW,
    })

    expect(await exportRow(id)).toMatchObject({ claim_owner: null, status: 'pending' })
    const events = await outboxFor(id)
    expect(events).toHaveLength(1)
    expect(events[0]?.event_type).toBe('requested')
    expect(events[0]?.payload).toEqual({ companyId: graph.companyId, exportId: id })
    expect(events[0]?.next_attempt_at.toISOString()).toBe(retryAt.toISOString())

    expect(
      await repository.claim({
        claimOwner: 'worker-1',
        companyId: graph.companyId,
        exportId: id,
        leaseMs: 60_000,
        now: NOW,
      }),
    ).toBeUndefined()
    const second = await repository.claim({
      claimOwner: 'worker-1',
      companyId: graph.companyId,
      exportId: id,
      leaseMs: 60_000,
      now: new Date(retryAt.getTime() + 1),
    })
    expect(second?.attempt).toBe(2)
  })

  test('falha definitiva grava o código e solta o claim', async () => {
    const id = await insertExport()
    await repository.claim({
      claimOwner: 'worker-1',
      companyId: graph.companyId,
      exportId: id,
      leaseMs: 60_000,
      now: NOW,
    })
    await repository.markFailed({
      claimOwner: 'worker-1',
      companyId: graph.companyId,
      exportId: id,
      failureCode: 'NO_PROOFS',
      now: NOW,
    })
    expect(await exportRow(id)).toMatchObject({
      claim_owner: null,
      failure_code: 'NO_PROOFS',
      status: 'failed',
    })
  })

  test('recuperação: retoma claim vencido, abandona no limite, reacorda pending perdido e expira o pronto vencido', async () => {
    const past = new Date(NOW.getTime() - 60 * 60 * 1000).toISOString()
    const resumed = await insertExport({ attempt: 1, claimExpiresAt: past, status: 'generating' })
    const abandoned = await insertExport({ attempt: 5, claimExpiresAt: past, status: 'generating' })
    const lost = await insertExport({ nextAttemptAt: null, status: 'pending', updatedAt: past })
    const covered = await insertExport({ nextAttemptAt: null, status: 'pending', updatedAt: past })
    await db.execute(sql`
      insert into contractor_proof_export_outbox
        (id, event_id, company_id, export_id, event_type, event_version, correlation_id, payload, attempt, next_attempt_at, created_at, updated_at)
      values (gen_random_uuid(), gen_random_uuid(), ${graph.companyId}::uuid, ${covered}::uuid, 'requested', 1, 'c', '{}'::jsonb, 0, ${NOW.toISOString()}::timestamptz, ${NOW.toISOString()}::timestamptz, ${NOW.toISOString()}::timestamptz)`)
    const expiring = await insertExport({
      expiresAt: past,
      objectKey: 'contractor-proof-exports/old.pdf',
      status: 'ready',
    })
    const keeping = await insertExport({
      expiresAt: new Date(NOW.getTime() + 86_400_000).toISOString(),
      status: 'ready',
    })

    const deleted: string[] = []
    const result = await sweepRepository.sweep({
      batchSize: 20,
      deleteObject: async ({ key }) => void deleted.push(key),
      now: NOW,
    })

    expect(result.abandoned).toBeGreaterThanOrEqual(1)
    expect(result.resumed).toBeGreaterThanOrEqual(1)
    expect(await exportRow(resumed)).toMatchObject({ claim_owner: null, status: 'pending' })
    expect(await outboxFor(resumed)).toHaveLength(1)
    expect(await exportRow(abandoned)).toMatchObject({
      failure_code: 'GENERATION_ABANDONED',
      status: 'failed',
    })
    expect(await outboxFor(abandoned)).toHaveLength(0)
    expect(await outboxFor(lost)).toHaveLength(1)
    expect(await outboxFor(covered)).toHaveLength(1)
    expect((await exportRow(expiring)).status).toBe('expired')
    expect(deleted).toContain('contractor-proof-exports/old.pdf')
    expect((await exportRow(keeping)).status).toBe('ready')
  })

  test('expiração que não consegue apagar o objeto deixa o pedido pronto para a próxima passada', async () => {
    const past = new Date(NOW.getTime() - 60_000).toISOString()
    const id = await insertExport({ expiresAt: past, status: 'ready' })
    await sweepRepository.sweep({
      batchSize: 20,
      deleteObject: async () => {
        throw new Error('bucket fora')
      },
      now: NOW,
    })
    expect((await exportRow(id)).status).toBe('ready')
  })

  test('varredura apaga o PDF de tentativas órfãs de pedido abandonado, falho na última hora e expirado (T5.2 B4)', async () => {
    const past = new Date(NOW.getTime() - 60 * 60 * 1000).toISOString()
    const longAgo = new Date(NOW.getTime() - 3 * 60 * 60 * 1000).toISOString()
    const keysOf = (id: string, attempts: number) =>
      Array.from(
        { length: attempts },
        (_, index) => `contractor-proof-exports/${graph.companyId}/${id}/${index + 1}.pdf`,
      )
    const abandoned = await insertExport({ attempt: 5, claimExpiresAt: past, status: 'generating' })
    const failedNow = await insertExport({ attempt: 2, status: 'failed' })
    const failedLongAgo = await insertExport({ attempt: 2, status: 'failed', updatedAt: longAgo })
    const expiring = await insertExport({
      attempt: 2,
      expiresAt: past,
      objectKey: 'contractor-proof-exports/kept-name.pdf',
      status: 'ready',
    })

    const deleted: string[] = []
    await sweepRepository.sweep({
      batchSize: 20,
      deleteObject: async ({ key }) => void deleted.push(key),
      now: NOW,
    })

    for (const key of [...keysOf(abandoned, 5), ...keysOf(failedNow, 2), ...keysOf(expiring, 2)]) {
      expect(deleted).toContain(key)
    }
    expect(deleted).toContain('contractor-proof-exports/kept-name.pdf')
    for (const key of keysOf(failedLongAgo, 2)) expect(deleted).not.toContain(key)
    expect((await exportRow(expiring)).status).toBe('expired')
  })

  test('o relay reivindica o evento devido uma vez, entrega o envelope válido e marca publicado', async () => {
    const id = await insertExport()
    const dueAt = new Date(NOW.getTime() - 1_000)
    await db.execute(sql`
      insert into contractor_proof_export_outbox
        (id, event_id, company_id, export_id, event_type, event_version, correlation_id, payload, attempt, next_attempt_at, created_at, updated_at)
      values (gen_random_uuid(), gen_random_uuid(), ${graph.companyId}::uuid, ${id}::uuid, 'requested', 1, 'relay-corr', jsonb_build_object('companyId', ${graph.companyId}::text, 'exportId', ${id}::text), 0, ${dueAt.toISOString()}::timestamptz, ${dueAt.toISOString()}::timestamptz, ${dueAt.toISOString()}::timestamptz)`)

    const claimed = (
      await outboxRepository.claimDueEntries({
        claimOwner: 'relay-1',
        leaseMs: 60_000,
        limit: 100,
        now: NOW,
      })
    ).filter((entry) => entry.envelope.payload.exportId === id)
    expect(claimed).toHaveLength(1)
    expect(claimed[0]?.envelope).toMatchObject({
      companyId: graph.companyId,
      correlationId: 'relay-corr',
      type: 'transportada.contractor-proof-export.requested',
      version: 1,
    })

    const again = (
      await outboxRepository.claimDueEntries({
        claimOwner: 'relay-2',
        leaseMs: 60_000,
        limit: 100,
        now: NOW,
      })
    ).filter((entry) => entry.envelope.payload.exportId === id)
    expect(again).toHaveLength(0)

    await outboxRepository.markPublished({
      claimOwner: 'relay-1',
      companyId: graph.companyId,
      eventId: claimed[0]?.envelope.eventId ?? '',
      publishedAt: NOW,
    })
    const [row] = [
      ...(await db.execute<{ published_at: Date | null }>(
        sql`select published_at from contractor_proof_export_outbox where export_id = ${id}::uuid`,
      )),
    ]
    expect(row?.published_at?.toISOString()).toBe(NOW.toISOString())
  })
})
