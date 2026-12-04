/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useQuery } from '@tanstack/react-query'

import { getIdentityEnvironment } from '../shared/identityEnvironment.config'
import { getKeycloakAuthProvider } from '../shared/KeycloakAuthProvider.provider'
import { recoverFromRejectedToken } from '../shared/rejectedSessionRecovery.service'
import { isSmokeAuthBypassEnabled } from '../shared/smokeAuthBypass.service'

export const AUTH_ME_QUERY_KEY = ['identity', 'auth-me'] as const
const AUTH_ME_PATH = '/auth/me'
const SMOKE_AUTH_ME_STORAGE_KEY = 'transportada.smoke-auth-me'
const COMPANY_ROLES = [
  'company-admin',
  'finance',
  'fiscal',
  'operator',
  'viewer',
  'driver',
  'aggregate',
  'separator',
  'helper',
  /** ADR-0050: quem paga o frete acompanha a carga; o recorte vem do vínculo, não do papel. */
  'contractor',
  /** ADR-0047 §1: o papel do ator sintético. Não se convida um robô, e nenhuma tela o oferece. */
  'automation',
  /** Spec 295: credencial própria da foto da CNH; nenhuma tela a oferece. */
  'cnh-picture-service',
] as const
export const COMPANY_PERMISSIONS = [
  'users.manage',
  'users.reveal',
  'groups.manage',
  'invoices.import',
  'invoices.read',
  'batches.create',
  'batches.approve',
  'freight.simulate',
  'cte.manage',
  'cte.submit',
  'cte.issue',
  'cte.cancel',
  'cte.read',
  'billing.create',
  'billing.cancel',
  'billing.read',
  'settings.manage',
  'operations.read',
  'operations.run',
  'audit.read',
  'view-preferences.manage',
  'addresses.read',
  'fleet.read',
  'fleet.manage',
  /** Spec 091 D3: abrir o documento do motorista — anexar é `fleet.manage`, ver o arquivo é esta. */
  'fleet.reveal',
  'mdfe.read',
  'mdfe.manage',
  'mdfe.issue',
  'mdfe.close',
  'mdfe.cancel',
  'nfse.manage',
  'nfse.issue',
  'nfse.cancel',
  'nfse.read',
  'trip.read',
  'trip.manage',
  'trip.report',
  /** ADR-0067: o escritório dá baixa pelo motorista, sem abrir as rotas `/me` do campo. */
  'trip.report-on-behalf',
  /** Spec 061 D4: dinheiro tem permissão própria — margem e custo não são `trip.manage`. */
  'trip.financials',
  /** ADR-0081 §6: a coordenada de cada toque é para quem gere a frota, não para quem fecha o mês. */
  'trip.event-location',
  /**
   * ADR-0047: permissão de **máquina**, e nenhuma tela a lê. Ela está aqui porque este é o
   * vocabulário do que a API pode devolver — deixá-la de fora faria a lista mentir sobre isso.
   */
  'mdfe.auto-issue',
  /** Spec 144 T014: também de máquina — a liquidação do pedido de WhatsApp, sem tela. */
  'whatsapp.settle',
  /** Spec 222 / ADR-0092: também de máquina — a leitura automática do canhoto, sem tela. */
  'trip.canhoto-auto-review',
  /** Spec 299: também de máquina — a entrega do lembrete vencido ao motorista, sem tela. */
  'trip.stop-reminder-dispatch',
  /** Spec 248 T4.4b: também de máquina — o aviso automático da ocorrência à contratante, sem tela. */
  'occurrence.automatic-mail',
  'driver.cnh-picture',
  /** Spec 085 G005: medir a caixa é galpão, e não sai de carona com `settings.manage`. */
  'cargo.measure',
  /** ADR-0050: o contratante acompanha a entrega das notas amarradas à conta dele. */
  'deliveries.track',
  /** Spec 339: pedir coleta/entrega pelo portal (só o papel `contractor`). */
  'pickup.request',
  /** Spec 339: decidir o pedido de coleta/entrega e encaixá-lo numa viagem. */
  'pickup.manage',
  /** ADR-0050 §6: decidir repasse é dinheiro, e não sai de carona com acompanhar entrega. */
  'charges.decide',
  /**
   * Spec 164 T6: tratar a ocorrência (revisar, devolver ao galpão, mandar à contratante, fechar,
   * cancelar) é do escritório — nunca do separador, que é quem registra: resolver a própria seria
   * autoaprovação.
   */
  'occurrences.resolve',
  /**
   * Spec 164 T9: quem decide o destino da ocorrência é a contratante, pelo portal — e decidir não
   * sai de carona com acompanhar entrega, pela mesma régua da ADR-0050 §6.
   */
  'occurrences.decide',
  /** Spec 262 D6: a chave e o orçamento da importação de feriados são da instalação, não de `settings.manage`. */
  'holiday-import.configure',
  /** Spec 325 RF7: as contas da empresa são dinheiro da empresa inteira — só o `company-admin` recebe. */
  'expenses.read',
  'expenses.manage',
  /** O resultado da empresa inteira é só do `company-admin` (não sai de carona com `trip.financials`). */
  'financial-results.read',
  /** Reconectar o WhatsApp (estado da sessão e QR) sem `settings.manage`. */
  'whatsapp.connect',
  /** Spec 354 A5: a fila de perguntas do portal do contratante — só o `company-admin` recebe por papel. */
  'portal-questions.answer',
] as const

