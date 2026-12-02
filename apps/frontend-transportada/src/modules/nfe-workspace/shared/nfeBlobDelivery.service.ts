/* Copyright (c) 2026 Ada Technology. MIT License. */
export const OBJECT_URL_REVOKE_DELAY_MILLISECONDS = 60_000

export type PendingTab = {
  close: () => void
  opener: unknown
  location: { href: string }
}

export type PendingTabOpener = () => null | PendingTab
export type RevokeScheduler = (callback: () => void, delayMilliseconds: number) => unknown

const openBlankTab: PendingTabOpener = () => window.open('', '_blank')

/** Tem de rodar síncrono no clique: depois de um `await` o navegador trata a aba como pop-up e a bloqueia. */
export function openPendingTab(open: PendingTabOpener = openBlankTab): null | PendingTab {
  return open()
}

export function showBlobInPendingTab(input: {
  readonly blob: Blob
  readonly scheduleRevoke?: RevokeScheduler
  readonly tab: PendingTab
}): void {
  const objectUrl = URL.createObjectURL(input.blob)
  input.tab.opener = null
  input.tab.location.href = objectUrl
  const schedule = input.scheduleRevoke ?? setTimeout
  schedule(() => URL.revokeObjectURL(objectUrl), OBJECT_URL_REVOKE_DELAY_MILLISECONDS)
}

export function saveBlobAsFile(input: {
  readonly blob: Blob
  readonly fileName: string
  readonly scheduleRevoke?: RevokeScheduler
}): void {
  const objectUrl = URL.createObjectURL(input.blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = input.fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  const schedule = input.scheduleRevoke ?? setTimeout
  schedule(() => URL.revokeObjectURL(objectUrl), OBJECT_URL_REVOKE_DELAY_MILLISECONDS)
}
