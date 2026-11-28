/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Adaptador da NFS-e direto no Sistema Nacional (spec 345, ADR 0117), com os mesmos outcomes da Nota RP.
 * Três regras:
 *
 * 1. **A emissão é síncrona e o desenho segue assíncrono.** O `201` já traz a nota autorizada; o
 *    cliente devolve `accepted` com a **chave de acesso** como `providerDocumentId`, e a autorização,
 *    o XML e o cancelamento saem pelo status pull que já existe.
 * 2. **O número da DPS sai da chave do provedor.** Reenviar a mesma tentativa reenvia a mesma DPS, e a
 *    API recusa a duplicata — nunca nasce segunda nota por timeout.
 * 3. **Nenhuma exceção escapa e nenhum segredo vaza**: certificado e senha só entram em memória, e a
 *    mensagem de erro nunca os carrega.
 */
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'

import type {
  CancelFiscalParams,
  EmitFiscalParams,
  FiscalResult,
  NfseNacionalConfig,
  NfseNacionalTransport,
} from '@adatechnology/fiscal-provider'
import { z } from 'zod'

import type { NfseCancellationMotive } from '../../database/nfse-issuance-execution.schema.js'
import type {
  NotaRpCancelOutcome,
  NotaRpDocumentOutcome,
  NotaRpIssueOutcome,
  NotaRpStatusOutcome,
} from './nota-rp-v2.client.js'
import type {
  NotaRpV3CancelParams,
  NotaRpV3Client,
  NotaRpV3DocumentParams,
  NotaRpV3IssueParams,
  NotaRpV3StatusParams,
} from './nota-rp-v3.types.js'

const ACCESS_KEY_PATTERN = /^\d{50}$/u
const CANCEL_EVENT_CODE = '101101'
const DPS_NUMBER_MODULUS = 1_000_000_000_000_000n
const INVALID_PAYLOAD_CODE = 'NFSE_NACIONAL_INVALID_PAYLOAD'
const INVALID_KEY_CODE = 'NFSE_NACIONAL_INVALID_KEY'
const NFSE_CANCEL_JUSTIFICATIONS: Readonly<Record<NfseCancellationMotive, string>> = {
  '2': 'Servico nao prestado conforme solicitacao do prestador',
  '4': 'Nota emitida em duplicidade cancelada pelo prestador',
}
const SUCCESS_STATUS_CODE = '100'
const TIMEOUT_ERROR_NAME = 'FiscalTimeoutError'

/** O recorte do provedor do SDK que o cliente usa — o teste injeta um dublê sem certificado real. */
export type NfseNacionalClientProvider = {
  cancel(params: CancelFiscalParams): Promise<FiscalResult>
  emit(params: EmitFiscalParams): Promise<FiscalResult>
}

/** O que o transporte do SDK exige do certificado (PEM da chave e do certificado folha). */
export type NfseNacionalCertificate = {
  readonly certificatePem: string
  readonly commonName: string
  readonly privateKeyPem: string
  readonly validFrom: Date
  readonly validTo: Date
}

export type NfseNacionalClientConfig = {
  /** Sobrescreve a origem da API (testes e proxy). Sem barra no fim. */
  readonly baseUrl?: string
  readonly certificateBase64: string
  readonly certificatePassword: string
  /** `homologation` fala com a produção restrita do Sistema Nacional, sem valor fiscal. */
  readonly environment: 'homologation' | 'production'
  /** `opSimpNac` da DPS: 1 não optante · 2 MEI · 3 optante ME/EPP. */
  readonly opcaoSimplesNacional: '1' | '2' | '3'
  /** CNPJ do prestador, igual ao do certificado. */
  readonly taxId: string
  readonly timeoutMilliseconds: number
}

export type NfseNacionalClientDependencies = {
  readonly config: NfseNacionalClientConfig
  readonly loadCertificate: (pfxBase64: string, password: string) => NfseNacionalCertificate
  readonly provider: NfseNacionalClientProvider
  readonly transport: NfseNacionalTransport
}

const payloadSchema = z.object({
  description: z.string().min(1),
  municipalityIbgeCode: z.string().regex(/^\d{7}$/u),
  nationalTaxationCode: z.string().regex(/^\d{6}$/u),
  nbsCode: z.string().optional(),
  serviceAmount: z.string().min(1),
  simplesNationalRate: z.string().min(1),
  taker: z.object({
    address: z
      .object({
        cityIbgeCode: z
          .string()
          .regex(/^\d{7}$/u)
          .optional(),
      })
      .optional(),
    legalName: z.string().min(1),
    taxId: z.string().min(1),
  }),
})

const BASE_URL = {
  homologation: 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional',
  production: 'https://sefin.nfse.gov.br/SefinNacional',
} as const

const FISCAL_ENVIRONMENT = { homologation: 'homologacao', production: 'producao' } as const

