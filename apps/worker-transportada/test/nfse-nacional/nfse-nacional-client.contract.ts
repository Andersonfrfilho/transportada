/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'
import { gzipSync } from 'node:zlib'

import {
  createNfseNacionalClient,
  type NfseNacionalClientProvider,
} from '../../src/nfse-issuance/infrastructure/nfse-nacional.client.js'

const CHAVE = '35434022261156864000191000000000000126118345436859'
const KEY = '00000000-0000-4000-8000-000000000001'

const PAYLOAD = {
  cnaeCode: '4930201',
  description: 'Prestação de serviço de transporte rodoviário de cargas',
  municipalityIbgeCode: '3543402',
  nationalTaxationCode: '160201',
  nbsCode: '105011900',
  serviceAmount: '1234.50',
  simplesNationalRate: '4.500000',
  taker: { legalName: 'Tomadora LTDA', taxId: '12345678000199' },
} as const

const NFSE_XML =
  '<NFSe versao="1.01"><infNFSe><nNFSe>7</nNFSe><dhProc>2026-11-28T13:58:42-03:00</dhProc>' +
  '<valores><vLiq>1234.50</vLiq></valores><cStat>100</cStat></infNFSe></NFSe>'

function gz(text: string): string {
  return gzipSync(Buffer.from(text, 'utf8')).toString('base64')
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
    status,
  })
}

type Recorded = { readonly method: string; readonly url: string }

function setup(
  options: {
    readonly provider?: Partial<NfseNacionalClientProvider>
    readonly responses?: Record<string, Response | (() => Response)>
  } = {},
) {
  const calls: Recorded[] = []
  const emitted: unknown[] = []
  const cancelled: unknown[] = []
  const provider: NfseNacionalClientProvider = {
    cancel: async (params) => {
      cancelled.push(params)
      return { rawResponse: null, success: true }
    },
    emit: async (params) => {
      emitted.push(params)
      return { chaveAcesso: CHAVE, rawResponse: null, success: true }
    },
    ...options.provider,
  }
  const client = createNfseNacionalClient({
    config: {
      baseUrl: 'https://sefin.example/SefinNacional',
      certificateBase64: 'cGZ4',
      certificatePassword: 'segredo',
      environment: 'homologation',
      opcaoSimplesNacional: '3',
      taxId: '61156864000191',
      timeoutMilliseconds: 1000,
    },
    loadCertificate: () => ({
      certificatePem: 'CERT',
      commonName: 'AFR 61156864000191',
      privateKeyPem: 'KEY',
      validFrom: new Date('2020-01-01'),
      validTo: new Date('2030-01-01'),
    }),
    provider,
    transport: async (url, init) => {
      calls.push({ method: init.method, url })
      const response = options.responses?.[url]
      if (response === undefined) return json(404, {})
      return typeof response === 'function' ? response() : response
    },
  })
  return { calls, cancelled, client, emitted }
}

const NFSE_URL = `https://sefin.example/SefinNacional/nfse/${CHAVE}`
const EVENT_URL = `${NFSE_URL}/eventos/101101/1`

