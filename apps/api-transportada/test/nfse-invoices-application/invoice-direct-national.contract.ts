/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import { createNfseInvoiceReissueUseCase } from '../../src/nfse-invoices/application/nfse-invoice-reissue.use-case'
import { createNfseInvoiceUseCase } from '../../src/nfse-invoices/application/nfse-invoice.use-case'
import { NfseCertificateMissingError } from '../../src/nfse-invoices/domain/nfse-issuance.error'
import type { NfseProviderApiVersion } from '../../src/shared/nfse-provider-api-version.constant'
import {
  CONTEXT,
  CORRELATION_ID,
  CREDENTIAL,
  DOCUMENT_ID,
  FROZEN_PAYLOAD,
  IDEMPOTENCY_KEY,
  INVOICE_ID,
  NATIONAL_PROFILE,
  NOW,
  PROFILE_ID,
  createNfseRepositoryFixture,
} from '../fixtures/nfse-invoices-application.fixture'

const CREATE_INPUT = {
  context: CONTEXT,
  correlationId: CORRELATION_ID,
  documentIds: [DOCUMENT_ID],
  idempotencyKey: IDEMPOTENCY_KEY,
  profileId: PROFILE_ID,
} as const

const NATIONAL_CREDENTIAL = {
  ...CREDENTIAL,
  credentialId: '00000000-0000-4000-8000-0000000000c1',
  municipalRegistration: '',
  provider: 'nacional',
} as const

function createUseCase(
  overrides: Parameters<typeof createNfseRepositoryFixture>[0],
  configured: NfseProviderApiVersion = 'v2',
) {
  const fixture = createNfseRepositoryFixture(overrides)
  return {
    ...fixture,
    useCase: createNfseInvoiceUseCase({
      now: () => new Date(NOW),
      providerApiVersion: configured,
      repository: fixture.repository,
    }),
  }
}

describe('nfse invoice creation for a company on the direct national provider', () => {
  test('a tentativa nasce nacional mesmo com a variável de ambiente em v2', async () => {
    const { recording, useCase } = createUseCase({
      credential: NATIONAL_CREDENTIAL,
      issuanceProvider: 'nacional',
      profile: NATIONAL_PROFILE,
    })

    await useCase.create(CREATE_INPUT)

    expect(recording.payloads[0]?.providerConfig).toMatchObject({
      credentialId: NATIONAL_CREDENTIAL.credentialId,
      provider: 'nacional',
      providerApiVersion: 'nacional',
    })
  })

  test('o payload congelado leva o código nacional e a alíquota do Simples', async () => {
    const { recording, useCase } = createUseCase({
      credential: NATIONAL_CREDENTIAL,
      issuanceProvider: 'nacional',
      profile: NATIONAL_PROFILE,
    })

    await useCase.create(CREATE_INPUT)

    expect(recording.payloads[0]?.payload).toMatchObject({
      nationalTaxationCode: '160201',
      simplesNationalRate: '2.000000',
    })
  })

  test('perfil sem código nacional recusa com 409 e nada é gravado', async () => {
    const { recording, useCase } = createUseCase({
      credential: NATIONAL_CREDENTIAL,
      issuanceProvider: 'nacional',
      profile: { ...NATIONAL_PROFILE, nationalTaxationCode: null },
    })

    await expect(useCase.create(CREATE_INPUT)).rejects.toMatchObject({
      code: 'NFSE_NATIONAL_TAXATION_CODE_MISSING',
      status: 409,
    })
    expect(recording.invoices).toHaveLength(0)
  })

  test('sem certificado ativo recusa com NFSE_CERTIFICATE_MISSING e nada é gravado', async () => {
    const { recording, useCase } = createUseCase({
      credential: null,
      issuanceProvider: 'nacional',
      profile: NATIONAL_PROFILE,
    })

    const error = await useCase.create(CREATE_INPUT).catch((thrown: unknown) => thrown)

    expect(error).toBeInstanceOf(NfseCertificateMissingError)
    expect(error).toMatchObject({ code: 'NFSE_CERTIFICATE_MISSING' })
    expect(recording.invoices).toHaveLength(0)
    expect(recording.outbox).toHaveLength(0)
  })

  test('empresa na Nota RP sem credencial segue com o erro de antes', async () => {
    const { useCase } = createUseCase({ credential: null, issuanceProvider: 'nota_rp' })

    await expect(useCase.create(CREATE_INPUT)).rejects.toMatchObject({
      code: 'NFSE_CREDENTIAL_MISSING',
    })
  })

  test('empresa na Nota RP continua com a versão configurada', async () => {
    const v2 = createUseCase({ issuanceProvider: 'nota_rp' }, 'v2')
    const v3 = createUseCase({ issuanceProvider: 'nota_rp', profile: NATIONAL_PROFILE }, 'v3')

    await v2.useCase.create(CREATE_INPUT)
    await v3.useCase.create(CREATE_INPUT)

    expect(v2.recording.payloads[0]?.providerConfig).toMatchObject({ providerApiVersion: 'v2' })
    expect(v3.recording.payloads[0]?.providerConfig).toMatchObject({ providerApiVersion: 'v3' })
  })
})

describe('nfse invoice reissue for a company on the direct national provider', () => {
  test('a reemissão grava a tentativa como nacional', async () => {
    const fixture = createNfseRepositoryFixture({
      credential: NATIONAL_CREDENTIAL,
      frozenPayload: FROZEN_PAYLOAD,
      invoiceStatus: 'rejected',
      issuanceProvider: 'nacional',
    })
    const useCase = createNfseInvoiceReissueUseCase({
      now: () => new Date(NOW),
      providerApiVersion: 'v2',
      repository: fixture.repository,
    })

    await useCase.execute({
      context: CONTEXT,
      correction: { nationalTaxationCode: '160201', simplesNationalRate: '2.000000' },
      correlationId: CORRELATION_ID,
      idempotencyKey: IDEMPOTENCY_KEY,
      invoiceId: INVOICE_ID,
    })

    expect(fixture.recording.payloads[0]?.providerConfig).toMatchObject({
      provider: 'nacional',
      providerApiVersion: 'nacional',
    })
  })
})
