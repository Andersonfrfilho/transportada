/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { ReactNode } from 'react'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { registerSW } from 'virtual:pwa-register'

import { EnvironmentBanner } from '@/components/EnvironmentBanner.component'
import { ChargeBatchListPage } from '@/modules/charges/ChargeBatchList.page'
import { DeliveryListPage } from '@/modules/deliveries/DeliveryList.page'
import { DEFAULT_PERIOD } from '@/modules/shared/deliveryPeriod.service'
import type { DeliveryPeriod } from '@/modules/shared/deliveryPeriod.service'
import { SummaryPage } from '@/modules/reports/Summary.page'
import { PortalHeader } from '@/components/PortalHeader.component'
import type { PortalTab, PortalTarget } from '@/components/PortalHeader.component'
import { PickupRequestListPage } from '@/modules/pickup-requests/PickupRequestList.page'
import { ProfilePage } from '@/modules/profile/Profile.page'
import { OccurrenceListPage } from '@/modules/occurrences/OccurrenceList.page'
import { useColorTheme } from '@/modules/shared/useColorTheme.hook'
import { getDeploymentEnvironment } from '@/modules/shared/deploymentEnvironment.service'
import { applyEnvironmentBadge } from '@/modules/shared/environmentBadge.service'
import { getClientEnvironment } from '@/modules/shared/environment.config'
import {
  getKeycloakAuthProvider,
  initializeKeycloakAuth,
} from '@/modules/shared/KeycloakAuthProvider.provider'
import { LoginIdentifierPage } from '@/modules/shared/LoginIdentifier.page'
import { createPortalClient } from '@/modules/shared/portalClient.service'
import { ProofExportQueueProvider } from '@/modules/shared/ProofExportQueue.context'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { useChargeBatches } from '@/modules/deliveries/queries/portal.query'
import { AssistantLauncher } from '@/modules/assistant/AssistantLauncher.component'
import { RecommendationsPage } from '@/modules/recommendations/Recommendations.page'
import { usePortalFeatures } from '@/modules/recommendations/queries/recommendation.query'
import { computeHiddenPortalTabs } from '@/modules/shared/hiddenPortalTabs.policy'
import { scheduleUpdateChecks } from '@/modules/shared/appUpdate.service'
import { initErrorTracking } from '@/modules/shared/errorTracking.service'
import { readPortalSession, writePortalSession } from '@/modules/shared/portalSession.service'
import '@/styles/index.css'

void initErrorTracking()

/**
 * `retry: false` e `staleTime` de 30s, como no painel: entrega é estado que muda, e repetir sozinho
 * uma requisição recusada por permissão só multiplica 403 no log.
 */
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
})

const deploymentEnvironment = getDeploymentEnvironment()

applyEnvironmentBadge({ document, environment: deploymentEnvironment })

/** `autoUpdate`: a versão nova assume sozinha e o módulo do plugin recarrega a aba uma vez; aqui a aba só pergunta. */
registerSW({
  immediate: true,
  onRegisteredSW: (_url, registration) => {
    if (registration === undefined) return
    scheduleUpdateChecks(registration, {
      addVisibilityListener: (listener) => document.addEventListener('visibilitychange', listener),
      isOnline: () => navigator.onLine,
      isVisible: () => document.visibilityState === 'visible',
      setInterval: (handler, milliseconds) => window.setInterval(handler, milliseconds),
    })
  },
})

type Tab = PortalTab

type PageFrameProps = Readonly<{ children: ReactNode }>

/** A faixa de ambiente vai no topo de toda página — com sessão ou não. */
function PageFrame({ children }: PageFrameProps): ReactNode {
  return (
    <>
      <EnvironmentBanner environment={deploymentEnvironment} />
      {children}
    </>
  )
}

/** Repasses só aparecem para quem tem algum; Recomendações e Coletas, só com a chave ligada pela transportadora. */
function useHiddenTabs(client: PortalClient): ReadonlySet<Tab> {
  const charges = useChargeBatches(client)
  const features = usePortalFeatures(client)

  return computeHiddenPortalTabs({
    chargeBatchCount: charges.data?.length,
    features: features.data,
  })
}

