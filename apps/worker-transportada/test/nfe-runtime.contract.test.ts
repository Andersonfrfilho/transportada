/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { startWorkerRuntime } from '../src/main.js'
import { OutboxRelayLoop } from '../src/outbox/application/outbox-relay-loop.service.js'

const ENVIRONMENT = {
  APP_ENV: 'test',
  DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:5432/transportada',
  ENCRYPTION_ACTIVE_KEY_ID: 'test-key',
  ENCRYPTION_KEYRING_JSON: '{"test-key":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="}',
  NOTIFICATION_SUPPRESSION_HMAC_KEY: Buffer.alloc(32, 9).toString('base64'),
  LOG_LEVEL: 'info',
  QUEUE_PREFIX: 'transportada.runtime.contract',
  RABBITMQ_URL: 'amqp://guest:guest@127.0.0.1:5672',
  WORKER_PORT: '53002',
} as const

describe('NF-e worker runtime contract', () => {
  test('logs relay failures with the configured domain-specific message', async () => {
    const errors: readonly string[] = []
    const mutableErrors: string[] = []
    const loop = new OutboxRelayLoop({
      claimOwner: 'transportada.runtime.contract.relay',
      clock: {
        clearInterval(timer) {
          clearInterval(timer)
        },
        setInterval(handler, intervalMs) {
          return setInterval(handler, intervalMs)
        },
      },
      failureMessage: 'cte_outbox_relay_failed',
      intervalMs: 60_000,
      leaseMs: 30_000,
      limit: 25,
      logger: {
        error(message) {
          mutableErrors.push(message)
        },
        info() {},
        warn() {},
      },
      relay: {
        async relayDueEntries() {
          throw new Error('relation "cte_issuance_outbox" does not exist')
        },
      },
    })

    loop.start()
    await Bun.sleep(0)
    await loop.close()

    expect(errors.concat(mutableErrors)).toEqual(['cte_outbox_relay_failed'])
  })

  test('starts relay plus synthetic/import/distribution consumers independently and drains them before infrastructure shutdown', async () => {
    const calls: string[] = []
    const importCancellation = createDeferred()
    const runtime = await startWorkerRuntime({
      dependencies: {
        createDatabase() {
          return {
            close: async () => {
              calls.push('database.close')
            },
            db: {},
            healthCheck: async () => ({ healthy: true as const }),
          }
        },
        createLogger() {
          return {
            error() {},
            async flush() {},
            info() {},
            stop() {},
            warn() {},
          }
        },
        createRabbitMqProvider: async ({ topology }) => ({
          close: async () => {
            calls.push(`provider.close:${topology.queue}`)
          },
          consume: async () => {
            throw new Error('Runtime contract should inject consumers directly')
          },
          healthCheck: async () => ({ healthy: true as const }),
          publish: async () => undefined,
        }),
        createStorageGateway() {
          return {
            close: async () => {
              calls.push('storage.close')
            },
            deleteObject: async () => undefined,
            getObjectStream: async () => new ReadableStream<Uint8Array>(),
            headObject: async () => undefined,
            healthCheck: async () => ({ healthy: true as const }),
            storeObject: async () => ({
              bucket: 'bucket',
              contentLength: 0,
              contentType: 'application/xml',
              disposition: 'created' as const,
              key: 'key',
              provider: 's3' as const,
              sha256: '0'.repeat(64),
            }),
          }
        },
        startDistributionConsumer: async () => ({
          cancel: async () => {
            calls.push('distribution.cancel')
          },
        }),
        startCteIssuanceConsumer: async () => ({
          cancel: async () => {
            calls.push('cteIssuance.cancel')
          },
        }),
        startMdfeIssuanceConsumer: async () => ({
          cancel: async () => {
            calls.push('mdfeIssuance.cancel')
          },
        }),
        startNfseIssuanceConsumer: async () => ({
          cancel: async () => {
            calls.push('nfseIssuance.cancel')
          },
        }),
        startNotificationConsumer: async () => ({ cancel: async (): Promise<void> => undefined }),
        startInvitationDeliveryConsumer: async () => ({
          cancel: async () => {
            calls.push('invitationDelivery.cancel')
          },
        }),
        startPasswordResetDeliveryConsumer: async () => ({
          cancel: async () => {
            calls.push('passwordResetDelivery.cancel')
          },
        }),
        startAggregateAttachmentConsumer: async () => ({
          cancel: async () => {
            calls.push('aggregateAttachment.cancel')
          },
        }),
        startAccessKeyLookupConsumer: async () => ({
          cancel: async () => {
            calls.push('accessKeyLookup.cancel')
          },
        }),
        startCargoPreviewConsumer: async () => ({
          cancel: async () => {
            calls.push('cargoPreview.cancel')
          },
        }),
        startContractorProofExportConsumer: async () => ({
          cancel: async () => {
            calls.push('contractorProofExport.cancel')
          },
        }),
        startDeliveryProofProcessingConsumer: async () => ({
          cancel: async () => {
            calls.push('deliveryProofProcessing.cancel')
          },
        }),
        startContractorMailOutboundConsumer: async () => ({
          cancel: async () => {
            calls.push('contractorMailOutbound.cancel')
          },
        }),
        startContractorMailInboundConsumer: async () => ({
          cancel: async () => {
            calls.push('contractorMailInbound.cancel')
          },
        }),
        startCargoLayoutConsumer: async () => ({
          cancel: async () => {
            calls.push('cargoLayout.cancel')
          },
        }),
        startJobRunConsumer: async () => ({
          cancel: async () => {
            calls.push('jobRun.cancel')
          },
        }),
        startFoundationSyntheticConsumer: async () => ({
          cancel: async () => {
            calls.push('synthetic.cancel')
          },
        }),
        startHealthServer() {
          return {
            port: 53002,
            stop: async () => {
              calls.push('health.stop')
            },
          }
        },
        startImportConsumer: async () => ({
          cancel: async () => {
            calls.push('import.cancel')
            await importCancellation.promise
          },
        }),
      },
      environment: ENVIRONMENT,
    })

    const stops = [runtime.shutdown.stop(), runtime.shutdown.stop()]
    await Bun.sleep(0)
    expect(calls).toEqual(['synthetic.cancel', 'import.cancel'])

    importCancellation.resolve()
    await Promise.all(stops)

    expect(calls).toEqual([
      'synthetic.cancel',
      'import.cancel',
      'distribution.cancel',
      'accessKeyLookup.cancel',
      'cteIssuance.cancel',
      'mdfeIssuance.cancel',
      'nfseIssuance.cancel',
      'invitationDelivery.cancel',
      'passwordResetDelivery.cancel',
      'aggregateAttachment.cancel',
      'cargoPreview.cancel',
      'contractorProofExport.cancel',
      'deliveryProofProcessing.cancel',
      'contractorMailOutbound.cancel',
      'contractorMailInbound.cancel',
      'cargoLayout.cancel',
      'jobRun.cancel',
      'storage.close',
      'provider.close:transportada.runtime.contract.synthetic.v1.main.queue',
      'provider.close:transportada.runtime.contract.nfe-import.v1.main.queue',
      'provider.close:transportada.runtime.contract.nfe-distribution.v1.main.queue',
      'provider.close:transportada.runtime.contract.nfe-access-key.v1.main.queue',
      'provider.close:transportada.runtime.contract.cte-issuance.v1.main.queue',
      'provider.close:transportada.runtime.contract.mdfe-issuance.v1.main.queue',
      'provider.close:transportada.runtime.contract.nfse-issuance.v1.main.queue',
      'provider.close:transportada.runtime.contract.invitation-delivery.v1.main.queue',
      'provider.close:transportada.runtime.contract.password-reset-delivery.v1.main.queue',
      /**
       * ⚠️ Esta linha **faltava**, e a ausência dela é que deixou o defeito passar: o publisher do
       * anexo do agregado nasceu fora do grupo de fechamento, a conexão ficava aberta, o processo
       * não saía no SIGTERM — e todo deploy da staging morreu no gate de integração. A lista aqui é
       * a única que enumera o que fecha; trilho novo entra nela junto com o `cancel` dele.
       */
      'provider.close:transportada.runtime.contract.aggregate-attachment.v1.main.queue',
      // Spec 237 Fase 4a: o trilho da prévia, com o mesmo cuidado do anexo — fecha junto, ou o
      // processo não sai no SIGTERM.
      'provider.close:transportada.runtime.contract.cargo-preview.v1.main.queue',
      // Spec 354 D1: o trilho do PDF de comprovantes do portal fecha junto, ou o processo não sai no SIGTERM.
      'provider.close:transportada.runtime.contract.contractor-proof-export.v1.main.queue',
      // Spec 265: o trilho do comprovante fecha junto, ou o processo não sai no SIGTERM.
      'provider.close:transportada.runtime.contract.delivery-proof-processing.v1.main.queue',
      'provider.close:transportada.runtime.contract.contractor-mail-outbound.v1.main.queue',
      'provider.close:transportada.runtime.contract.contractor-mail-inbound.v1.main.queue',
      'provider.close:transportada.runtime.contract.cargo-layout.v1.main.queue',
      'provider.close:transportada.runtime.contract.job-run.v1.main.queue',
      'provider.close:transportada.runtime.contract.notification.v1.main.queue',
      'database.close',
      'health.stop',
    ])
  })

  test('reports readiness with storage as a first-class dependency', async () => {
    const runtime = await startWorkerRuntime({
      dependencies: {
        createDatabase() {
          return {
            close: async () => undefined,
            db: {},
            healthCheck: async () => ({ healthy: true as const }),
          }
        },
        createLogger() {
          return {
            error() {},
            async flush() {},
            info() {},
            stop() {},
            warn() {},
          }
        },
        createRabbitMqProvider: async () => ({
          close: async () => undefined,
          consume: async () => {
            throw new Error('Runtime contract should inject consumers directly')
          },
          healthCheck: async () => ({ healthy: true as const }),
          publish: async () => undefined,
        }),
        createStorageGateway() {
          return {
            close: async () => undefined,
            deleteObject: async () => undefined,
            getObjectStream: async () => new ReadableStream<Uint8Array>(),
            headObject: async () => undefined,
            healthCheck: async () => {
              throw new Error('storage down')
            },
            storeObject: async () => ({
              bucket: 'bucket',
              contentLength: 0,
              contentType: 'application/xml',
              disposition: 'created' as const,
              key: 'key',
              provider: 's3' as const,
              sha256: '0'.repeat(64),
            }),
          }
        },
        startDistributionConsumer: async () => undefined,
        startCteIssuanceConsumer: async () => undefined,
        startMdfeIssuanceConsumer: async () => undefined,
        startNfseIssuanceConsumer: async () => undefined,
        startNotificationConsumer: async () => undefined,
        startInvitationDeliveryConsumer: async () => undefined,
        startPasswordResetDeliveryConsumer: async () => undefined,
        startAggregateAttachmentConsumer: async () => undefined,
        startAccessKeyLookupConsumer: async () => undefined,
        startCargoPreviewConsumer: async () => undefined,
        startContractorProofExportConsumer: async () => undefined,
        startDeliveryProofProcessingConsumer: async () => undefined,
        startContractorMailOutboundConsumer: async () => undefined,
        startContractorMailInboundConsumer: async () => undefined,
        startCargoLayoutConsumer: async () => undefined,
        startJobRunConsumer: async () => undefined,
        startFoundationSyntheticConsumer: async () => undefined,
        startHealthServer() {
          return {
            port: 53003,
            stop: async () => undefined,
          }
        },
        startImportConsumer: async () => undefined,
      },
      environment: ENVIRONMENT,
    })

    const response = await new Response(
      JSON.stringify(
        await new (await import('../src/health/health.service.js')).WorkerHealthService({
          database: { healthCheck: async () => ({ healthy: true as const }) },
          rabbitMq: { healthCheck: async () => ({ healthy: true as const }) },
          storage: {
            healthCheck: async () => {
              throw new Error('storage down')
            },
          },
        }).ready(),
      ),
    )
    expect(JSON.parse(await response.text())).toEqual({
      dependencies: {
        database: 'up',
        rabbitmq: 'up',
        storage: 'down',
      },
      service: 'worker',
      status: 'degraded',
      timestamp: expect.any(String),
    })

    await runtime.shutdown.stop()
  })
})

function createDeferred(): { promise: Promise<void>; resolve: () => void } {
  let resolvePromise: (() => void) | undefined
  const promise = new Promise<void>((resolve) => {
    resolvePromise = resolve
  })

  return {
    promise,
    resolve() {
      if (!resolvePromise) {
        throw new Error('Deferred resolver is unavailable')
      }
      resolvePromise()
    },
  }
}
