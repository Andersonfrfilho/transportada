/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useLayoutEffect, useRef, type ReactNode } from 'react'

import type { DeploymentEnvironment } from '@/modules/shared/deploymentEnvironment.service'

type EnvironmentBannerProps = {
  environment: DeploymentEnvironment
}

const ENVIRONMENT_BANNER_LABELS: Readonly<Record<DeploymentEnvironment, string>> = {
  local: 'Ambiente de desenvolvimento — os dados daqui não valem como registro fiscal.',
  production: '',
  staging: 'Ambiente de homologação (staging) — os dados daqui não valem como registro fiscal.',
}

const BANNER_HEIGHT_PROPERTY = '--environment-banner-height'

export function EnvironmentBanner({ environment }: EnvironmentBannerProps): ReactNode {
  const bannerReference = useRef<HTMLDivElement>(null)
  const isVisible = environment !== 'production'

  // A faixa fixa no topo empurra a barra lateral, que também é fixa: a altura real (o texto quebra no celular) vai para o CSS.
  useLayoutEffect(() => {
    const banner = bannerReference.current
    if (banner === null) return undefined
    const root = document.documentElement
    const publishHeight = (): void => {
      root.style.setProperty(BANNER_HEIGHT_PROPERTY, `${banner.offsetHeight}px`)
    }
    publishHeight()
    const observer = new ResizeObserver(publishHeight)
    observer.observe(banner)
    return () => {
      observer.disconnect()
      root.style.removeProperty(BANNER_HEIGHT_PROPERTY)
    }
  }, [isVisible])

  if (!isVisible) {
    return null
  }

  return (
    <div
      ref={bannerReference}
      className="application-environment-banner"
      data-environment={environment}
      role="status"
      aria-live="polite"
    >
      <span aria-hidden="true">🚧</span>
      <span>{ENVIRONMENT_BANNER_LABELS[environment]}</span>
    </div>
  )
}
