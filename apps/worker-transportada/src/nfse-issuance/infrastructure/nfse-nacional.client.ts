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
import {
  deriveNfseNacionalDpsNumber,
  isAmbiguousNfseNacionalFailure,
  type CancelFiscalParams,
  type EmitFiscalParams,
  type FiscalResult,
  type NfseNacionalConfig,
  type NfseNacionalConsultResult,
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
const INVALID_PAYLOAD_CODE = 'NFSE_NACIONAL_INVALID_PAYLOAD'
const INVALID_KEY_CODE = 'NFSE_NACIONAL_INVALID_KEY'
const NFSE_CANCEL_JUSTIFICATIONS: Readonly<Record<NfseCancellationMotive, string>> = {
  '2': 'Servico nao prestado conforme solicitacao do prestador',
  '4': 'Nota emitida em duplicidade cancelada pelo prestador',
}
const TIMEOUT_ERROR_NAME = 'FiscalTimeoutError'
/**
 * Margem para trás na `dhEmi` da DPS. O Sistema Nacional recusa com `E0008` ("a data de emissão da
 * DPS não pode ser posterior à data do seu processamento") quando o relógio do worker adianta
 * alguns segundos em relação ao do servidor deles — incidente de 08/12/2026 (nota da Zaragoza).
 */
const CLOCK_SKEW_REJECTION_CODE = 'E0008'
const DPS_EMISSION_SAFETY_MARGIN_MILLISECONDS = 120_000

/** O recorte do provedor do SDK que o cliente usa — o teste injeta um dublê sem certificado real. */
export type NfseNacionalClientProvider = {
  cancel(params: CancelFiscalParams): Promise<FiscalResult>
  consult(params: {
    readonly chaveAcesso: string
    readonly config: NfseNacionalConfig
  }): Promise<NfseNacionalConsultResult>
  emit(params: EmitFiscalParams): Promise<FiscalResult>
}

export type NfseNacionalClientConfig = {
  /** Sobrescreve a origem do ADN, de onde sai o DANFSe (testes e proxy). Sem barra no fim. */
  readonly adnBaseUrl?: string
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
  /**
   * GET autenticado (mTLS com o A1 da empresa) no ADN. Sem ele o PDF fica indisponível — o documento
   * fiscal é o XML — e a autorização é gravada do mesmo jeito.
   */
  readonly fetchDanfse?: (url: string) => Promise<Response>
  /** Relógio do worker; o teste injeta um fixo. Padrão: `new Date()`. */
  readonly clock?: () => Date
  readonly provider: NfseNacionalClientProvider
}

const payloadSchema = z.object({
  description: z.string().min(1),
  municipalityIbgeCode: z.string().regex(/^\d{7}$/u),
  nationalTaxationCode: z.string().regex(/^\d{6}$/u),
  nbsCode: z.string().optional(),
  serviceAmount: z.string().min(1),
  simplesNationalRate: z.string().min(1),
  taker: z.object({
    // Sem endereço completo a DPS nasce com "-" e a nota é recusada na conferência fiscal (17/12/2026).
    address: z.object({
      city: z.string().optional(),
      cityIbgeCode: z.string().regex(/^\d{7}$/u),
      complement: z.string().optional(),
      district: z.string().trim().min(1),
      number: z.string().trim().min(1),
      postalCode: z.string().regex(/^\d{8}$/u),
      street: z.string().trim().min(1),
    }),
    legalName: z.string().min(1),
    taxId: z.string().min(1),
  }),
})

const RATE_PATTERN = /^(\d{1,11})(?:\.(\d+))?$/u

/**
 * A alíquota do Simples fica gravada com seis casas (`4.500000`), e o leiaute nacional aceita no máximo
 * duas em `pTotTribSN`: o SDK recusa o resto com `FISCAL_VALIDATION_ERROR` e nenhuma nota sai (produção,
 * 30/11/2026). É um percentual informativo de tributos aproximados, então arredonda meio para cima na
 * terceira casa, em aritmética de texto (nunca ponto flutuante). Devolve `undefined` quando não é número.
 */
export function toTwoDecimalRate(rate: string): string | undefined {
  const match = RATE_PATTERN.exec(rate.trim())
  if (match === null) return undefined
  const [, integerPart = '0', fraction = ''] = match
  const padded = fraction.padEnd(3, '0')
  const cents =
    BigInt(integerPart) * 100n + BigInt(padded.slice(0, 2)) + (padded.charAt(2) >= '5' ? 1n : 0n)
  const whole = cents / 100n
  const rest = (cents % 100n).toString().padStart(2, '0')
  return `${whole.toString()}.${rest}`
}

/**
 * O DANFSe oficial sai do ADN em `GET {adn}/danfse/{chave}`. O endereço não está nos manuais do Sistema
 * Nacional, só em clientes de terceiros, e o ADN costuma ficar fora do ar: por isso a falha aqui é
 * sempre `status: 'error'` e o PDF é buscado de novo depois (spec 345, T3.4).
 */
const ADN_BASE_URL = {
  homologation: 'https://adn.producaorestrita.nfse.gov.br',
  production: 'https://adn.nfse.gov.br',
} as const
const PDF_MAGIC = '%PDF'

const FISCAL_ENVIRONMENT = { homologation: 'homologacao', production: 'producao' } as const

export function createNfseNacionalClient(
  dependencies: NfseNacionalClientDependencies,
): NotaRpV3Client {
  const { config, provider } = dependencies
  const clock = dependencies.clock ?? ((): Date => new Date())

  async function fetchDanfsePdf(chave: string): Promise<NotaRpDocumentOutcome> {
    if (dependencies.fetchDanfse === undefined) {
      return { cause: 'unexpected_status', status: 'error' }
    }
    if (!ACCESS_KEY_PATTERN.test(chave)) return { cause: 'not_found', status: 'error' }
    const base = config.adnBaseUrl ?? ADN_BASE_URL[config.environment]
    try {
      const response = await dependencies.fetchDanfse(`${base}/danfse/${chave}`)
      if (response.status === 404) return { cause: 'not_found', status: 'error' }
      if (!response.ok) return { cause: 'unexpected_status', status: 'error' }
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (new TextDecoder().decode(bytes.subarray(0, PDF_MAGIC.length)) !== PDF_MAGIC) {
        return { cause: 'malformed_response', status: 'error' }
      }
      return { bytes, contentType: 'application/pdf', status: 'ok' }
    } catch (error) {
      return { cause: causeOf(error), status: 'error' }
    }
  }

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

  async function consult(key: string): Promise<Consulted> {
    try {
      const result = await provider.consult({
        chaveAcesso: key,
        config: sdkConfig(key.slice(0, 7)),
      })
      switch (result.status) {
        case 'authorized':
        case 'cancelled':
          return { kind: 'ok', result }
        case 'not_found':
          return { cause: 'not_found', kind: 'error' }
        case 'error':
          return { cause: 'unexpected_status', kind: 'error' }
        default:
          return { cause: 'malformed_response', kind: 'error' }
      }
    } catch (error) {
      return { cause: causeOf(error), kind: 'error' }
    }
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
      if (params.kind === 'pdf') return fetchDanfsePdf(params.providerDocumentId)
      const nfse = await consult(params.providerDocumentId)
      if (nfse.kind === 'error') return { cause: nfse.cause, status: 'error' }
      return {
        bytes: new TextEncoder().encode(nfse.result.xmlAutorizado),
        contentType: 'application/xml',
        status: 'ok',
      }
    },

    fetchStatus: async (params: NotaRpV3StatusParams): Promise<NotaRpStatusOutcome> => {
      const nfse = await consult(params.providerDocumentId)
      if (nfse.kind === 'error') return { cause: nfse.cause, status: 'error' }
      /** Cancelada vence autorizada: o XML segue com cStat 100 depois do evento. */
      if (nfse.result.status === 'cancelled') return { status: 'cancelled' }
      return {
        document: {
          authorizedAt: nfse.result.autorizadaEm,
          fiscalNumber: nfse.result.numeroDocumento,
          providerDocumentId: nfse.result.chaveAcesso,
          verificationCode: nfse.result.chaveAcesso,
          ...(nfse.result.valorServico === undefined
            ? {}
            : { serviceAmount: nfse.result.valorServico }),
        },
        status: 'authorized',
      }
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
      const simplesRate = toTwoDecimalRate(payload.simplesNationalRate)
      if (simplesRate === undefined) {
        return rejected(
          INVALID_PAYLOAD_CODE,
          'A alíquota do Simples Nacional do payload congelado não é um número.',
        )
      }
      try {
        const result = await provider.emit({
          config: sdkConfig(payload.municipalityIbgeCode),
          nfseNacionalData: {
            dataEmissao: new Date(clock().getTime() - DPS_EMISSION_SAFETY_MARGIN_MILLISECONDS),
            numeroDps: deriveNfseNacionalDpsNumber(params.providerRequestKey),
            percentualTributosSimples: simplesRate,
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
              endereco: {
                bairro: payload.taker.address.district,
                cep: payload.taker.address.postalCode,
                codigoMunicipio: payload.taker.address.cityIbgeCode,
                logradouro: payload.taker.address.street,
                numero: payload.taker.address.number,
                ...(payload.taker.address.complement === undefined ||
                payload.taker.address.complement === ''
                  ? {}
                  : { complemento: payload.taker.address.complement }),
              },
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

function classifyFailure(result: FiscalResult): NotaRpIssueOutcome & NotaRpCancelOutcome {
  /** Sem corpo de erro da API (5xx, rede) ou em duplicidade a nota pode ter nascido: reconciliar. */
  if (isAmbiguousNfseNacionalFailure(result)) return { cause: 'unexpected_status', status: 'error' }
  const code = result.errorCode ?? ''
  /** `E0008` é relógio adiantado, não defeito da nota: a próxima tentativa gera nova `dhEmi`. */
  if (code === CLOCK_SKEW_REJECTION_CODE) return { cause: 'transport_failure', status: 'error' }
  const message = result.errorMessage ?? ''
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

type Consulted =
  | {
      readonly cause:
        | 'malformed_response'
        | 'not_found'
        | 'timeout'
        | 'transport_failure'
        | 'unexpected_status'
      readonly kind: 'error'
    }
  | {
      readonly kind: 'ok'
      readonly result: Extract<NfseNacionalConsultResult, { status: 'authorized' | 'cancelled' }>
    }