describe('cliente da NFS-e nacional — emissão', () => {
  test('emite e devolve aceita com a chave de acesso como id do provedor', async () => {
    const { client, emitted } = setup()

    const outcome = await client.issue({ payload: PAYLOAD, providerRequestKey: KEY })

    expect(outcome).toEqual({ providerDocumentId: CHAVE, status: 'accepted' })
    expect(emitted).toHaveLength(1)
  })

  test('traduz o payload congelado para os dados da DPS', async () => {
    const { client, emitted } = setup()

    await client.issue({ payload: PAYLOAD, providerRequestKey: KEY })

    expect(emitted[0]).toMatchObject({
      config: {
        certificadoBase64: 'cGZ4',
        certificadoSenha: 'segredo',
        cnpj: '61156864000191',
        codigoMunicipioEmissor: '3543402',
        environment: 'homologacao',
        model: 'nfse-nacional',
        opcaoSimplesNacional: '3',
      },
      nfseNacionalData: {
        percentualTributosSimples: '4.500000',
        servico: {
          codigoMunicipioPrestacao: '3543402',
          codigoNbs: '105011900',
          codigoTributacaoNacional: '160201',
          descricao: PAYLOAD.description,
          valor: '1234.50',
        },
        tomador: { documento: '12345678000199', nome: 'Tomadora LTDA' },
      },
    })
  })

  test('o número da DPS é determinístico pela chave do provedor (idempotência)', async () => {
    const first = setup()
    const second = setup()
    const other = setup()

    await first.client.issue({ payload: PAYLOAD, providerRequestKey: KEY })
    await second.client.issue({ payload: PAYLOAD, providerRequestKey: KEY })
    await other.client.issue({ payload: PAYLOAD, providerRequestKey: `${KEY}-outra` })

    const number = (value: unknown): string =>
      String((value as { nfseNacionalData: { numeroDps: unknown } }).nfseNacionalData.numeroDps)
    expect(number(first.emitted[0])).toBe(number(second.emitted[0]))
    expect(number(first.emitted[0])).not.toBe(number(other.emitted[0]))
    expect(number(first.emitted[0])).toMatch(/^[1-9]\d{0,14}$/u)
  })

  test('payload sem código nacional vira recusa nomeada e nada é transmitido', async () => {
    const { client, emitted } = setup()

    const outcome = await client.issue({
      payload: { ...PAYLOAD, nationalTaxationCode: undefined },
      providerRequestKey: KEY,
    })

    expect(outcome).toMatchObject({
      rejection: { code: 'NFSE_NACIONAL_INVALID_PAYLOAD' },
      status: 'rejected',
    })
    expect(emitted).toHaveLength(0)
  })

  test('recusa do Sistema Nacional vira rejeição com código e mensagem', async () => {
    const { client } = setup({
      provider: {
        emit: async () => ({
          errorCode: 'E0312',
          errorMessage: '[E0312] CNPJ inválido',
          rawResponse: null,
          success: false,
        }),
      },
    })

    const outcome = await client.issue({ payload: PAYLOAD, providerRequestKey: KEY })

    expect(outcome).toEqual({
      rejection: { code: 'E0312', message: '[E0312] CNPJ inválido' },
      status: 'rejected',
    })
  })

  test('HTTP 5xx é erro de transporte, nunca recusa (a nota pode ter nascido)', async () => {
    const { client } = setup({
      provider: {
        emit: async () => ({
          errorCode: 'HTTP_503',
          errorMessage: 'indisponível',
          rawResponse: null,
          success: false,
        }),
      },
    })

    expect(await client.issue({ payload: PAYLOAD, providerRequestKey: KEY })).toEqual({
      cause: 'unexpected_status',
      status: 'error',
    })
  })

  test('duplicidade da DPS é ambígua: erro, não recusa', async () => {
    const { client } = setup({
      provider: {
        emit: async () => ({
          errorCode: 'E0014',
          errorMessage: '[E0014] DPS duplicada',
          rawResponse: null,
          success: false,
        }),
      },
    })

    expect(await client.issue({ payload: PAYLOAD, providerRequestKey: KEY })).toEqual({
      cause: 'unexpected_status',
      status: 'error',
    })
  })

  test('exceção do provedor vira erro de transporte e o segredo não vaza', async () => {
    const { client } = setup({
      provider: {
        emit: async () => {
          throw new Error('falha com segredo e KEY')
        },
      },
    })

    const outcome = await client.issue({ payload: PAYLOAD, providerRequestKey: KEY })

    expect(outcome).toEqual({ cause: 'transport_failure', status: 'error' })
  })

  test('timeout do provedor vira timeout', async () => {
    const { client } = setup({
      provider: {
        emit: async () => {
          throw Object.assign(new Error('x'), { name: 'FiscalTimeoutError' })
        },
      },
    })

    expect(await client.issue({ payload: PAYLOAD, providerRequestKey: KEY })).toEqual({
      cause: 'timeout',
      status: 'error',
    })
  })
})