export function createNfseNacionalClient(
  dependencies: NfseNacionalClientDependencies,
): NotaRpV3Client {
  const { config, provider } = dependencies
  const baseUrl = (config.baseUrl ?? BASE_URL[config.environment]).replace(/\/+$/u, '')

  function sdkConfig(municipalityIbgeCode: string): NfseNacionalConfig {
    return {
      certificadoBase64: config.certificateBase64,
      certificadoSenha: config.certificatePassword,
      cnpj: config.taxId,
      codigoMunicipioEmissor: municipalityIbgeCode,
      environment: FISCAL_ENVIRONMENT[config.environment],
      model: 'nfse-nacional',
      opcaoSimplesNacional: config.opcaoSimplesNacional,
      regimeApuracaoSimples: '1',
      timeoutMs: config.timeoutMilliseconds,
      ...(config.baseUrl === undefined ? {} : { baseUrl: config.baseUrl }),
    }
  }

  async function get(path: string): Promise<{ readonly body: unknown; readonly status: number }> {
    const certificate = dependencies.loadCertificate(
      config.certificateBase64,
      config.certificatePassword,
    )
    const response = await dependencies.transport(
      `${baseUrl}${path}`,
      { headers: { Accept: 'application/json' }, method: 'GET' },
      { certificatePem: certificate.certificatePem, privateKeyPem: certificate.privateKeyPem },
      config.timeoutMilliseconds,
    )
    const text = await response.text()
    return { body: parseJson(text), status: response.status }
  }

  return {
    cancel: async (params: NotaRpV3CancelParams): Promise<NotaRpCancelOutcome> => {
      if (!ACCESS_KEY_PATTERN.test(params.providerDocumentId)) {
        return rejected(INVALID_KEY_CODE, 'A chave de acesso da NFS-e não tem 50 dígitos.')
      }
      try {
        const result = await provider.cancel({
          chaveAcesso: params.providerDocumentId,
          codigoCancelamento: params.cancellationMotive,
          config: sdkConfig(params.providerDocumentId.slice(0, 7)),
          justificativa: NFSE_CANCEL_JUSTIFICATIONS[params.cancellationMotive],
        })
        if (result.success) return { status: 'accepted' }
        return classifyFailure(result)
      } catch (error) {
        return { cause: causeOf(error), status: 'error' }
      }
    },

    fetchDocument: async (params: NotaRpV3DocumentParams): Promise<NotaRpDocumentOutcome> => {
      /** O DANFSe do Sistema Nacional ainda não tem endereço provado (spec 345, T3.4). */
      if (params.kind === 'pdf') return { cause: 'unexpected_status', status: 'error' }
      const nfse = await readNfse(get, params.providerDocumentId)
      if (nfse.kind === 'error') return { cause: nfse.cause, status: 'error' }
      return {
        bytes: new TextEncoder().encode(nfse.xml),
        contentType: 'application/xml',
        status: 'ok',
      }
    },

    fetchStatus: async (params: NotaRpV3StatusParams): Promise<NotaRpStatusOutcome> => {
      const key = params.providerDocumentId
      const nfse = await readNfse(get, key)
      if (nfse.kind === 'error') return { cause: nfse.cause, status: 'error' }

      /** Só depois de ler a nota se pergunta pelo evento: cancelada tem de vencer autorizada. */
      let cancellation: { readonly body: unknown; readonly status: number }
      try {
        cancellation = await get(`/nfse/${key}/eventos/${CANCEL_EVENT_CODE}/1`)
      } catch (error) {
        return { cause: causeOf(error), status: 'error' }
      }
      if (cancellation.status === 200 && hasEvents(cancellation.body)) {
        return { status: 'cancelled' }
      }
      if (cancellation.status !== 404 && cancellation.status !== 200) {
        return { cause: 'unexpected_status', status: 'error' }
      }

      return authorizedOutcome(nfse.xml, key)
    },

    issue: async (params: NotaRpV3IssueParams): Promise<NotaRpIssueOutcome> => {
      const parsed = payloadSchema.safeParse(params.payload)
      if (!parsed.success) {
        return rejected(
          INVALID_PAYLOAD_CODE,
          'O payload congelado não traz os campos da DPS nacional.',
        )
      }
      const payload = parsed.data
      try {
        const result = await provider.emit({
          config: sdkConfig(payload.municipalityIbgeCode),
          nfseNacionalData: {
            numeroDps: dpsNumberFrom(params.providerRequestKey),
            percentualTributosSimples: payload.simplesNationalRate,
            servico: {
              codigoMunicipioPrestacao: payload.municipalityIbgeCode,
              codigoTributacaoNacional: payload.nationalTaxationCode,
              descricao: payload.description,
              valor: payload.serviceAmount,
              ...(payload.nbsCode === undefined || payload.nbsCode === ''
                ? {}
                : { codigoNbs: payload.nbsCode }),
            },
            tomador: {
              documento: payload.taker.taxId,
              nome: payload.taker.legalName,
            },
          },
        } as EmitFiscalParams)
        if (result.success) {
          if (result.chaveAcesso === undefined || !ACCESS_KEY_PATTERN.test(result.chaveAcesso)) {
            return { cause: 'malformed_response', status: 'error' }
          }
          return { providerDocumentId: result.chaveAcesso, status: 'accepted' }
        }
        return classifyFailure(result)
      } catch (error) {
        return { cause: causeOf(error), status: 'error' }
      }
    },
  }
}

