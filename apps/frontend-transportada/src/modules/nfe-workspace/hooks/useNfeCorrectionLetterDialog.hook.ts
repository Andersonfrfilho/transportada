/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { getIdentityEnvironment } from '@/modules/identity/shared/identityEnvironment.config'
import { getKeycloakAuthProvider } from '@/modules/identity/shared/KeycloakAuthProvider.provider'

import {
  openPendingTab,
  saveBlobAsFile,
  showBlobInPendingTab,
} from '../shared/nfeBlobDelivery.service'
import {
  createNfeCorrectionLetterClient,
  type NfeCorrectionLetterClient,
} from '../shared/nfeCorrectionLetterClient.service'

export const NFE_CORRECTION_LETTER_QUERY_KEY = 'nfe-correction-letter'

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

export type UseNfeCorrectionLetterDialogInput = Readonly<{
  companyId?: string
}>

export function useNfeCorrectionLetterDialog(input: UseNfeCorrectionLetterDialogInput) {
  const [target, setTarget] = useState<NfeCorrectionLetterTarget | null>(null)
  const [pendingAction, setPendingAction] = useState<NfeCorrectionLetterAction | null>(null)
  const [actionErrorCode, setActionErrorCode] = useState<null | string>(null)
  const [isPopupBlocked, setPopupBlocked] = useState(false)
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
    const pendingTab = action === 'pdf' ? openPendingTab() : null
    setPendingAction(action)
    setActionErrorCode(null)
    setPopupBlocked(false)
    try {
      if (action === 'pdf') {
        const blob = await client.downloadPdf({ documentId: target.documentId })
        if (pendingTab !== null) {
          showBlobInPendingTab({ blob, tab: pendingTab })
          return
        }
        setPopupBlocked(true)
        saveBlobAsFile({ blob, fileName: `cce-${target.accessKey}-${query.data.sequence}.pdf` })
        return
      }
      const blob = await client.downloadXml({ documentId: target.documentId })
      saveBlobAsFile({ blob, fileName: `cce-${target.accessKey}-${query.data.sequence}.xml` })
    } catch (error) {
      pendingTab?.close()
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
      setPopupBlocked(false)
    },
    errorCode: readErrorCode(query.error),
    isLoading: query.isLoading,
    isPopupBlocked,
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
