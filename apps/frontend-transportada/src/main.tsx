/* Copyright (c) 2026 Ada Technology. MIT License. */
import { NotificationProvider } from '@adatechnology/notification-ui'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import '@adatechnology/conversations-ui/styles.css'
import '@adatechnology/notification-ui/styles.css'
import { lazy, StrictMode, Suspense, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { registerSW } from 'virtual:pwa-register'

import { initErrorTracking } from '@/modules/shared/errorTracking.service'
import { COPY_FEEDBACK_MILLISECONDS } from '@/modules/shared/clipboard.constant'
import { parseBillingInvoiceRoute } from '@/modules/billing/shared/billingInvoiceRoute.service'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Icon } from '@/components/ui/icon'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { Tooltip } from '@/components/ui/tooltip'
import { getDeploymentEnvironment } from '@/modules/shared/deploymentEnvironment.service'
import { installChunkReloadHandler } from '@/modules/shared/chunkReload.service'
import { applyColorTheme, readStoredColorTheme } from '@/modules/shared/colorTheme.service'
import { useColorTheme } from '@/modules/shared/useColorTheme.hook'
import { AppUpdateNotice } from '@/modules/shared/AppUpdateNotice.component'
import { appUpdateStore, scheduleUpdateChecks } from '@/modules/shared/appUpdate.service'
import { applyEnvironmentBadge } from '@/modules/shared/environmentBadge.service'
import { ApplicationFooter } from '@/modules/foundation/components/ApplicationFooter.component'
import { EnvironmentBanner } from '@/modules/foundation/components/EnvironmentBanner.component'
import '@/modules/shared/i18n/i18n.service'
import {
  DRIVER_TRIP_PATH,
  isFieldOnlyUser,
} from '@/modules/driver-trip/shared/driverWorkspace.service'
import { FirstAccessPage } from '@/modules/identity/pages/FirstAccess.page'
import { LoginIdentifierPage } from '@/modules/identity/pages/LoginIdentifier.page'
import { forgetLoginIdentifier } from '@/modules/identity/shared/loginIdentifierMemory.service'
import { InstallationBrandMark } from '@/modules/identity/components/InstallationBrandMark.component'
import {
  useInstallationBrandView,
  useInstallationDocumentTitle,
} from '@/modules/identity/hooks/useInstallationBrandView.hook'
import { PasswordResetPage } from '@/modules/identity/pages/PasswordReset.page'
import { UserActivationPage } from '@/modules/identity/pages/UserActivation.page'
import { useAuthMeQuery, type FiscalEnvironment } from '@/modules/identity/queries/useAuthMe.query'
import { useCompanyUserPicture } from '@/modules/identity/hooks/useCompanyUserPicture.hook'
import { WhatsAppPhoneDialog } from '@/modules/identity/components/WhatsAppPhoneDialog.component'
import {
  getKeycloakAuthProvider,
  initializeKeycloakAuth,
} from '@/modules/identity/shared/KeycloakAuthProvider.provider'
import { readDriverAppUrl } from '@/modules/identity/shared/identityEnvironment.config'
import { isSmokeAuthBypassEnabled } from '@/modules/identity/shared/smokeAuthBypass.service'
import { parseCargoReceivingRoute } from '@/modules/cargo-receiving/shared/cargoReceivingRoute.service'
import { parseMdfeManifestTripParameter } from '@/modules/mdfe-manifest/shared/mdfeManifestRoute.service'
import { parseNfseInvoiceParameter } from '@/modules/nfse-invoice/shared/nfseInvoiceRoute.service'
import { NotificationBellMenu } from '@/modules/notification/components/NotificationBellMenu.component'
import { NOTIFICATION_SETTINGS_HREF } from '@/modules/notification/shared/notificationCatalog.constant'
import { getNotificationClient } from '@/modules/notification/shared/notificationClient.service'
import { NOTIFICATION_THEME_CLASS } from '@/modules/notification/shared/notificationTheme.constant'
import { QUERY_CLIENT_DEFAULT_OPTIONS } from '@/modules/shared/queryClientDefaults.constant'
import { NoWorkspaceAccess } from '@/modules/identity/components/NoWorkspaceAccess.component'
import { resolveNoWorkspaceAccessVariant } from '@/modules/identity/shared/noWorkspaceAccessVariant.service'
import {
  resolveLandingWorkspace,
  resolveNavigationMenu,
  type LandingDecision,
  type WorkspaceSource,
} from '@/modules/shared/workspaceAccess.service'
import {
  WORKSPACE_NAVIGATION_ITEMS,
  type NavigationGroup,
  type WorkspaceNavigationItem,
} from '@/modules/shared/workspaceNavigation.constant'
import { parseTripOccurrenceRoute } from '@/modules/trip/shared/tripOccurrenceRoute.service'
import { parseTripRoute } from '@/modules/trip/shared/tripRoute.service'
import '@/styles/index.css'

void initErrorTracking()

const queryClient = new QueryClient({ defaultOptions: QUERY_CLIENT_DEFAULT_OPTIONS })

const deploymentEnvironment = getDeploymentEnvironment()

applyEnvironmentBadge({ document, environment: deploymentEnvironment })
applyColorTheme({
  document,
  theme: readStoredColorTheme(typeof window === 'undefined' ? null : window.localStorage),
})

installChunkReloadHandler(window)

