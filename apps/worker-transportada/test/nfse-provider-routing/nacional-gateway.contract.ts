/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { createNfseFiscalGateway } from '../../src/nfse-issuance/infrastructure/nfse-fiscal-gateway.js'
import type { NfseNacionalClientConfig } from '../../src/nfse-issuance/infrastructure/nfse-nacional.client.js'
import { createNfseFiscalStatusGateway } from '../../src/nfse-status-pull/infrastructure/nfse-fiscal-status.gateway.js'
import {
  CREDENTIAL,
  GATEWAY_CONFIG,
  PROVIDER_REQUEST_KEY,
  SECRET_SERVICE,
  V3_PAYLOAD,
  createFakeV2Client,
  createFakeV3Client,
  rejectingFetch,
  type Calls,
} from './fixture.js'

const CHAVE = '35434022261156864000191000000000000126118345436859'
const CERTIFICATE_SECRET = { certificateBase64: 'cGZ4', password: 'segredo' }

const NATIONAL_CREDENTIAL = {
  ...CREDENTIAL,
  municipalRegistration: '',
  simplesOption: '3',
} as const

function createFakeNacionalClient(calls: Calls) {
  return {
    cancel: async () => {
      calls.push('nacional.cancel')
      return { status: 'accepted' as const }
    },
    fetchDocument: async () => {
      calls.push('nacional.fetchDocument')
      return { bytes: new Uint8Array([1]), contentType: 'application/xml', status: 'ok' as const }
    },
    fetchStatus: async () => {
      calls.push('nacional.fetchStatus')
      return { status: 'pending' as const }
    },
    issue: async () => {
      calls.push('nacional.issue')
      return { providerDocumentId: CHAVE, status: 'accepted' as const }
    },
  }
}

function nacionalDependencies(input: {
  readonly calls: Calls
  readonly configs?: NfseNacionalClientConfig[]
  readonly environment?: 'homologation' | 'production'
}) {
  return {
    certificateSecretService: { decrypt: async () => CERTIFICATE_SECRET },
    createClient: (config: NfseNacionalClientConfig) => {
      input.configs?.push(config)
      return createFakeNacionalClient(input.calls)
    },
    environment: input.environment ?? 'homologation',
  } as const
}

function buildGateway(input: {
  readonly calls: Calls
  readonly configs?: NfseNacionalClientConfig[]
  readonly environment?: 'homologation' | 'production'
  readonly withNacional?: boolean
}) {
  return createNfseFiscalGateway({
    config: GATEWAY_CONFIG,
    createClient: () => createFakeV2Client(input.calls),
    createV3Client: () => createFakeV3Client(input.calls),
    fetch: rejectingFetch,
    ...(input.withNacional === false ? {} : { nacional: nacionalDependencies(input) }),
    secretService: SECRET_SERVICE,
  })
}

