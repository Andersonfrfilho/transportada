/* Cópia por valor de apps/frontend-transportada/src/modules/driver-trip/shared/driverFileSave.service.ts (ADR-0075 §7). */
/* Copyright (c) 2026 Ada Technology. MIT License. */

const REVOKE_DELAY_MS = 60_000

/**
 * O DAMDFE chega como bytes, e o celular precisa abri-lo em algum lugar. O `blob:` é revogado depois de 60 s
 * (Firefox/Safari abortam o download se for logo): deixá-lo pendurado guardaria documento fiscal na memória
 * do navegador pelo resto da sessão.
 */
export function saveDriverFile(
  file: Readonly<{ blob: Blob; fileName: string }>,
  scheduleRevoke: (callback: () => void, delayMs: number) => unknown = setTimeout,
): void {
  const url = URL.createObjectURL(file.blob)
  const anchor = document.createElement('a')
  anchor.download = file.fileName
  anchor.href = url
  anchor.rel = 'noopener'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  scheduleRevoke(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
}