if (!isSmokeAuthBypassEnabled()) {
  const updateServiceWorker = registerSW({
    immediate: true,
    onNeedRefresh: () => appUpdateStore.markReady(() => updateServiceWorker(true)),
    onRegisteredSW: (_url, registration) => {
      if (registration === undefined) return
      scheduleUpdateChecks(registration, {
        addVisibilityListener: (listener) =>
          document.addEventListener('visibilitychange', listener),
        isOnline: () => navigator.onLine,
        isVisible: () => document.visibilityState === 'visible',
        setInterval: (handler, milliseconds) => window.setInterval(handler, milliseconds),
      })
    },
  })
  const updateNoticeElement = document.createElement('div')
  document.body.append(updateNoticeElement)
  createRoot(updateNoticeElement).render(
    <StrictMode>
      <AppUpdateNotice />
    </StrictMode>,
  )
}

const rootElement = document.getElementById('root')

if (rootElement === null) {
  throw new Error('FRONTEND_ROOT_MISSING')
}

const applicationRootElement = rootElement
const WORKSPACE_STORAGE_KEY = 'transportada.workspace'
const NAVIGATION_SKELETON_ROW_COUNT = 5

/**
 * Abrir o menu expandindo todos os grupos punha 22 linhas numa barra que cabe ~14: ele nascia com
 * scroll interno. Só o grupo da tela atual abre — os outros ficam a um clique.
 */
function resolveOpenGroups(
  workspace: WorkspaceNavigationItem['key'],
): Readonly<Record<NavigationGroup['key'], boolean>> {
  return {
    administration: workspace === 'company-settings',
    identity: workspace === 'users' || workspace === 'access-profiles',
    fiscal: [
      'nfe',
      'freight',
      'freight-quote',
      'cte-batch',
      'trip',
      'mdfe-manifest',
      'billing',
      'expenses',
      'nfse-invoice',
    ].includes(workspace),
    operations: [
      'operations',
      'trip-occurrences',
      'cargo-receiving',
      'pickup-requests',
      'portal-questions',
      'driver-trip',
    ].includes(workspace),
    registries: ['cte-profiles', 'fleet'].includes(workspace),
  }
}

function persistWorkspacePreference(workspace: WorkspaceNavigationItem['key']): void {
  if (workspace === 'nfe') {
    sessionStorage.removeItem(WORKSPACE_STORAGE_KEY)
    return
  }

  sessionStorage.setItem(WORKSPACE_STORAGE_KEY, workspace)
}

/**
 * Spec 221 RF-C1b: a origem muda a decisão da aterrissagem — endereço pedido pela pessoa nunca é
 * trocado, a última tela da sessão é respeitada se ela puder abri-la, e só a falta de endereço cede.
 */
function resolveWorkspaceFromPath(): WorkspaceNavigationItem['key'] | undefined {
  /** O detalhe da fatura é uma tela do faturamento: o menu continua marcando a mesma entrada. */
  if (parseBillingInvoiceRoute(window.location.pathname) !== null) return 'billing'
  if (window.location.pathname === '/billing') return 'billing'
  if (window.location.pathname === '/company-settings') return 'company-settings'
  if (window.location.pathname === '/cte-batches') return 'cte-batch'
  if (parseTripRoute(window.location.pathname) !== null) return 'trip'
  if (window.location.pathname === '/trips') return 'trip'
  if (window.location.pathname === '/cte-profiles') return 'cte-profiles'
  if (window.location.pathname === DRIVER_TRIP_PATH) return 'driver-trip'
  if (window.location.pathname === '/clientes') return 'delivery-clients'
  if (window.location.pathname === '/repasses') return 'extra-charges'
  if (window.location.pathname === '/ressarcimentos') return 'reimbursements'
  if (window.location.pathname === '/resultados') return 'trip-financials'
  if (window.location.pathname === '/contas') return 'expenses'
  if (window.location.pathname === '/contas/resultado') return 'expenses'
  if (window.location.pathname === '/fleet') return 'fleet'
  if (window.location.pathname === '/pendencias') return 'pendencias'
  if (window.location.pathname === '/mdfe-manifests') return 'mdfe-manifest'
  if (window.location.pathname === '/nfse-invoices') return 'nfse-invoice'
  if (window.location.pathname.startsWith('/notificacoes')) return 'notification'
  if (window.location.pathname === '/operations') return 'operations'
  if (window.location.pathname === '/ocorrencias') return 'trip-occurrences'
  /** Spec 183 P1: o detalhe da ocorrência é tela das ocorrências — o menu marca a mesma entrada. */
  if (parseTripOccurrenceRoute(window.location.pathname) !== null) return 'trip-occurrences'
  /** Spec 237: a lista, o registro, o detalhe e a tela do celular são telas do recebimento. */
  if (parseCargoReceivingRoute(window.location.pathname) !== null) return 'cargo-receiving'
  if (window.location.pathname === '/freight') return 'freight'
  if (window.location.pathname === '/orcamento') return 'freight-quote'
  if (window.location.pathname === '/coletas') return 'pickup-requests'
  if (window.location.pathname === '/perguntas-do-portal') return 'portal-questions'
  if (window.location.pathname === '/usuarios') return 'users'
  if (window.location.pathname === '/papeis') return 'access-profiles'

  return undefined
}

function resolveCurrentWorkspaceWithSource(): Readonly<{
  source: WorkspaceSource
  workspace: WorkspaceNavigationItem['key']
}> {
  const fromPath = resolveWorkspaceFromPath()
  if (fromPath !== undefined) return { source: 'path', workspace: fromPath }

  const storedWorkspace = sessionStorage.getItem(WORKSPACE_STORAGE_KEY)
  if (
    storedWorkspace === 'billing' ||
    storedWorkspace === 'cargo-receiving' ||
    storedWorkspace === 'company-settings' ||
    storedWorkspace === 'cte-batch' ||
    storedWorkspace === 'cte-profiles' ||
    storedWorkspace === 'delivery-clients' ||
    storedWorkspace === 'driver-trip' ||
    storedWorkspace === 'extra-charges' ||
    storedWorkspace === 'reimbursements' ||
    storedWorkspace === 'trip-financials' ||
    storedWorkspace === 'expenses' ||
    storedWorkspace === 'fleet' ||
    storedWorkspace === 'mdfe-manifest' ||
    storedWorkspace === 'nfse-invoice' ||
    storedWorkspace === 'notification' ||
    storedWorkspace === 'operations' ||
    storedWorkspace === 'pendencias' ||
    storedWorkspace === 'trip-occurrences' ||
    storedWorkspace === 'freight' ||
    storedWorkspace === 'freight-quote' ||
    storedWorkspace === 'pickup-requests' ||
    storedWorkspace === 'portal-questions' ||
    storedWorkspace === 'trip' ||
    storedWorkspace === 'users' ||
    storedWorkspace === 'access-profiles'
  ) {
    return { source: 'stored', workspace: storedWorkspace }
  }

  return { source: 'default', workspace: 'nfe' }
}