describe('cliente da NFS-e nacional — consulta', () => {
  test('nota autorizada traz número, data, valor e a chave como código de verificação', async () => {
    const { client } = setup({
      responses: {
        [EVENT_URL]: json(404, {}),
        [NFSE_URL]: json(200, { chaveAcesso: CHAVE, nfseXmlGZipB64: gz(NFSE_XML) }),
      },
    })

    const outcome = await client.fetchStatus({ providerDocumentId: CHAVE })

    expect(outcome).toEqual({
      document: {
        authorizedAt: '2026-11-28T16:58:42.000Z',
        fiscalNumber: '7',
        providerDocumentId: CHAVE,
        serviceAmount: '1234.50',
        verificationCode: CHAVE,
      },
      status: 'authorized',
    })
  })

  test('nota com evento de cancelamento registrado está cancelada', async () => {
    const { client } = setup({
      responses: {
        [EVENT_URL]: json(200, { eventos: [{ tipoEvento: '101101' }] }),
        [NFSE_URL]: json(200, { chaveAcesso: CHAVE, nfseXmlGZipB64: gz(NFSE_XML) }),
      },
    })

    expect(await client.fetchStatus({ providerDocumentId: CHAVE })).toEqual({
      status: 'cancelled',
    })
  })

  test('nota inexistente é not_found (adia, nunca recusa)', async () => {
    const { client } = setup({ responses: { [NFSE_URL]: json(404, {}) } })

    expect(await client.fetchStatus({ providerDocumentId: CHAVE })).toEqual({
      cause: 'not_found',
      status: 'error',
    })
  })

  test('falha ao consultar o evento não afirma autorizada', async () => {
    const { client } = setup({
      responses: {
        [EVENT_URL]: json(503, {}),
        [NFSE_URL]: json(200, { chaveAcesso: CHAVE, nfseXmlGZipB64: gz(NFSE_XML) }),
      },
    })

    expect(await client.fetchStatus({ providerDocumentId: CHAVE })).toEqual({
      cause: 'unexpected_status',
      status: 'error',
    })
  })

  test('resposta sem XML legível é malformed_response', async () => {
    const { client } = setup({ responses: { [NFSE_URL]: json(200, { chaveAcesso: CHAVE }) } })

    expect(await client.fetchStatus({ providerDocumentId: CHAVE })).toEqual({
      cause: 'malformed_response',
      status: 'error',
    })
  })

  test('o XML da nota sai como documento; o PDF ainda não existe no nacional', async () => {
    const { client } = setup({
      responses: { [NFSE_URL]: json(200, { chaveAcesso: CHAVE, nfseXmlGZipB64: gz(NFSE_XML) }) },
    })

    const xml = await client.fetchDocument({ kind: 'xml', providerDocumentId: CHAVE })
    const pdf = await client.fetchDocument({ kind: 'pdf', providerDocumentId: CHAVE })

    expect(xml.status).toBe('ok')
    expect(Buffer.from(xml.bytes ?? new Uint8Array()).toString('utf8')).toBe(NFSE_XML)
    expect(xml.contentType).toBe('application/xml')
    expect(pdf).toEqual({ cause: 'unexpected_status', status: 'error' })
  })
})

describe('cliente da NFS-e nacional — cancelamento', () => {
  test('cancela pelo evento com o motivo traduzido e o município da chave', async () => {
    const { cancelled, client } = setup()

    const outcome = await client.cancel({ cancellationMotive: '2', providerDocumentId: CHAVE })

    expect(outcome).toEqual({ status: 'accepted' })
    expect(cancelled[0]).toMatchObject({
      chaveAcesso: CHAVE,
      codigoCancelamento: '2',
      config: { codigoMunicipioEmissor: '3543402' },
    })
    expect(
      String((cancelled[0] as { justificativa: string }).justificativa).length,
    ).toBeGreaterThanOrEqual(15)
  })

  test('recusa do evento vira rejeição', async () => {
    const { client } = setup({
      provider: {
        cancel: async () => ({
          errorCode: 'E0900',
          errorMessage: '[E0900] fora do prazo',
          rawResponse: null,
          success: false,
        }),
      },
    })

    expect(await client.cancel({ cancellationMotive: '4', providerDocumentId: CHAVE })).toEqual({
      rejection: { code: 'E0900', message: '[E0900] fora do prazo' },
      status: 'rejected',
    })
  })

  test('chave que não tem 50 dígitos não chega ao provedor', async () => {
    const { cancelled, client } = setup()

    expect(
      await client.cancel({ cancellationMotive: '2', providerDocumentId: '123' }),
    ).toMatchObject({
      rejection: { code: 'NFSE_NACIONAL_INVALID_KEY' },
      status: 'rejected',
    })
    expect(cancelled).toHaveLength(0)
  })
})