const FISCAL_ENVIRONMENTS = ['homologation', 'production'] as const

type CompanyRole = (typeof COMPANY_ROLES)[number]
type CompanyPermission = (typeof COMPANY_PERMISSIONS)[number]
export type FiscalEnvironment = (typeof FISCAL_ENVIRONMENTS)[number]

export type AuthMeResponse = {
  readonly data: {
    /**
     * `null` enquanto a empresa não tem cadastro fiscal, ausente enquanto a API for de um deploy
     * anterior ao campo — em nenhum dos dois casos a tela inteira deve cair por causa de um selo.
     */
    readonly company: {
      readonly fiscalEnvironment?: FiscalEnvironment | null
      readonly id: string
    }
    /** `hasPicture` ausente é API anterior ao campo: a tela trata como sem foto e não pede os bytes. */
    readonly identity: { readonly hasPicture?: boolean; readonly userId: string }
    readonly permissions: readonly CompanyPermission[]
    readonly roles: readonly CompanyRole[]
  }
}

function isLiteralArray<TValue extends string>(
  value: unknown,
  allowedValues: readonly TValue[],
): value is readonly TValue[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string' && allowedValues.includes(item as TValue))
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isFiscalEnvironment(value: unknown): value is FiscalEnvironment | null | undefined {
  return (
    value === null ||
    value === undefined ||
    FISCAL_ENVIRONMENTS.includes(value as FiscalEnvironment)
  )
}

function hasOptionalBooleanProperty(value: unknown, property: string): boolean {
  return isRecord(value) && (value[property] === undefined || typeof value[property] === 'boolean')
}

function hasStringProperty(value: unknown, property: string): boolean {
  return isRecord(value) && typeof value[property] === 'string'
}

export function isAuthMeResponse(value: unknown): value is AuthMeResponse {
  if (!isRecord(value) || !('data' in value) || !isRecord(value.data)) {
    return false
  }

  const { data } = value
  const { company, identity, permissions, roles } = data
  return (
    hasStringProperty(company, 'id') &&
    isFiscalEnvironment(isRecord(company) ? company.fiscalEnvironment : undefined) &&
    hasStringProperty(identity, 'userId') &&
    hasOptionalBooleanProperty(identity, 'hasPicture') &&
    isLiteralArray(permissions, COMPANY_PERMISSIONS) &&
    isLiteralArray(roles, COMPANY_ROLES)
  )
}

function readSmokeAuthMe(): AuthMeResponse {
  const serialized = window.sessionStorage.getItem(SMOKE_AUTH_ME_STORAGE_KEY)
  if (serialized === null) {
    throw new Error('IDENTITY_SMOKE_AUTH_ME_MISSING')
  }

  const responseBody: unknown = JSON.parse(serialized)
  if (!isAuthMeResponse(responseBody)) {
    throw new Error('IDENTITY_SMOKE_AUTH_ME_INVALID')
  }

  return responseBody
}

async function fetchAuthMe(): Promise<AuthMeResponse> {
  if (isSmokeAuthBypassEnabled()) {
    return readSmokeAuthMe()
  }

  const accessToken = await getKeycloakAuthProvider().getAccessToken()
  const { apiBaseUrl } = getIdentityEnvironment()
  const response = await fetch(`${apiBaseUrl}${AUTH_ME_PATH}`, {
    headers: { authorization: `Bearer ${accessToken}` },
  })

  if (response.status === 401) {
    /** Token recusado pela API: reautentica em vez de deixar o painel em "Indisponível". */
    const provider = getKeycloakAuthProvider()
    const restarted = await recoverFromRejectedToken({
      now: () => Date.now(),
      restartAuthentication: () => provider.restartAuthentication(),
      storage: window.sessionStorage,
    })
    throw new Error(restarted ? 'IDENTITY_SESSION_REJECTED' : 'IDENTITY_AUTH_ME_UNAVAILABLE')
  }

  if (!response.ok) {
    throw new Error('IDENTITY_AUTH_ME_UNAVAILABLE')
  }

  const responseBody: unknown = JSON.parse(await response.text())
  if (!isAuthMeResponse(responseBody)) {
    throw new Error('IDENTITY_AUTH_ME_INVALID')
  }

  return responseBody
}

export function useAuthMeQuery() {
  return useQuery({ queryFn: fetchAuthMe, queryKey: AUTH_ME_QUERY_KEY })
}
