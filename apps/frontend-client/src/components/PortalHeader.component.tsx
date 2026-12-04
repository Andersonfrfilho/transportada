/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { ReactNode } from 'react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import type { DeliveryStatusFilter } from '@/modules/deliveries/shared/deliveryList.service'
import { resolveThemedLogoUrl } from '@/modules/shared/colorTheme.service'
import { useEffectiveColorTheme } from '@/modules/shared/useEffectiveColorTheme.hook'
import { useInstallationBrand } from '@/modules/shared/useInstallationBrand.hook'

export type PortalTab =
  | 'charges'
  | 'deliveries'
  | 'occurrences'
  | 'pickups'
  | 'profile'
  | 'recommendations'
  | 'summary'

/**
 * Destino de uma navegação entre abas; `accessKey` abre o detalhe daquela nota na aba Entregas e
 * `status`/`search` abrem a lista já filtrada (cartão "ver todas" do assistente).
 */
export type PortalTarget = Readonly<{
  accessKey?: string
  /** Abre a aba Ocorrências só com este tipo (clique no tipo, no resumo). */
  occurrenceType?: string
  search?: string
  status?: DeliveryStatusFilter
  tab: PortalTab
}>

const TABS: readonly { id: PortalTab; label: string }[] = [
  { id: 'summary', label: 'Resumo' },
  { id: 'deliveries', label: 'Entregas' },
  { id: 'occurrences', label: 'Ocorrências' },
  { id: 'charges', label: 'Repasses' },
  { id: 'pickups', label: 'Coletas' },
  { id: 'recommendations', label: 'Recomendações' },
]

type PortalHeaderProps = Readonly<{
  /** Ações extras da conta (assistente), à esquerda das fixas; ausente quando a empresa não ligou. */
  accountExtras?: ReactNode
  /** Abas sem conteúdo para este cliente (sem repasse, sem coleta): não aparecem. */
  hiddenTabs: ReadonlySet<PortalTab>
  isDark: boolean
  onLogout: () => void
  onSelect: (tab: PortalTab) => void
  onToggleTheme: () => void
  tab: PortalTab
}>

/** Topo do portal: marca da transportadora, abas em linha e as ações da conta à direita. */
export function PortalHeader({
  accountExtras,
  hiddenTabs,
  isDark,
  onLogout,
  onSelect,
  onToggleTheme,
  tab,
}: PortalHeaderProps) {
  const brand = useInstallationBrand()
  const theme = useEffectiveColorTheme()
  const [hasLogo, setHasLogo] = useState(true)
  const themeLabel = isDark ? 'Usar tema claro' : 'Usar tema escuro'

  return (
    <header className="portal-header">
      <div className="portal-header__bar">
        <div className="portal-header__brand">
          {brand !== undefined && hasLogo && (
            <img
              alt=""
              aria-hidden="true"
              className="portal-header__logo"
              onError={() => setHasLogo(false)}
              src={resolveThemedLogoUrl({ logoUrl: brand.logoUrl, theme })}
            />
          )}
          <span className="portal-header__name">{brand?.name ?? 'TransportAdA'}</span>
        </div>
        <div className="portal-header__account">
          {accountExtras}
          <Button
            aria-label={themeLabel}
            onClick={onToggleTheme}
            size="sm"
            title={themeLabel}
            type="button"
            variant="ghost"
          >
            <Icon name={isDark ? 'sun' : 'moon'} />
          </Button>
          <Button
            aria-current={tab === 'profile' ? 'page' : undefined}
            onClick={() => onSelect('profile')}
            size="sm"
            type="button"
            variant="ghost"
          >
            Meu perfil
          </Button>
          <Button onClick={onLogout} size="sm" type="button" variant="ghost">
            Sair
          </Button>
        </div>
      </div>
      <nav aria-label="Seções do portal" className="portal-header__tabs">
        {TABS.filter((item) => !hiddenTabs.has(item.id)).map((item) => (
          <button
            aria-current={tab === item.id ? 'page' : undefined}
            className="portal-tab"
            key={item.id}
            onClick={() => onSelect(item.id)}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </nav>
    </header>
  )
}
