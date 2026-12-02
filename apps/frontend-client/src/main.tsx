/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { ReactNode } from 'react'
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { EnvironmentBanner } from '@/components/EnvironmentBanner.component'
import { ChargeBatchListPage } from '@/modules/charges/ChargeBatchList.page'
import { DeliveryListPage } from '@/modules/deliveries/DeliveryList.page'
import { ReportsPage } from '@/modules/reports/Reports.page'
import { DEFAULT_PERIOD } from '@/modules/shared/deliveryPeriod.service'
import type { DeliveryPeriod } from '@/modules/shared/deliveryPeriod.service'
import { SummaryPage } from '@/modules/reports/Summary.page'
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
import { initErrorTracking } from '@/modules/shared/errorTracking.service'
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

type Tab = 'charges' | 'deliveries' | 'occurrences' | 'pickups' | 'profile' | 'reports' | 'summary'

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

function App() {
  const [tab, setTab] = useState<Tab>('summary')
  const [period, setPeriod] = useState<DeliveryPeriod>(DEFAULT_PERIOD)
  const colorTheme = useColorTheme()
  const client = createPortalClient({
    apiUrl: getClientEnvironment().apiBaseUrl,
    fetch: (input, init) => fetch(input, init),
    getAccessToken: () => getKeycloakAuthProvider().getAccessToken(),
  })

  return (
    <QueryClientProvider client={queryClient}>
      <PageFrame>
        <main>
          <div className="page">
            <nav className="nav">
              <Button
                aria-current={tab === 'summary' ? 'page' : undefined}
                onClick={() => setTab('summary')}
                size="sm"
                type="button"
                variant={tab === 'summary' ? 'default' : 'secondary'}
              >
                Resumo
              </Button>
              <Button
                aria-current={tab === 'deliveries' ? 'page' : undefined}
                onClick={() => setTab('deliveries')}
                size="sm"
                type="button"
                variant={tab === 'deliveries' ? 'default' : 'secondary'}
              >
                Entregas
              </Button>
              <Button
                aria-current={tab === 'charges' ? 'page' : undefined}
                onClick={() => setTab('charges')}
                size="sm"
                type="button"
                variant={tab === 'charges' ? 'default' : 'secondary'}
              >
                Repasses
              </Button>
              <Button
                aria-current={tab === 'occurrences' ? 'page' : undefined}
                onClick={() => setTab('occurrences')}
                size="sm"
                type="button"
                variant={tab === 'occurrences' ? 'default' : 'secondary'}
              >
                Ocorrências
              </Button>
              <Button
                aria-current={tab === 'reports' ? 'page' : undefined}
                onClick={() => setTab('reports')}
                size="sm"
                type="button"
                variant={tab === 'reports' ? 'default' : 'secondary'}
              >
                Relatórios
              </Button>
              <Button
                aria-current={tab === 'pickups' ? 'page' : undefined}
                onClick={() => setTab('pickups')}
                size="sm"
                type="button"
                variant={tab === 'pickups' ? 'default' : 'secondary'}
              >
                Coletas
              </Button>
              <span className="nav__logout">
                <Button
                  aria-label={colorTheme.theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
                  onClick={colorTheme.toggleTheme}
                  size="sm"
                  title={colorTheme.theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
                  type="button"
                  variant="ghost"
                >
                  <Icon name={colorTheme.theme === 'dark' ? 'sun' : 'moon'} />
                </Button>
                <Button
                  aria-current={tab === 'profile' ? 'page' : undefined}
                  onClick={() => setTab('profile')}
                  size="sm"
                  type="button"
                  variant={tab === 'profile' ? 'default' : 'secondary'}
                >
                  <Icon name="organization" />
                  Meu perfil
                </Button>
                <Button
                  onClick={() => void getKeycloakAuthProvider().logout()}
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  <Icon name="logout" />
                  Sair
                </Button>
              </span>
            </nav>
          </div>
          {tab === 'summary' && (
            <SummaryPage
              client={client}
              onOpen={setTab}
              onPeriodChange={setPeriod}
              period={period}
            />
          )}
          {tab === 'profile' && <ProfilePage client={client} />}
          {tab === 'reports' && <ReportsPage client={client} />}
          {tab === 'deliveries' && (
            <DeliveryListPage client={client} onPeriodChange={setPeriod} period={period} />
          )}
          {tab === 'charges' && <ChargeBatchListPage client={client} />}
          {tab === 'occurrences' && <OccurrenceListPage client={client} />}
          {tab === 'pickups' && (
            <PickupRequestListPage
              client={client}
              today={new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })}
            />
          )}
        </main>
      </PageFrame>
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