function PortalApp({ client }: Readonly<{ client: PortalClient }>) {
  const [storedSession] = useState(() => readPortalSession(window.sessionStorage))
  const [target, setTarget] = useState<PortalTarget>({ tab: storedSession?.tab ?? 'summary' })
  const [period, setPeriod] = useState<DeliveryPeriod>(storedSession?.period ?? DEFAULT_PERIOD)
  const colorTheme = useColorTheme()
  const hiddenTabs = useHiddenTabs(client)
  const features = usePortalFeatures(client)
  const tab = hiddenTabs.has(target.tab) ? 'summary' : target.tab

  useEffect(() => {
    writePortalSession(window.sessionStorage, { period, tab: target.tab })
  }, [period, target.tab])

  return (
    <PageFrame>
      <main>
        <PortalHeader
          accountExtras={
            features.data?.assistantEnabled === true ? (
              <AssistantLauncher client={client} onOpen={setTarget} />
            ) : undefined
          }
          hiddenTabs={hiddenTabs}
          isDark={colorTheme.theme === 'dark'}
          onLogout={() => void getKeycloakAuthProvider().logout()}
          onSelect={(selected) => setTarget({ tab: selected })}
          onToggleTheme={colorTheme.toggleTheme}
          tab={tab}
        />
        {tab === 'summary' && (
          <SummaryPage
            client={client}
            onOpen={setTarget}
            onPeriodChange={setPeriod}
            period={period}
          />
        )}
        {tab === 'profile' && <ProfilePage client={client} />}
        {tab === 'deliveries' && (
          <DeliveryListPage
            client={client}
            initialAccessKey={target.accessKey ?? null}
            initialSearch={target.search ?? ''}
            initialStatus={target.status ?? 'all'}
            key={`${target.status ?? ''}|${target.search ?? ''}`}
            onPeriodChange={setPeriod}
            onTargetConsumed={() => setTarget({ tab: 'deliveries' })}
            period={period}
          />
        )}
        {tab === 'charges' && <ChargeBatchListPage client={client} />}
        {tab === 'occurrences' && (
          <OccurrenceListPage
            client={client}
            onClearTypeFilter={() => setTarget({ tab: 'occurrences' })}
            period={period}
            typeFilter={target.occurrenceType ?? null}
          />
        )}
        {tab === 'recommendations' && features.data !== undefined && (
          <RecommendationsPage
            client={client}
            features={features.data}
            onPeriodChange={setPeriod}
            period={period}
          />
        )}
        {tab === 'pickups' && (
          <PickupRequestListPage
            client={client}
            today={new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })}
          />
        )}
      </main>
    </PageFrame>
  )
}

function App() {
  const client = createPortalClient({
    apiUrl: getClientEnvironment().apiBaseUrl,
    fetch: (input, init) => fetch(input, init),
    getAccessToken: () => getKeycloakAuthProvider().getAccessToken(),
  })

  return (
    <QueryClientProvider client={queryClient}>
      <ProofExportQueueProvider client={client}>
        <PortalApp client={client} />
      </ProofExportQueueProvider>
    </QueryClientProvider>
  )
}

/**
 * A autenticação acontece **antes** de a árvore montar, como no painel: sem token não há o que
 * pedir, e montar a tela primeiro produziria um piscar de "sem entregas" antes do redirect.
 *
 * Com a etapa de identificação ligada, `initializeKeycloakAuth` volta sem sessão em vez de
 * redirecionar: a tela pergunta o identificador, resolve o login e só então leva ao provedor.
 * Desligada, ela redireciona antes de renderizar, exatamente como sempre fez.
 */
async function start(): Promise<void> {
  const container = document.getElementById('root')
  if (container === null) throw new Error('CLIENT_ROOT_ELEMENT_MISSING')

  const isAuthenticated = await initializeKeycloakAuth()
  if (!isAuthenticated) {
    createRoot(container).render(
      <StrictMode>
        <PageFrame>
          <LoginIdentifierPage />
        </PageFrame>
      </StrictMode>,
    )
    return
  }

  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void start()
