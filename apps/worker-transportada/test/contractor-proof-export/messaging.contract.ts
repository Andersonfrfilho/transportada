/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 D1: o trilho — envelope que só carrega referência, topologia, relay da outbox, consumidor
 * (ack, retry do broker e fila morta) e a passada de recuperação.
 */
import { describe, expect, test } from 'bun:test'
import type { RabbitMqDisposition, RabbitMqProvider } from '@adatechnology/rabbitmq-provider'

import {
  ContractorProofExportOutboxRelayService,
  createContractorProofExportOutboxPublisher,
} from '../../src/contractor-proof-export/application/contractor-proof-export-outbox-relay.service.js'
import { createContractorProofExportSweepRelay } from '../../src/contractor-proof-export/application/contractor-proof-export-sweep.service.js'
import {
  CONTRACTOR_PROOF_EXPORT_EVENT_TYPE,
  contractorProofExportEnvelopeV1Schema,
  type ContractorProofExportEnvelopeV1,
} from '../../src/messaging/contractor-proof-export-envelope.schema.js'
import { buildContractorProofExportRabbitMqTopology } from '../../src/messaging/contractor-proof-export-rabbitmq-topology.js'
import { startContractorProofExportConsumer } from '../../src/runtime/contractor-proof-export-consumer.service.js'

const ENVELOPE: ContractorProofExportEnvelopeV1 = {
  companyId: '00000000-0000-4000-8000-0000000000d1',
  correlationId: 'correlation-1',
  eventId: '00000000-0000-4000-8000-0000000000d2',
  occurredAt: '2026-12-03T12:00:00.000Z',
  payload: { exportId: '00000000-0000-4000-8000-0000000000d3' },
  type: CONTRACTOR_PROOF_EXPORT_EVENT_TYPE.REQUESTED,
  version: 1,
}

describe('o envelope e a topologia do trilho de PDFs do portal (spec 354 D1)', () => {
  test('o envelope é estrito: filtro, recorte e dado de nota não atravessam o broker', () => {
    expect(contractorProofExportEnvelopeV1Schema.safeParse(ENVELOPE).success).toBeTrue()
    for (const extra of [{ filter: {} }, { scopeTaxIds: ['1'] }, { recipientName: 'x' }]) {
      const withExtra = { ...ENVELOPE, payload: { ...ENVELOPE.payload, ...extra } }
      expect(contractorProofExportEnvelopeV1Schema.safeParse(withExtra).success).toBeFalse()
    }
    expect(
      contractorProofExportEnvelopeV1Schema.safeParse({ ...ENVELOPE, extra: 1 }).success,
    ).toBeFalse()
  })

  test('main, retry e dead, com o prefixo da instalação', () => {
    const topology = buildContractorProofExportRabbitMqTopology({ queuePrefix: 'x' })
    expect(topology.queue).toBe('x.contractor-proof-export.v1.main.queue')
    expect(topology.retry?.queue).toBe('x.contractor-proof-export.v1.retry.queue')
    expect(topology.deadLetter?.queue).toBe('x.contractor-proof-export.v1.dead.queue')
    expect(topology.retry?.maxRetries).toBe(5)
  })
})

describe('o relay da outbox do trilho (spec 354 D1)', () => {
  test('publica o que venceu, marca publicado e ignora o que outro dono reivindicou', async () => {
    const published: string[] = []
    const marked: string[] = []
    const provider = {
      publish: async (envelope: ContractorProofExportEnvelopeV1) =>
        void published.push(envelope.eventId),
    } as unknown as RabbitMqProvider
    const relay = new ContractorProofExportOutboxRelayService({
      now: () => new Date('2026-12-03T12:00:00.000Z'),
      publisher: createContractorProofExportOutboxPublisher(provider),
      repository: {
        claimDueEntries: async () => [
          { claimOwner: 'me', envelope: ENVELOPE },
          {
            claimOwner: 'other',
            envelope: { ...ENVELOPE, eventId: '00000000-0000-4000-8000-0000000000d4' },
          },
        ],
        markPublished: async (params) => void marked.push(params.eventId),
      },
    })
    const result = await relay.relayDueEntries({ claimOwner: 'me', leaseMs: 1, limit: 10 })
    expect(result).toEqual({ claimedCount: 2, publishedCount: 1 })
    expect(published).toEqual([ENVELOPE.eventId])
    expect(marked).toEqual([ENVELOPE.eventId])
  })
})

