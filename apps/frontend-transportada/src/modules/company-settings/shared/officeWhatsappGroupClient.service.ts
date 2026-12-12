/* Copyright (c) 2026 Ada Technology. MIT License. */
import {
  isAvailableOfficeGroup,
  isOfficeGroupCandidate,
  isOfficeWhatsappGroup,
  type AvailableOfficeGroup,
  type OfficeGroupCandidate,
  type OfficeWhatsappGroup,
} from './officeWhatsappGroup.validation'

export const OFFICE_WHATSAPP_GROUPS_PATH = '/office-whatsapp-groups'
export const OFFICE_WHATSAPP_GROUPS_AVAILABLE_PATH = '/office-whatsapp-groups/available'
/** Os membros ativos que o painel já oferece em Configurações (`settings.manage`); a API do grupo valida o resto. */
export const OFFICE_GROUP_CANDIDATES_PATH = '/company-settings/occurrence-watchers/candidates'

export const OFFICE_WHATSAPP_GROUP_ERROR = {
  REQUEST_FAILED: 'REQUEST_FAILED',
  RESPONSE_INVALID: 'OFFICE_WHATSAPP_GROUP_RESPONSE_INVALID',
} as const

/** O código estável da API (`error.code`) viaja em `code`, para a tela escolher o texto do locale. */
export class OfficeWhatsappGroupRequestError extends Error {
  public readonly code: string

  public constructor(code: string) {
    super(code)
    this.name = 'OfficeWhatsappGroupRequestError'
    this.code = code
  }
}

export type OfficeWhatsappGroupCreateBody = Readonly<{
  groupJid: string
  groupName: string
  responsibleUserId: string
}>

export type OfficeWhatsappGroupPatch = Readonly<{
  enabled?: boolean
  responsibleUserId?: string
}>

type ClientDependencies = Readonly<{
  apiUrl: string
  fetch: (request: Request, init?: RequestInit) => Promise<Response>
  getAccessToken: () => Promise<string>
}>

export type OfficeWhatsappGroupClient = Readonly<{
  create: (body: OfficeWhatsappGroupCreateBody) => Promise<OfficeWhatsappGroup>
  list: () => Promise<readonly OfficeWhatsappGroup[]>
  listAvailable: () => Promise<readonly AvailableOfficeGroup[]>
  listCandidates: () => Promise<readonly OfficeGroupCandidate[]>
  remove: (id: string) => Promise<void>
  update: (id: string, patch: OfficeWhatsappGroupPatch) => Promise<OfficeWhatsappGroup>
}>

function readErrorCode(payload: unknown): string {
  const error =
    typeof payload === 'object' && payload !== null ? (payload as { error?: unknown }).error : null
  const code =
    typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined
  return typeof code === 'string' ? code : OFFICE_WHATSAPP_GROUP_ERROR.REQUEST_FAILED
}

async function request(
  dependencies: ClientDependencies,
  init: Readonly<{
    body?: object
    method: 'DELETE' | 'GET' | 'PATCH' | 'POST'
    path: string
  }>,
): Promise<unknown> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${await dependencies.getAccessToken()}`,
  }
  if (init.body !== undefined) headers['content-type'] = 'application/json'
  let response: Response
  try {
    response = await dependencies.fetch(
      new Request(`${dependencies.apiUrl}${init.path}`, {
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
        cache: 'no-store',
        headers,
        method: init.method,
      }),
    )
  } catch {
    throw new OfficeWhatsappGroupRequestError(OFFICE_WHATSAPP_GROUP_ERROR.REQUEST_FAILED)
  }
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new OfficeWhatsappGroupRequestError(readErrorCode(payload))
  return payload
}

function readData(payload: unknown): unknown {
  return typeof payload === 'object' && payload !== null
    ? (payload as { data?: unknown }).data
    : undefined
}

function invalid(): OfficeWhatsappGroupRequestError {
  return new OfficeWhatsappGroupRequestError(OFFICE_WHATSAPP_GROUP_ERROR.RESPONSE_INVALID)
}

function readList<T>(payload: unknown, guard: (value: unknown) => value is T): readonly T[] {
  const data = readData(payload)
  if (!Array.isArray(data) || !data.every(guard)) throw invalid()
  return data
}

function readOne(payload: unknown): OfficeWhatsappGroup {
  const data = readData(payload)
  if (!isOfficeWhatsappGroup(data)) throw invalid()
  return data
}

function itemPath(id: string): string {
  return `${OFFICE_WHATSAPP_GROUPS_PATH}/${encodeURIComponent(id)}`
}

export function createOfficeWhatsappGroupClient(
  dependencies: ClientDependencies,
): OfficeWhatsappGroupClient {
  return {
    async create(body) {
      return readOne(
        await request(dependencies, { body, method: 'POST', path: OFFICE_WHATSAPP_GROUPS_PATH }),
      )
    },
    async list() {
      return readList(
        await request(dependencies, { method: 'GET', path: OFFICE_WHATSAPP_GROUPS_PATH }),
        isOfficeWhatsappGroup,
      )
    },
    async listAvailable() {
      return readList(
        await request(dependencies, {
          method: 'GET',
          path: OFFICE_WHATSAPP_GROUPS_AVAILABLE_PATH,
        }),
        isAvailableOfficeGroup,
      )
    },
    async listCandidates() {
      return readList(
        await request(dependencies, { method: 'GET', path: OFFICE_GROUP_CANDIDATES_PATH }),
        isOfficeGroupCandidate,
      )
    },
    async remove(id) {
      await request(dependencies, { method: 'DELETE', path: itemPath(id) })
    },
    async update(id, patch) {
      return readOne(
        await request(dependencies, { body: patch, method: 'PATCH', path: itemPath(id) }),
      )
    },
  }
}