describe('NFS-e gateway de emissão — provedor nacional', () => {
  test('a tentativa nacional emite pelo cliente nacional e nunca pelos da Nota RP', async () => {
    const calls: Calls = []

    const outcome = await buildGateway({ calls }).issue({
      credential: NATIONAL_CREDENTIAL,
      payload: V3_PAYLOAD,
      providerApiVersion: 'nacional',
      providerRequestKey: PROVIDER_REQUEST_KEY,
    })

    expect(outcome).toEqual({ providerDocumentId: CHAVE, status: 'accepted' })
    expect(calls).toEqual(['nacional.issue'])
  })

  test('o cliente nasce com o certificado aberto, o CNPJ e o regime da credencial', async () => {
    const configs: NfseNacionalClientConfig[] = []

    await buildGateway({ calls: [], configs }).issue({
      credential: NATIONAL_CREDENTIAL,
      payload: V3_PAYLOAD,
      providerApiVersion: 'nacional',
      providerRequestKey: PROVIDER_REQUEST_KEY,
    })

    expect(configs[0]).toMatchObject({
      certificateBase64: CERTIFICATE_SECRET.certificateBase64,
      certificatePassword: CERTIFICATE_SECRET.password,
      environment: 'homologation',
      opcaoSimplesNacional: '3',
      taxId: CREDENTIAL.taxId,
    })
  })

  test('produção só com a instalação E a credencial em produção (trava dupla)', async () => {
    const both: NfseNacionalClientConfig[] = []
    const installationOnly: NfseNacionalClientConfig[] = []
    const credentialOnly: NfseNacionalClientConfig[] = []
    const input = {
      payload: V3_PAYLOAD,
      providerApiVersion: 'nacional',
      providerRequestKey: 'k',
    } as const

    await buildGateway({ calls: [], configs: both, environment: 'production' }).issue({
      ...input,
      credential: { ...NATIONAL_CREDENTIAL, fiscalEnvironment: 'production' },
    })
    await buildGateway({ calls: [], configs: installationOnly, environment: 'production' }).issue({
      ...input,
      credential: { ...NATIONAL_CREDENTIAL, fiscalEnvironment: 'homologation' },
    })
    await buildGateway({ calls: [], configs: credentialOnly, environment: 'homologation' }).issue({
      ...input,
      credential: { ...NATIONAL_CREDENTIAL, fiscalEnvironment: 'production' },
    })

    expect(both[0]?.environment).toBe('production')
    expect(installationOnly[0]?.environment).toBe('homologation')
    expect(credentialOnly[0]?.environment).toBe('homologation')
  })

  test('sem a configuração nacional a tentativa nacional não é transmitida', async () => {
    const calls: Calls = []

    const outcome = await buildGateway({ calls, withNacional: false }).issue({
      credential: NATIONAL_CREDENTIAL,
      payload: V3_PAYLOAD,
      providerApiVersion: 'nacional',
      providerRequestKey: PROVIDER_REQUEST_KEY,
    })

    expect(outcome).toEqual({ cause: 'provider_not_configured', status: 'error' })
    expect(calls).toEqual([])
  })

  test('certificado que não abre é credential_unreadable e nada é transmitido', async () => {
    const calls: Calls = []
    const gateway = createNfseFiscalGateway({
      config: GATEWAY_CONFIG,
      fetch: rejectingFetch,
      nacional: {
        certificateSecretService: {
          decrypt: async () => {
            throw new Error('envelope inválido')
          },
        },
        createClient: () => createFakeNacionalClient(calls),
        environment: 'homologation',
      },
      secretService: SECRET_SERVICE,
    })

    const outcome = await gateway.issue({
      credential: NATIONAL_CREDENTIAL,
      payload: V3_PAYLOAD,
      providerApiVersion: 'nacional',
      providerRequestKey: PROVIDER_REQUEST_KEY,
    })

    expect(outcome).toEqual({ cause: 'credential_unreadable', status: 'error' })
    expect(calls).toEqual([])
  })

  test('cancelamento, consulta e documento seguem a tentativa nacional', async () => {
    const calls: Calls = []
    const gateway = buildGateway({ calls })
    const base = {
      credential: NATIONAL_CREDENTIAL,
      providerApiVersion: 'nacional',
      providerDocumentId: CHAVE,
    } as const

    await gateway.cancel({ ...base, cancellationMotive: '2' })
    await gateway.fetchStatus(base)
    await gateway.fetchDocument({ ...base, kind: 'xml' })

    expect(calls).toEqual(['nacional.cancel', 'nacional.fetchStatus', 'nacional.fetchDocument'])
  })
})

describe('NFS-e consulta de status — provedor nacional', () => {
  test('a consulta nacional usa o cliente nacional e a trava dupla de ambiente', async () => {
    const calls: Calls = []
    const configs: NfseNacionalClientConfig[] = []
    const gateway = createNfseFiscalStatusGateway({
      config: GATEWAY_CONFIG,
      fetch: rejectingFetch,
      nacional: nacionalDependencies({ calls, configs, environment: 'production' }),
      secretService: SECRET_SERVICE,
    })

    const facts = await gateway.fetchStatus({
      credential: { ...NATIONAL_CREDENTIAL, fiscalEnvironment: 'production' },
      providerApiVersion: 'nacional',
      providerDocumentId: CHAVE,
    })

    expect(facts).toEqual({ status: 'pending' })
    expect(calls).toEqual(['nacional.fetchStatus'])
    expect(configs[0]?.environment).toBe('production')
  })

  test('sem a configuração nacional a consulta fica provider_not_configured', async () => {
    const gateway = createNfseFiscalStatusGateway({
      config: GATEWAY_CONFIG,
      fetch: rejectingFetch,
      secretService: SECRET_SERVICE,
    })

    expect(
      await gateway.fetchStatus({
        credential: NATIONAL_CREDENTIAL,
        providerApiVersion: 'nacional',
        providerDocumentId: CHAVE,
      }),
    ).toEqual({ cause: 'provider_not_configured', status: 'error' })
  })
})

describe('opção do Simples Nacional pela DPS (spec 345)', () => {
  test('CRT 1 e 2 são optante ME/EPP, 3 é não optante e o resto não chuta', async () => {
    const { resolveSimplesOption } = await import(
      '../../src/nfse-issuance/infrastructure/drizzle-nfse-nacional-credential.reader.js'
    )
    expect(resolveSimplesOption('1')).toBe('3')
    expect(resolveSimplesOption('2')).toBe('3')
    expect(resolveSimplesOption('3')).toBe('1')
    expect(resolveSimplesOption('')).toBeUndefined()
  })
})
