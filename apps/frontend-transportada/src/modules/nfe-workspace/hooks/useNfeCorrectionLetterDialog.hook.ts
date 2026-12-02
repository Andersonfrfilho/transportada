/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { getIdentityEnvironment } from '@/modules/identity/shared/identityEnvironment.config'
import { getKeycloakAuthProvider } from '@/modules/identity/shared/KeycloakAuthProvider.provider'

import {
  createNfeCorrectionLetterClient,
  type NfeCorrectionLetterClient,
} from '../shared/nfeCorrectionLetterClient.service'

export const NFE_CORRECTION_LETTER_QUERY_KEY = 'nfe-correction-letter'
const OBJECT_URL_REVOKE_DELAY_MILLISECONDS = 60_000

export type NfeCorrectionLetterTarget = Readonly<{
  accessKey: string
  documentId: string
  number: string
  series: string
}>

export type NfeCorrectionLetterAction = 'pdf' | 'xml'

export function getNfeCorrectionLetterClient(): NfeCorrectionLetterClient {
  return createNfeCorrectionLetterClient({
    apiUrl: getIdentityEnvironment().apiBaseUrl,
    fetch: (request) => fetch(request),
    getAccessToken: () => getKeycloakAuthProvider().getAccessToken(),
  })
}

function readErrorCode(error: unknown): null | string {
  return error instanceof Error ? error.message : null
}

function saveBlobAsFile(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(objectUrl)
}

function openBlobInNewTab(blob: Blob): void {
  const objectUrl = URL.createObjectURL(blob)
  window.open(objectUrl, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(objectUrl), OBJECT_URL_REVOKE_DELAY_MILLISECONDS)
}

export type UseNfeCorrectionLetterDialogInput = Readonly<{
  companyId?: string
}>

export function useNfeCorrectionLetterDialog(input: UseNfeCorrectionLetterDialogInput) {
  const [target, setTarget] = useState<NfeCorrectionLetterTarget | null>(null)
  const [pendingAction, setPendingAction] = useState<NfeCorrectionLetterAction | null>(null)
  const [actionErrorCode, setActionErrorCode] = useState<null | string>(null)
  const client = getNfeCorrectionLetterClient()
  const documentId = target?.documentId ?? null

  const query = useQuery({
    enabled: documentId !== null,
    queryFn: () => client.readSummary({ documentId: documentId ?? '' }),
    queryKey: [NFE_CORRECTION_LETTER_QUERY_KEY, input.companyId, documentId] as const,
    staleTime: 0,
  })

  async function runAction(action: NfeCorrectionLetterAction): Promise<void> {
    if (target === null || query.data === undefined) return
    setPendingAction(action)
    setActionErrorCode(null)
    try {
      if (action === 'pdf') {
        openBlobInNewTab(await client.downloadPdf({ documentId: target.documentId }))
        return
      }
      const blob = await client.downloadXml({ documentId: target.documentId })
      saveBlobAsFile(blob, `cce-${target.accessKey}-${query.data.sequence}.xml`)
    } catch (error) {
      setActionErrorCode(readErrorCode(error))
    } finally {
      setPendingAction(null)
    }
  }

  return {
    actionErrorCode,
    close: () => {
      setTarget(null)
      setActionErrorCode(null)
    },
    errorCode: readErrorCode(query.error),
    isLoading: query.isLoading,
    open: (openTarget: NfeCorrectionLetterTarget) => {
      setActionErrorCode(null)
      setTarget(openTarget)
    },
    pendingAction,
    retry: () => {
      void query.refetch()
    },
    runAction,
    summary: query.data ?? null,
    target,
  }
}

export type NfeCorrectionLetterDialogController = ReturnType<typeof useNfeCorrectionLetterDialog>
