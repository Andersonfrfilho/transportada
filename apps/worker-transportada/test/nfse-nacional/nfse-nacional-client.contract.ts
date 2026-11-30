/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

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

type Consult = Awaited<ReturnType<NfseNacionalClientProvider['consult']>>

const AUTHORIZED: Consult = {
  autorizadaEm: '2026-11-28T16:58:42.000Z',
  chaveAcesso: CHAVE,
  numeroDocumento: '7',
  status: 'authorized',
  valorServico: '1234.50',
  xmlAutorizado: NFSE_XML,
}

function setup(
  options: {
    readonly consult?: Consult | (() => Promise<Consult>)
    readonly provider?: Partial<NfseNacionalClientProvider>
  } = {},
) {
  const emitted: unknown[] = []
  const cancelled: unknown[] = []
  const consulted: unknown[] = []
  const provider: NfseNacionalClientProvider = {
    cancel: async (params) => {
      cancelled.push(params)
      return { rawResponse: null, success: true }
    },
    consult: async (params) => {
      consulted.push(params)
      const consult = options.consult ?? AUTHORIZED
      return typeof consult === 'function' ? consult() : consult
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
    provider,
  })
  return { cancelled, client, consulted, emitted }
}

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
        percentualTributosSimples: '4.50',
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

  test('a alíquota do Simples vai ao Sistema Nacional com no máximo duas casas (produção, 30/11/2026)', async () => {
    const cases: readonly (readonly [string, string])[] = [
      ['4.500000', '4.50'],
      ['4.000000', '4.00'],
      ['4', '4.00'],
      ['4.5', '4.50'],
      ['4.125000', '4.13'],
      ['4.124999', '4.12'],
      ['0.005000', '0.01'],
      ['0.004999', '0.00'],
      ['9.999500', '10.00'],
    ]
    for (const [stored, expected] of cases) {
      const { client, emitted } = setup()

      await client.issue({
        payload: { ...PAYLOAD, simplesNationalRate: stored },
        providerRequestKey: KEY,
      })

      expect(emitted[0]).toMatchObject({
        nfseNacionalData: { percentualTributosSimples: expected },
      })
    }
  })

  test('alíquota que não é número vira recusa nomeada e nada é transmitido', async () => {
    const { client, emitted } = setup()

    const outcome = await client.issue({
      payload: { ...PAYLOAD, simplesNationalRate: 'abc' },
      providerRequestKey: KEY,
    })

    expect(outcome).toMatchObject({
      rejection: { code: 'NFSE_NACIONAL_INVALID_PAYLOAD' },
      status: 'rejected',
    })
    expect(emitted).toHaveLength(0)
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
    const { client, consulted } = setup()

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
    expect(consulted[0]).toMatchObject({
      chaveAcesso: CHAVE,
      config: { codigoMunicipioEmissor: '3543402', model: 'nfse-nacional' },
    })
  })

  test('nota cancelada pelo SDK está cancelada', async () => {
    const { client } = setup({ consult: { ...AUTHORIZED, status: 'cancelled' } })

    expect(await client.fetchStatus({ providerDocumentId: CHAVE })).toEqual({
      status: 'cancelled',
    })
  })

  test.each([
    [{ status: 'not_found' }, 'not_found'],
    [{ httpStatus: 503, status: 'error' }, 'unexpected_status'],
    [{ status: 'malformed' }, 'malformed_response'],
    [{ status: 'invalid_key' }, 'malformed_response'],
  ] as const)('consulta %j vira erro %s, nunca autorizada', async (consult, cause) => {
    const { client } = setup({ consult })

    expect(await client.fetchStatus({ providerDocumentId: CHAVE })).toEqual({
      cause,
      status: 'error',
    })
  })

  test('falha de rede e timeout na consulta viram erro tipado', async () => {
    const network = setup({
      consult: async () => {
        throw new Error('ECONNRESET')
      },
    })
    const timeout = setup({
      consult: async () => {
        throw Object.assign(new Error('t'), { name: 'FiscalTimeoutError' })
      },
    })

    expect(await network.client.fetchStatus({ providerDocumentId: CHAVE })).toEqual({
      cause: 'transport_failure',
      status: 'error',
    })
    expect(await timeout.client.fetchStatus({ providerDocumentId: CHAVE })).toEqual({
      cause: 'timeout',
      status: 'error',
    })
  })

  test('o XML da nota sai como documento; o PDF ainda não existe no nacional', async () => {
    const { client } = setup()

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