describe('o consumidor do trilho (spec 354 D1)', () => {
  async function consume(
    generate: () => Promise<'failed' | 'generated' | 'retry_scheduled' | 'skipped'>,
    retryCount = 0,
  ) {
    let handler:
      | ((input: {
          payload: ContractorProofExportEnvelopeV1
          retryCount: number
        }) => Promise<RabbitMqDisposition>)
      | undefined
    const logs: Array<{ level: string; message: string; metadata: unknown }> = []
    const provider = {
      consume: async (options: { handler: typeof handler }) => {
        handler = options.handler
        return { cancel: async () => undefined }
      },
    } as unknown as RabbitMqProvider
    await startContractorProofExportConsumer({
      generate,
      logger: {
        error: (message, metadata) => logs.push({ level: 'error', message, metadata }),
        info: (message, metadata) => logs.push({ level: 'info', message, metadata }),
        warn: (message, metadata) => logs.push({ level: 'warn', message, metadata }),
      },
      maxRetries: 5,
      provider,
    })
    const disposition = await handler?.({ payload: ENVELOPE, retryCount })
    return { disposition, logs }
  }

  test('qualquer resultado do caso de uso é ack, e o log leva só ids opacos', async () => {
    for (const outcome of ['generated', 'skipped', 'failed', 'retry_scheduled'] as const) {
      const result = await consume(async () => outcome)
      expect(result.disposition).toEqual({ type: 'ack' })
      expect(result.logs[0]?.message).toBe(`contractor_proof_export_${outcome}`)
      expect(result.logs[0]?.level).toBe(outcome === 'failed' ? 'error' : 'info')
      expect(Object.keys(result.logs[0]?.metadata as object).sort()).toEqual([
        'companyId',
        'eventId',
        'exportId',
      ])
    }
  })

  test('o que escapa do caso de uso usa o retry do broker e, no limite, a fila morta', async () => {
    const boom = async (): Promise<never> => {
      throw new Error('banco fora')
    }
    expect((await consume(boom, 0)).disposition).toEqual({ type: 'retry' })
    expect((await consume(boom, 4)).disposition).toEqual({ type: 'retry' })
    expect((await consume(boom, 5)).disposition).toEqual({ type: 'dead-letter' })
  })
})

describe('a passada de recuperação (spec 354 D1)', () => {
  test('passada sem nada a fazer não loga; abandono vira erro, com contagem', async () => {
    const logs: string[] = []
    const logger = {
      error: (message: string) => logs.push(`error:${message}`),
      info: (message: string) => logs.push(`info:${message}`),
      warn: (message: string) => logs.push(`warn:${message}`),
    }
    const deleted: string[] = []
    function relayOf(result: {
      abandoned: number
      expired: number
      requeued: number
      resumed: number
    }) {
      return createContractorProofExportSweepRelay({
        bucket: 'private',
        deleteObject: async (location) => void deleted.push(`${location.bucket}/${location.key}`),
        logger,
        now: () => new Date('2026-12-03T12:00:00.000Z'),
        repository: {
          sweep: async (params) => {
            await params.deleteObject({ key: 'contractor-proof-exports/a.pdf' })
            return result
          },
        },
      })
    }
    await relayOf({ abandoned: 0, expired: 0, requeued: 0, resumed: 0 }).relayDueEntries()
    expect(logs).toEqual([])
    await relayOf({ abandoned: 1, expired: 2, requeued: 0, resumed: 1 }).relayDueEntries()
    expect(logs).toEqual([
      'error:contractor_proof_export_abandoned',
      'info:contractor_proof_export_sweep',
    ])
    expect(deleted[0]).toBe('private/contractor-proof-exports/a.pdf')
  })
})