function resolveCurrentWorkspace(): WorkspaceNavigationItem['key'] {
  return resolveCurrentWorkspaceWithSource().workspace
}

/**
 * ⚠️ Cada tela é um `import()` próprio, e não um import estático: sem isto o `index` levava as 25
 * páginas num bundle só e passava do teto de precache do PWA — o build quebrava, e com ele `make
 * check` e todo o smoke. O `react.md` já pedia `React.lazy` + `Suspense` por rota; aqui ele deixou
 * de ser recomendação e virou o que faz a aplicação compilar.
 *
 * As três telas de entrada (primeiro acesso, recuperação de senha e identificação) ficam de fora:
 * elas renderizam **antes** da casca, e adiar o carregamento delas trocaria o custo por um piscar
 * na primeira coisa que o usuário vê.
 */
const AccessProfilesPage = lazy(async () => ({
  default: (await import('./modules/identity/pages/AccessProfiles.page')).AccessProfilesPage,
}))
const BillingInvoiceDetailPage = lazy(async () => ({
  default: (await import('@/modules/billing/pages/BillingInvoiceDetail.page'))
    .BillingInvoiceDetailPage,
}))
const BillingWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/billing/pages/BillingWorkspace.page')).BillingWorkspacePage,
}))
const CargoReceivingPage = lazy(async () => ({
  default: (await import('@/modules/cargo-receiving/pages/CargoReceiving.page')).CargoReceivingPage,
}))
const CompanySettingsPage = lazy(async () => ({
  default: (await import('@/modules/company-settings/pages/CompanySettings.page'))
    .CompanySettingsPage,
}))
const CteBatchWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/cte-batch/pages/CteBatchWorkspace.page')).CteBatchWorkspacePage,
}))
const CteProfilesPage = lazy(async () => ({
  default: (await import('@/modules/cte-profiles/pages/CteProfiles.page')).CteProfilesPage,
}))
const DeliveryClientWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/delivery-clients/pages/DeliveryClientWorkspace.page'))
    .DeliveryClientWorkspacePage,
}))
const DriverTripWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/driver-trip/pages/DriverTripWorkspace.page'))
    .DriverTripWorkspacePage,
}))
const DriverLegacyPendingPage = lazy(async () => ({
  default: (await import('@/modules/driver-trip/pages/DriverLegacyPending.page'))
    .DriverLegacyPendingPage,
}))
const DriverAppInstallPage = lazy(async () => ({
  default: (await import('@/modules/driver-trip/pages/DriverAppInstall.page')).DriverAppInstallPage,
}))
const ExtraChargeWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/extra-charges/pages/ExtraChargeWorkspace.page'))
    .ExtraChargeWorkspacePage,
}))
const OccurrenceReimbursementsWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/extra-charges/pages/OccurrenceReimbursementsWorkspace.page'))
    .OccurrenceReimbursementsWorkspacePage,
}))
const FinancialResultsWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/trip-financials/pages/FinancialResultsWorkspace.page'))
    .FinancialResultsWorkspacePage,
}))
const FleetWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/fleet/pages/FleetWorkspace.page')).FleetWorkspacePage,
}))
const PortalQuestionsPage = lazy(async () => ({
  default: (await import('@/modules/portal-questions/pages/PortalQuestions.page'))
    .PortalQuestionsPage,
}))
const PickupRequestsPage = lazy(async () => ({
  default: (await import('@/modules/pickup-requests/pages/PickupRequests.page')).PickupRequestsPage,
}))
const FreightQuotePage = lazy(async () => ({
  default: (await import('@/modules/freight-quote/pages/FreightQuote.page')).FreightQuotePage,
}))
const FreightWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/freight/pages/FreightWorkspace.page')).FreightWorkspacePage,
}))
const MdfeManifestWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/mdfe-manifest/pages/MdfeManifestWorkspace.page'))
    .MdfeManifestWorkspacePage,
}))
const NfeWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/nfe-workspace/pages/NfeWorkspace.page')).NfeWorkspacePage,
}))
const NfseInvoiceWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/nfse-invoice/pages/NfseInvoiceWorkspace.page'))
    .NfseInvoiceWorkspacePage,
}))
const NotificationSettingsPage = lazy(async () => ({
  default: (await import('@/modules/notification/pages/NotificationSettings.page'))
    .NotificationSettingsPage,
}))
const NotificationWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/notification/pages/NotificationWorkspace.page'))
    .NotificationWorkspacePage,
}))
const OperationsDashboardPage = lazy(async () => ({
  default: (await import('@/modules/operations/pages/OperationsDashboard.page'))
    .OperationsDashboardPage,
}))
const ExpenseResultPage = lazy(async () => ({
  default: (await import('@/modules/expenses/pages/ExpenseResult.page')).ExpenseResultPage,
}))
const ExpensesWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/expenses/pages/ExpensesWorkspace.page')).ExpensesWorkspacePage,
}))
const PendingItemsWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/pending-items/pages/PendingItemsWorkspace.page'))
    .PendingItemsWorkspacePage,
}))
const TripDetailPage = lazy(async () => ({
  default: (await import('@/modules/trip/pages/TripDetail.page')).TripDetailPage,
}))
const TripOccurrenceDetailPage = lazy(async () => ({
  default: (await import('@/modules/trip/pages/TripOccurrenceDetail.page'))
    .TripOccurrenceDetailPage,
}))
const TripOccurrencesWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/trip/pages/TripOccurrencesWorkspace.page'))
    .TripOccurrencesWorkspacePage,
}))
const TripWorkspacePage = lazy(async () => ({
  default: (await import('@/modules/trip/pages/TripWorkspace.page')).TripWorkspacePage,
}))
const UserAdministrationPage = lazy(async () => ({
  default: (await import('@/modules/identity/pages/UserAdministration.page'))
    .UserAdministrationPage,
}))