/**
 * O mesmo `providerRequestKey` dá o mesmo número: 15 dígitos, de 1 a 10^15 - 1. A colisão entre duas
 * chaves distintas é da ordem de 1 em 10^15 por par, e a API a recusa como duplicata, nunca a aceita.
 */
function dpsNumberFrom(providerRequestKey: string): string {
  const digest = createHash('sha256').update(providerRequestKey).digest('hex').slice(0, 12)
  return String((BigInt(`0x${digest}`) % (DPS_NUMBER_MODULUS - 1n)) + 1n)
}

function classifyFailure(result: FiscalResult): NotaRpIssueOutcome & NotaRpCancelOutcome {
  const code = result.errorCode ?? ''
  const message = result.errorMessage ?? ''
  /** Sem corpo de erro da API (HTTP 5xx, rede) a nota pode ter nascido: ambíguo, não recusa. */
  if (code === '' || /^HTTP_5/u.test(code)) return { cause: 'unexpected_status', status: 'error' }
  /** Duplicata da DPS é o reenvio de uma tentativa que talvez já tenha emitido: reconciliar. */
  if (/duplic/iu.test(message)) return { cause: 'unexpected_status', status: 'error' }
  return rejected(code, message === '' ? code : message)
}

function rejected(code: string, message: string): NotaRpIssueOutcome & NotaRpCancelOutcome {
  return { rejection: { code, message }, status: 'rejected' }
}

function causeOf(error: unknown): 'timeout' | 'transport_failure' {
  return error instanceof Error && error.name === TIMEOUT_ERROR_NAME
    ? 'timeout'
    : 'transport_failure'
}

type NfseRead =
  | {
      readonly cause:
        | 'malformed_response'
        | 'not_found'
        | 'transport_failure'
        | 'timeout'
        | 'unexpected_status'
      readonly kind: 'error'
    }
  | { readonly kind: 'ok'; readonly xml: string }

async function readNfse(
  get: (path: string) => Promise<{ readonly body: unknown; readonly status: number }>,
  key: string,
): Promise<NfseRead> {
  if (!ACCESS_KEY_PATTERN.test(key)) return { cause: 'malformed_response', kind: 'error' }
  let response: { readonly body: unknown; readonly status: number }
  try {
    response = await get(`/nfse/${key}`)
  } catch (error) {
    return { cause: causeOf(error), kind: 'error' }
  }
  if (response.status === 404) return { cause: 'not_found', kind: 'error' }
  if (response.status !== 200) return { cause: 'unexpected_status', kind: 'error' }
  const xml = decodeXml(response.body)
  if (xml === undefined) return { cause: 'malformed_response', kind: 'error' }
  return { kind: 'ok', xml }
}

function decodeXml(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined
  const encoded = (body as Record<string, unknown>)['nfseXmlGZipB64']
  if (typeof encoded !== 'string') return undefined
  try {
    return gunzipSync(Buffer.from(encoded, 'base64')).toString('utf8')
  } catch {
    return undefined
  }
}

function hasEvents(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) return false
  const events = (body as Record<string, unknown>)['eventos']
  if (Array.isArray(events)) return events.length > 0
  return typeof events === 'object' && events !== null && Object.keys(events).length > 0
}

function authorizedOutcome(xml: string, key: string): NotaRpStatusOutcome {
  const status = tag(xml, 'cStat')
  const number = tag(xml, 'nNFSe')
  const processedAt = tag(xml, 'dhProc')
  if (status !== SUCCESS_STATUS_CODE || number === undefined || processedAt === undefined) {
    return { cause: 'malformed_response', status: 'error' }
  }
  const instant = new Date(processedAt)
  if (Number.isNaN(instant.getTime())) return { cause: 'malformed_response', status: 'error' }
  const amount = tag(xml, 'vServ') ?? tag(xml, 'vLiq')
  return {
    document: {
      authorizedAt: instant.toISOString(),
      fiscalNumber: number,
      providerDocumentId: key,
      verificationCode: key,
      ...(amount === undefined ? {} : { serviceAmount: amount }),
    },
    status: 'authorized',
  }
}

function tag(xml: string, name: string): string | undefined {
  return new RegExp(`<${name}>([^<]*)</${name}>`, 'u').exec(xml)?.[1]
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}
