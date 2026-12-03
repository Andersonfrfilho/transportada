/* Copyright (c) 2026 Ada Technology. MIT License. */

/**
 * A aba aberta antes de um deploy segue no bundle antigo até alguém recarregar, e o navegador só busca o
 * service worker novo quando a página abre. Aqui a aba pergunta no mesmo ritmo do contador de atualização;
 * achando versão nova, o service worker assume e o módulo do plugin recarrega a aba uma vez.
 */
export const APP_UPDATE_CHECK_INTERVAL_MILLISECONDS = 60_000

type UpdateCheckTarget = Readonly<{
  update(): Promise<unknown>
}>

type UpdateCheckEnvironment = Readonly<{
  addVisibilityListener(listener: () => void): void
  isVisible(): boolean
  isOnline(): boolean
  setInterval(handler: () => void, milliseconds: number): void
}>

/**
 * Pergunta ao navegador se há service worker novo: a cada intervalo e quando a aba volta a ficar
 * visível, só com rede (sem rede a pergunta falharia à toa). Falha da pergunta nunca sobe.
 */
export function scheduleUpdateChecks(
  registration: UpdateCheckTarget,
  environment: UpdateCheckEnvironment,
): void {
  const check = (): void => {
    if (!environment.isOnline()) return
    registration.update().catch(() => undefined)
  }
  environment.setInterval(check, APP_UPDATE_CHECK_INTERVAL_MILLISECONDS)
  environment.addVisibilityListener(() => {
    if (environment.isVisible()) check()
  })
}