function resolvePage(
  input: Readonly<{ path: string; search: string; workspace: WorkspaceNavigationItem['key'] }>,
): ReactNode {
  switch (input.workspace) {
    case 'billing': {
      const invoiceId = parseBillingInvoiceRoute(input.path)
      return invoiceId === null ? (
        <BillingWorkspacePage />
      ) : (
        <BillingInvoiceDetailPage invoiceId={invoiceId} />
      )
    }
    case 'cargo-receiving':
      return <CargoReceivingPage path={input.path} />
    case 'company-settings':
      return <CompanySettingsPage />
    case 'cte-batch':
      return <CteBatchWorkspacePage />
    case 'cte-profiles':
      return <CteProfilesPage />
    case 'delivery-clients':
      return <DeliveryClientWorkspacePage />
    case 'driver-trip':
      return <DriverTripWorkspacePage />
    case 'extra-charges':
      return <ExtraChargeWorkspacePage />
    case 'reimbursements':
      return <OccurrenceReimbursementsWorkspacePage />
    case 'trip-financials':
      return <FinancialResultsWorkspacePage />
    case 'expenses':
      return input.path === '/contas/resultado' ? <ExpenseResultPage /> : <ExpensesWorkspacePage />
    case 'fleet':
      return <FleetWorkspacePage />
    case 'mdfe-manifest':
      return (
        <MdfeManifestWorkspacePage originTripId={parseMdfeManifestTripParameter(input.search)} />
      )
    case 'nfse-invoice':
      return <NfseInvoiceWorkspacePage openInvoiceId={parseNfseInvoiceParameter(input.search)} />
    case 'notification':
      return input.path === NOTIFICATION_SETTINGS_HREF ? (
        <NotificationSettingsPage />
      ) : (
        <NotificationWorkspacePage />
      )
    case 'trip': {
      const tripId = parseTripRoute(input.path)
      return tripId === null ? <TripWorkspacePage /> : <TripDetailPage tripId={tripId} />
    }
    case 'operations':
      return <OperationsDashboardPage />
    case 'pendencias':
      return <PendingItemsWorkspacePage />
    case 'trip-occurrences': {
      const occurrenceId = parseTripOccurrenceRoute(input.path)
      return occurrenceId === null ? (
        <TripOccurrencesWorkspacePage />
      ) : (
        <TripOccurrenceDetailPage occurrenceId={occurrenceId} />
      )
    }
    case 'freight':
      return <FreightWorkspacePage />
    case 'freight-quote':
      return <FreightQuotePage />
    case 'pickup-requests':
      return <PickupRequestsPage />
    case 'portal-questions':
      return <PortalQuestionsPage />
    case 'users':
      return <UserAdministrationPage />
    case 'access-profiles':
      return <AccessProfilesPage />
    default:
      return <NfeWorkspacePage />
  }
}

/** O tipo gerado para CSS Module devolve `string | undefined`; o pacote pede classe obrigatória. */

/** O selo avisa se a emissão vale de verdade — o rótulo vem do ambiente da empresa, nunca de literal. */
const FISCAL_ENVIRONMENT_LABELS: Readonly<Record<FiscalEnvironment, string>> = {
  homologation: 'Homologação',
  production: 'Produção',
}

