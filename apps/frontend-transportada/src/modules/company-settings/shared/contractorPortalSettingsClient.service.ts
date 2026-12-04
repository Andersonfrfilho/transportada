/* Copyright (c) 2026 Ada Technology. MIT License. */
import {
  isContractorPortalSettingsResponse,
  type ContractorPortalSettings,
  type ContractorPortalSettingsBody,
} from './contractorPortalSettings.validation'

export const CONTRACTOR_PORTAL_SETTINGS_PATH = '/company-settings/contractor-portal'

const REQUEST_FAILED = 'CONTRACTOR_PORTAL_SETTINGS_REQUEST_FAILED'
const NETWORK_ERROR = 'CONTRACTOR_PORTAL_SETTINGS_NETWORK_ERROR'
const RESPONSE_INVALID = 'CONTRACTOR_PORTAL_SETTINGS_RESPONSE_INVALID'

type ClientDependencies = Readonly<{
  apiUrl: string
  fetch: (request: Request) => Promise<Response>
  getAccessToken: () => Promise<string>
}>

/** O código de erro da API viaja na mensagem, para a tela nomear a recusa. */
export class ContractorPortalSettingsRequestError extends Error {
  public constructor(code: string) {
    super(code)
    this.name = 'ContractorPortalSettingsRequestError'
  }
}

export type ContractorPortalSettingsClient = Readonly<{
  get: () => Promise<ContractorPortalSettings>
  save: (body: ContractorPortalSettingsBody) => Promise<ContractorPortalSettings>
}>

function readErrorCode(body: unknown): string {
  if (typeof body !== 'object' || body === null) return REQUEST_FAILED
  const error = (body as { error?: unknown }).error
  if (typeof error !== 'object' || error === null) return REQUEST_FAILED
  const code = (error as { code?: unknown }).code

  return typeof code === 'string' ? code : REQUEST_FAILED
}

async function send(
  dependencies: ClientDependencies,
  init: Readonly<{ body?: ContractorPortalSettingsBody; method: 'GET' | 'PUT' }>,
): Promise<ContractorPortalSettings> {
  const accessToken = await dependencies.getAccessToken()
  let response: Response
  try {
    response = await dependencies.fetch(
      new Request(`${dependencies.apiUrl}${CONTRACTOR_PORTAL_SETTINGS_PATH}`, {
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
        cache: 'no-store',
        headers: {
          authorization: `Bearer ${accessToken}`,
          ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        method: init.method,
      }),
    )
  } catch {
    throw new ContractorPortalSettingsRequestError(NETWORK_ERROR)
  }
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new ContractorPortalSettingsRequestError(readErrorCode(body))
  if (!isContractorPortalSettingsResponse(body)) {
    throw new ContractorPortalSettingsRequestError(RESPONSE_INVALID)
  }

  return body.data
}

/** Spec 354 B4: ler e gravar a configuração "Portal do contratante" (`settings.manage`). */
export function createContractorPortalSettingsClient(
  dependencies: ClientDependencies,
): ContractorPortalSettingsClient {
  return {
    get: () => send(dependencies, { method: 'GET' }),
    save: (body) => send(dependencies, { body, method: 'PUT' }),
  }
}
