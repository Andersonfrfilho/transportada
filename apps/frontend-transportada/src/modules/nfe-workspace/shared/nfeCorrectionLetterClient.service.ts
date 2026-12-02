/* Copyright (c) 2026 Ada Technology. MIT License. */

export type NfeCorrectionLetterSummary = Readonly<{
  correctionText: string | null
  occurredAt: string
  protocol: string | null
  registeredAt: string
  sequence: number
}>

export const NFE_CORRECTION_LETTER_ERROR = {
  NOT_FOUND: 'NFE_CORRECTION_LETTER_NOT_FOUND',
  REQUEST_FAILED: 'NFE_CORRECTION_LETTER_REQUEST_FAILED',
  RESPONSE_INVALID: 'NFE_CORRECTION_LETTER_RESPONSE_INVALID',
} as const

type ClientDependencies = Readonly<{
  apiUrl: string
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  getAccessToken: () => Promise<string>
}>

export type NfeCorrectionLetterClient = Readonly<{
  downloadPdf: (input: Readonly<{ documentId: string }>) => Promise<Blob>
  downloadXml: (input: Readonly<{ documentId: string }>) => Promise<Blob>
  readSummary: (input: Readonly<{ documentId: string }>) => Promise<NfeCorrectionLetterSummary>
}>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNullableString(value: unknown): value is null | string {
  return value === null || typeof value === 'string'
}

function isSummary(value: unknown): value is NfeCorrectionLetterSummary {
  return (
    isRecord(value) &&
    typeof value.sequence === 'number' &&
    typeof value.occurredAt === 'string' &&
    typeof value.registeredAt === 'string' &&
    isNullableString(value.protocol) &&
    isNullableString(value.correctionText)
  )
}

async function readErrorCode(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as unknown
    if (isRecord(payload) && isRecord(payload.error) && typeof payload.error.code === 'string') {
      return payload.error.code
    }
  } catch {
    return NFE_CORRECTION_LETTER_ERROR.REQUEST_FAILED
  }
  return NFE_CORRECTION_LETTER_ERROR.REQUEST_FAILED
}

async function requestResponse(
  dependencies: ClientDependencies,
  path: string,
  accept: string,
): Promise<Response> {
  const accessToken = await dependencies.getAccessToken()
  let response: Response
  try {
    response = await dependencies.fetch(
      new Request(`${dependencies.apiUrl}${path}`, {
        cache: 'no-store',
        headers: { accept, authorization: `Bearer ${accessToken}` },
        method: 'GET',
      }),
    )
  } catch {
    throw new Error(NFE_CORRECTION_LETTER_ERROR.REQUEST_FAILED)
  }
  if (!response.ok) throw new Error(await readErrorCode(response))
  return response
}

export function createNfeCorrectionLetterClient(
  dependencies: ClientDependencies,
): NfeCorrectionLetterClient {
  const basePath = (documentId: string): string =>
    `/nfe-documents/${encodeURIComponent(documentId)}/correction-letter`
  return {
    async downloadPdf(input) {
      const response = await requestResponse(
        dependencies,
        `${basePath(input.documentId)}/pdf`,
        'application/pdf',
      )
      return response.blob()
    },
    async downloadXml(input) {
      const response = await requestResponse(
        dependencies,
        `${basePath(input.documentId)}/xml`,
        'application/xml',
      )
      return response.blob()
    },
    async readSummary(input) {
      const response = await requestResponse(
        dependencies,
        basePath(input.documentId),
        'application/json',
      )
      let payload: unknown
      try {
        payload = (await response.json()) as unknown
      } catch {
        throw new Error(NFE_CORRECTION_LETTER_ERROR.RESPONSE_INVALID)
      }
      if (!isRecord(payload) || !isSummary(payload.data)) {
        throw new Error(NFE_CORRECTION_LETTER_ERROR.RESPONSE_INVALID)
      }
      return payload.data
    },
  }
}