function ApplicationShell(): ReactNode {
  const authMeQuery = useAuthMeQuery()
  const brand = useInstallationBrandView()
  useInstallationDocumentTitle(brand.name)
  const [currentWorkspace, setCurrentWorkspace] = useState(resolveCurrentWorkspace)
  /** O workspace sozinho não distingue a lista do detalhe: a rota completa é quem decide a tela. */
  const [currentPath, setCurrentPath] = useState(() => window.location.pathname)
  /** A viagem de origem do MDF-e viaja na query string, fora do `pathname` que decide o workspace. */
  const [currentSearch, setCurrentSearch] = useState(() => window.location.search)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [pageTransitionPending, setPageTransitionPending] = useState(false)
  const [openGroups, setOpenGroups] = useState<Readonly<Record<NavigationGroup['key'], boolean>>>(
    () => resolveOpenGroups(currentWorkspace),
  )
  const [collapsedGroup, setCollapsedGroup] = useState<NavigationGroup['key'] | null>(null)
  const [sessionExpired, setSessionExpired] = useState(false)

  /** Reautenticar é navegação de página inteira: quem decide a hora é o usuário, não o token. */
  useEffect(() => {
    return getKeycloakAuthProvider().onSessionExpired(() => setSessionExpired(true))
  }, [])

  useEffect(() => {
    function closeWithEscape(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setSidebarOpen(false)
        setOpenGroups(resolveOpenGroups(currentWorkspace))
      }
    }
    window.addEventListener('keydown', closeWithEscape)
    return () => window.removeEventListener('keydown', closeWithEscape)
  }, [currentWorkspace])

  /**
   * Spec 057, RF-6: quem só tem o par do campo não pode cair na tela de NF-e. A troca acontece
   * depois de `auth/me` responder — antes disso não há permissão para consultar. Spec 221, RF-E1:
   * vale para qualquer caminho de entrada, não só a raiz; a conta de campo não abre o painel.
   */
  const permissions = authMeQuery.data?.data.permissions
  const navigationMenu = resolveNavigationMenu({ hasFailed: authMeQuery.isError, permissions })
  useEffect(() => {
    if (permissions === undefined || !isFieldOnlyUser(permissions)) return
    const entryPath = window.location.pathname
    if (entryPath === DRIVER_TRIP_PATH) return

    function enterDriverTrip(): void {
      window.history.replaceState({}, '', DRIVER_TRIP_PATH)
      setCurrentWorkspace('driver-trip')
      setCurrentPath(DRIVER_TRIP_PATH)
    }

    const driverAppUrl = readDriverAppUrl()
    // Sem o interruptor é o `legacy-home` de `resolveDriverAppRedirect`, sem abrir o IndexedDB.
    if (driverAppUrl === undefined) {
      enterDriverTrip()
      return
    }

    /**
     * Revisão LOW: a leitura de `readDriverAppMode` é assíncrona (IndexedDB) — a corrida é quem já
     * navegou para outra tela, ou desmontou este efeito, enquanto ela corria. `cancelled` cobre a
     * desmontagem; a releitura do `pathname` cobre a navegação manual, que continua sendo decisão
     * de quem clicou.
     */
    let cancelled = false

    /**
     * ADR-0075 §6: com o interruptor ligado, o caminho aberto por quem é do campo leva à casa nova. A tela de
     * pendências e a de instalar nascem no boot de `/minha-viagem`, fora do shell — é para lá que
     * a navegação de página inteira leva.
     *
     * Revisão LOW: `import()` dinâmico — quem nunca tem a variável (a maioria, hoje) nunca baixa
     * `driverAppEntry.service`/`driverAppRedirect.service` (IndexedDB, o beacon) no chunk de
     * entrada; eles só chegam depois deste `driverAppUrl !== undefined`.
     */
    void Promise.all([
      import('@/modules/driver-trip/shared/driverAppEntry.service'),
      import('@/modules/driver-trip/shared/driverAppRedirect.service'),
    ]).then(([{ readDriverAppMode }, { isDriverAppUrlOwnOrigin }]) =>
      readDriverAppMode({ driverAppUrl, isFieldOnlyUser: true }).then((mode) => {
        if (cancelled || window.location.pathname !== entryPath) return

        /**
         * Revisão M1: a origem própria em `redirect` viraria um `location.replace` para a página
         * que já está aberta — a rede de segurança é ficar, exatamente como sem o interruptor.
         */
        if (
          mode === 'redirect' &&
          !isDriverAppUrlOwnOrigin({ driverAppUrl, origin: window.location.origin })
        ) {
          window.location.replace(driverAppUrl)
        } else if (mode === 'stay' || mode === 'redirect' || mode === 'legacy-home') {
          enterDriverTrip()
        } else {
          window.location.replace(DRIVER_TRIP_PATH)
        }
      }),
    )

    return () => {
      cancelled = true
    }
  }, [permissions])

  /**
   * Spec 221 RF-C2/C6: quem entrou sem endereço escolhido aterrissa numa tela que pode abrir — o
   * `nfe` fixo exigia `invoices.read`, que quatro papéis não têm. Roda **depois** do efeito da conta
   * de campo e só para quem não é dela: o motorista sai do painel, e não aterrissa em workspace nenhum.
   */
  const roles = authMeQuery.data?.data.roles
  const [landing, setLanding] = useState<LandingDecision | undefined>(undefined)
  /**
   * ⚠️ Aterrissar é decisão de **entrada**, uma vez por montagem — não um derivado do render. A
   * primeira versão recalculava a cada render e tornava NF-e inalcançável para o separador: clicar
   * nela leva a `/`, que não tem mapeamento de caminho e cujo `sessionStorage` é apagado de
   * propósito (`persistWorkspacePreference`), então o render seguinte lia "entrou sem endereço" e a
   * preferência da RF-C6 devolvia a pessoa para `/trips`. O item aparecia no menu e não abria.
   */
  const hasLanded = useRef(false)
  useEffect(() => {
    if (permissions === undefined || roles === undefined) return
    if (isFieldOnlyUser(permissions)) return

    const entry = resolveCurrentWorkspaceWithSource()
    const decision = resolveLandingWorkspace({
      current: entry.workspace,
      hasLanded: hasLanded.current,
      permissions,
      roles,
      source: entry.source,
    })
    hasLanded.current = true
    setLanding(decision)
    if (decision.kind !== 'replace') return

    const target = WORKSPACE_NAVIGATION_ITEMS.find((item) => item.key === decision.workspace)
    if (target === undefined) return
    window.history.replaceState({}, '', target.href)
    /** Sem isto o `popstate` relê o `sessionStorage` e ressuscita a tela que a conta não abre. */
    persistWorkspacePreference(target.key)
    setCurrentWorkspace(target.key)
    setCurrentPath(target.href)
  }, [permissions, roles])

  useEffect(() => {
    function syncLocation(): void {
      setCurrentWorkspace(resolveCurrentWorkspace())
      setCurrentPath(window.location.pathname)
      setCurrentSearch(window.location.search)
    }
    window.addEventListener('popstate', syncLocation)
    return () => window.removeEventListener('popstate', syncLocation)
  }, [])

  function navigateTo(item: WorkspaceNavigationItem): void {
    window.history.pushState({}, '', item.href)
    persistWorkspacePreference(item.key)
    setCurrentWorkspace(item.key)
    setCurrentPath(item.href)
    setCurrentSearch('')
    setPageTransitionPending(true)
    window.setTimeout(() => setPageTransitionPending(false), 180)
  }

  const toggleGroup = (key: NavigationGroup['key']) => {
    setOpenGroups((current) => ({ ...current, [key]: !current[key] }))
  }
  const userProfile = getKeycloakAuthProvider().getProfile()
  /**
   * A foto do cabeçalho vinha do claim `picture` do token, e nunca aparecia por duas razões
   * independentes: o claim aponta para a rota autenticada da foto, e `<img src>` não manda o
   * `Authorization`; e o claim só entra num token novo, então a foto enviada agora só surgiria no
   * próximo login. Buscar os bytes pela API é o mesmo caminho que os diálogos já usam, e ele
   * atualiza assim que o envio termina.
   */
  const [hasCopiedEmail, setHasCopiedEmail] = useState(false)
  const [isWhatsAppPhoneDialogOpen, setIsWhatsAppPhoneDialogOpen] = useState(false)

  /** A área de transferência falha em contexto sem permissão: o ✓ só aparece se o valor foi mesmo. */
  async function copyEmail(email: string | undefined): Promise<void> {
    if (email === undefined) return
    try {
      await navigator.clipboard.writeText(email)
      setHasCopiedEmail(true)
      window.setTimeout(() => setHasCopiedEmail(false), COPY_FEEDBACK_MILLISECONDS)
    } catch {
      setHasCopiedEmail(false)
    }
  }

  const headerPicture = useCompanyUserPicture({
    hasPicture: authMeQuery.data?.data.identity.hasPicture === true,
    userId: authMeQuery.data?.data.identity.userId,
  })
  const fiscalEnvironment = authMeQuery.data?.data.company.fiscalEnvironment ?? null
  const colorTheme = useColorTheme()

  /**
   * Spec 221 RF-C5: conta sem nenhuma área abre a tela de beco, não o shell com a barra vazia. A
   * conta de campo nunca chega aqui — o efeito dela decidiu antes, e `landing` é `undefined` para ela.
   */
  if (landing?.kind === 'no-access') {
    return (
      <NoWorkspaceAccess
        variant={resolveNoWorkspaceAccessVariant({
          driverAppUrl: readDriverAppUrl(),
          permissions: permissions ?? [],
        })}
        onSignOut={() => void getKeycloakAuthProvider().logout()}
      />
    )
  }

  /**
   * Spec 221 RF-E4: a conta de campo não vê a barra do painel **em instante nenhum**. Sem esta
   * guarda ela pintava o escritório enquanto o efeito acima esperava dois `import()` dinâmicos e uma
   * leitura de IndexedDB — centenas de milissegundos num aparelho de rua, em rede móvel.
   */
  if (permissions !== undefined && isFieldOnlyUser(permissions)) return null

  return (
    <>
      <EnvironmentBanner environment={deploymentEnvironment} />
      <div
        className={`application-shell${sidebarOpen ? ' application-shell-sidebar-open' : ' application-shell-sidebar-collapsed'}`}
      >
        <button
          aria-label="Fechar menu"
          className="sidebar-backdrop"
          type="button"
          onClick={() => setSidebarOpen(false)}
        />
        <aside className="application-sidebar" aria-label="Navegação principal">
          <div className="sidebar-brand">
            <Button
              aria-label={sidebarOpen ? 'Recolher menu' : 'Expandir menu'}
              className="sidebar-close-button"
              size="sm"
              title={sidebarOpen ? 'Recolher menu' : 'Expandir menu'}
              variant="ghost"
              onClick={() => {
                setSidebarOpen((current) => !current)
                setCollapsedGroup(null)
                setOpenGroups(resolveOpenGroups(currentWorkspace))
              }}
            >
              <span aria-hidden="true">{sidebarOpen ? '×' : '☰'}</span>
            </Button>
            <span className="sidebar-brand-identity">
              <InstallationBrandMark brand={brand} logoClassName="sidebar-brand-logo" themed />
            </span>
          </div>
          <nav className="sidebar-navigation" aria-label="Módulos">
            {navigationMenu.kind === 'loading' ? (
              <SkeletonGroup className="sidebar-group" label="Carregando menu">
                {Array.from({ length: NAVIGATION_SKELETON_ROW_COUNT }, (_, rowIndex) => (
                  <Skeleton height="var(--touch-target)" key={rowIndex} width="100%" />
                ))}
              </SkeletonGroup>
            ) : (
              navigationMenu.groups.map((group) => (
                <section className="sidebar-group" key={group.key}>
                  <button
                    aria-expanded={
                      sidebarOpen ? openGroups[group.key] : collapsedGroup === group.key
                    }
                    aria-label={group.label}
                    className="sidebar-group-toggle"
                    type="button"
                    onClick={() => {
                      if (!sidebarOpen) {
                        setCollapsedGroup((current) => (current === group.key ? null : group.key))
                        return
                      }
                      toggleGroup(group.key)
                    }}
                  >
                    <Icon
                      className="workspace-nav-icon"
                      name={`workspace-${group.items[0]?.key ?? 'nfe'}`}
                    />
                    <span>{group.label}</span>
                    <span aria-hidden="true">{openGroups[group.key] ? '−' : '+'}</span>
                  </button>
                  {(sidebarOpen ? openGroups[group.key] : collapsedGroup === group.key) && (
                    <div
                      className={`sidebar-group-items${sidebarOpen ? '' : ' sidebar-group-items-flyout'}`}
                    >
                      {group.items.map((item) => (
                        <a
                          aria-label={item.label}
                          className={
                            item.key === currentWorkspace
                              ? 'sidebar-link sidebar-link-active'
                              : 'sidebar-link'
                          }
                          data-tooltip={item.label}
                          href={item.href}
                          key={item.key}
                          title={item.label}
                          onClick={(event) => {
                            event.preventDefault()
                            setCollapsedGroup(null)
                            navigateTo(item)
                          }}
                        >
                          <Icon className="workspace-nav-icon" name={`workspace-${item.key}`} />
                          <span>{item.label}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </section>
              ))
            )}
          </nav>
        </aside>
        <div className="application-main">
          <header className="application-header">
            <Card className="application-header-card">
              <CardHeader className="application-header-copy">
                <Button
                  aria-label="Abrir navegação"
                  className="mobile-sidebar-trigger"
                  size="sm"
                  title="Abrir navegação"
                  variant="ghost"
                  onClick={() => setSidebarOpen(true)}
                >
                  <span aria-hidden="true">☰</span>
                </Button>
              </CardHeader>
              <CardContent className="application-header-context">
                <span>{brand.name}</span>
                {authMeQuery.isLoading ? (
                  <Skeleton height="0.7rem" width="var(--space-16)" />
                ) : null}
                {fiscalEnvironment === null ? null : (
                  <span
                    className="application-fiscal-environment"
                    data-environment={fiscalEnvironment}
                  >
                    {FISCAL_ENVIRONMENT_LABELS[fiscalEnvironment]}
                  </span>
                )}
                <div className="application-user-area" aria-label="Sessão do usuário">
                  <Button
                    aria-label={
                      colorTheme.theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'
                    }
                    className="application-theme-toggle"
                    onClick={colorTheme.toggleTheme}
                    size="sm"
                    title={colorTheme.theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
                    type="button"
                    variant="ghost"
                  >
                    <Icon name={colorTheme.theme === 'dark' ? 'sun' : 'moon'} />
                  </Button>
                  <NotificationBellMenu
                    onViewAll={() =>
                      navigateTo({
                        href: '/notificacoes',
                        key: 'notification',
                        label: 'Notificações',
                      })
                    }
                  />
                  <Tooltip label="WhatsApp">
                    <Button
                      aria-label="WhatsApp"
                      className="application-whatsapp-phone-button"
                      onClick={() => setIsWhatsAppPhoneDialogOpen(true)}
                      size="sm"
                      title="WhatsApp"
                      type="button"
                      variant="ghost"
                    >
                      <Icon name="message" />
                    </Button>
                  </Tooltip>
                  <span className="application-user-avatar" aria-hidden="true">
                    {headerPicture.objectUrl !== null ? (
                      <img
                        className="application-user-photo"
                        src={headerPicture.objectUrl}
                        alt=""
                      />
                    ) : (
                      userProfile.initials
                    )}
                  </span>
                  <span className="application-user-identity">
                    <span className="application-user-name">
                      {authMeQuery.isLoading ? 'Carregando' : userProfile.displayName}
                    </span>
                    {!authMeQuery.isLoading && userProfile.subtitle !== undefined ? (
                      <span className="application-user-subtitle">
                        <span className="application-user-email">{userProfile.subtitle}</span>
                      </span>
                    ) : null}
                  </span>
                  {/* Na fileira de controles, não sob o e-mail: ali ele crescia o cabeçalho em 18px
                    justamente no celular, onde a tela é o recurso escasso. */}
                  {!authMeQuery.isLoading && userProfile.subtitle !== undefined ? (
                    <Button
                      aria-label="Copiar e-mail"
                      className="application-user-copy-email"
                      onClick={() => void copyEmail(userProfile.subtitle)}
                      size="sm"
                      title="Copiar e-mail"
                      type="button"
                      variant="ghost"
                    >
                      <Icon name={hasCopiedEmail ? 'check' : 'copy'} />
                    </Button>
                  ) : null}
                  <Button
                    aria-label="Sair"
                    className="application-logout-button"
                    size="sm"
                    title="Sair"
                    variant="ghost"
                    onClick={() => {
                      void getKeycloakAuthProvider().logout()
                    }}
                  >
                    <span aria-hidden="true">↪</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </header>
          <WhatsAppPhoneDialog
            isOpen={isWhatsAppPhoneDialogOpen}
            onClose={() => setIsWhatsAppPhoneDialogOpen(false)}
          />
          {sessionExpired ? (
            <div className="application-session-banner" role="alert">
              <span>Sua sessão expirou. Entre novamente para continuar de onde parou.</span>
              <Button
                onClick={() => {
                  void getKeycloakAuthProvider().restartAuthentication()
                }}
                size="sm"
                type="button"
              >
                <Icon name="shield" />
                Entrar novamente
              </Button>
            </div>
          ) : null}
          <div className="application-page-transition" aria-busy={pageTransitionPending}>
            {/*
            O mesmo esqueleto serve às duas esperas: a transição entre telas e o `import()` da tela
            que ainda não chegou. Texto solto ou `null` aqui produziria o piscar que
            `docs/frontend/loading.md` proíbe.
          */}
            {pageTransitionPending ? (
              <PageTransitionSkeleton />
            ) : (
              <Suspense fallback={<PageTransitionSkeleton />}>
                {resolvePage({
                  path: currentPath,
                  search: currentSearch,
                  workspace: currentWorkspace,
                })}
              </Suspense>
            )}
          </div>
          <ApplicationFooter />
        </div>
      </div>
    </>
  )
}

function PageTransitionSkeleton(): ReactNode {
  return (
    <main className="page-transition-skeleton" aria-label="Carregando tela">
      <div className="skeleton-block skeleton-eyebrow" />
      <div className="skeleton-block skeleton-title" />
      <div className="skeleton-grid">
        <div className="skeleton-block skeleton-card" />
        <div className="skeleton-block skeleton-card" />
      </div>
    </main>
  )
}

type PublicRouteFrameProps = {
  readonly children: ReactNode
}

/** As telas antes do login não passam pelo `ApplicationShell`, então a faixa de ambiente vem daqui. */
function PublicRouteFrame({ children }: PublicRouteFrameProps): ReactNode {
  return (
    <div className="public-route-frame">
      <EnvironmentBanner environment={deploymentEnvironment} />
      {children}
    </div>
  )
}

function renderDriverAppScreen(screen: ReactNode): void {
  createRoot(applicationRootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <PublicRouteFrame>
          <Suspense fallback={<PageTransitionSkeleton />}>{screen}</Suspense>
        </PublicRouteFrame>
      </QueryClientProvider>
    </StrictMode>,
  )
}

/**
 * ADR-0075 §6: `/minha-viagem` com o interruptor ligado. **Sem a variável, devolve `false` sem ler
 * nada** — nem o IndexedDB — e o boot segue exatamente como sempre.
 *
 * Roda antes e depois da autenticação. Antes, resolve o que não precisa de sessão: a fila vazia vai
 * para a casa nova (ou para a tela de instalar) sem pedir login ao painel. A tela de pendências
 * precisa do token para drenar, então só é montada depois — e a volta do Keycloak cai em
 * `/auth/callback`, que só vira `/minha-viagem` dentro do `initialize`.
 */
async function takeOverDriverEntry(
  input: Readonly<{ isAuthenticated: boolean }>,
): Promise<boolean> {
  if (window.location.pathname !== DRIVER_TRIP_PATH) return false
  const driverAppUrl = readDriverAppUrl()
  if (driverAppUrl === undefined) return false

  /**
   * Revisão LOW: `import()` dinâmico, pelo mesmo motivo do efeito da raiz — quem não tem a
   * variável nunca baixa estes módulos (IndexedDB, o beacon) no chunk de entrada.
   */
  const [{ readDriverAppMode }, { isDriverAppUrlOwnOrigin, sendDriverLegacyBeacon }] =
    await Promise.all([
      import('@/modules/driver-trip/shared/driverAppEntry.service'),
      import('@/modules/driver-trip/shared/driverAppRedirect.service'),
    ])

  // Ainda sem `auth/me`: em `/minha-viagem` é o caminho que diz de quem é a tela, então `false` é neutro.
  const mode = await readDriverAppMode({ driverAppUrl, isFieldOnlyUser: false })
  switch (mode) {
    case 'redirect':
      /**
       * Revisão M1: a origem própria viraria um `location.replace` para a mesma página — a rede de
       * segurança é servir `/minha-viagem` como sem o interruptor, e não fechar o laço.
       */
      if (isDriverAppUrlOwnOrigin({ driverAppUrl, origin: window.location.origin })) return false
      window.location.replace(driverAppUrl)
      return true
    case 'install-screen':
      renderDriverAppScreen(<DriverAppInstallPage driverAppUrl={driverAppUrl} />)
      return true
    case 'pending-screen':
      /**
       * Revisão LOW: o beacon sai **nesta** passada, antes do login — a medida de uso conta quem
       * chegou aqui mesmo se abandonar a tela de login do Keycloak, não só quem termina de entrar.
       */
      sendDriverLegacyBeacon(navigator)
      if (!input.isAuthenticated) return false
      // Recarregar é a "próxima abertura": com a fila vazia, o boot decide entre ir e instalar.
      renderDriverAppScreen(
        <DriverLegacyPendingPage onGoToDriverApp={() => window.location.reload()} />,
      )
      return true
    case 'legacy-home':
    case 'stay':
      return false
  }
}

async function bootstrapApplication(): Promise<void> {
  if (window.location.pathname === '/primeiro-acesso') {
    createRoot(applicationRootElement).render(
      <StrictMode>
        <PublicRouteFrame>
          <FirstAccessPage />
        </PublicRouteFrame>
      </StrictMode>,
    )
    return
  }

  // A tela de login é do Keycloak; a de recuperação é nossa, e precisa abrir sem sessão nenhuma.
  if (window.location.pathname === '/recuperar-senha') {
    createRoot(applicationRootElement).render(
      <StrictMode>
        <PublicRouteFrame>
          <PasswordResetPage />
        </PublicRouteFrame>
      </StrictMode>,
    )
    return
  }

  // O link do convite abre aqui, com o código no fragmento: a conta ainda não tem senha nem sessão
  if (window.location.pathname === '/ativar') {
    createRoot(applicationRootElement).render(
      <StrictMode>
        <PublicRouteFrame>
          <UserActivationPage />
        </PublicRouteFrame>
      </StrictMode>,
    )
    return
  }

  /**
   * Com a etapa de identificação ligada, `initialize` volta sem sessão em vez de redirecionar: a
   * tela pergunta o identificador, resolve o login e só então leva ao provedor. Desligada, ela
   * redireciona antes de renderizar, exatamente como sempre fez.
   */
  if (await takeOverDriverEntry({ isAuthenticated: false })) return

  const isAuthenticated = await initializeKeycloakAuth()
  if (!isAuthenticated) {
    createRoot(applicationRootElement).render(
      <StrictMode>
        <PublicRouteFrame>
          <LoginIdentifierPage />
        </PublicRouteFrame>
      </StrictMode>,
    )
    return
  }
  forgetLoginIdentifier()

  if (await takeOverDriverEntry({ isAuthenticated: true })) return

  createRoot(applicationRootElement).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <NotificationProvider
          client={getNotificationClient()}
          theme={{ rootClassName: NOTIFICATION_THEME_CLASS }}
        >
          <ApplicationShell />
        </NotificationProvider>
      </QueryClientProvider>
    </StrictMode>,
  )
}

void bootstrapApplication()
