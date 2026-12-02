/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useState } from 'react'

import { Input } from '@/components/ui/input'
import { ApplicationFooter } from '@/components/ApplicationFooter.component'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Skeleton } from '@/components/ui/skeleton'

import { resolveThemedLogoUrl } from './colorTheme.service'
import { getClientEnvironment } from './environment.config'
import { readInstallationBrand, type InstallationBrand } from './installationBrand.service'
import {
  mergeInstallationBrand,
  readCachedInstallationBrand,
  writeCachedInstallationBrand,
} from './installationBrandCache.service'
import { useEffectiveColorTheme } from './useEffectiveColorTheme.hook'
import { getKeycloakAuthProvider } from './KeycloakAuthProvider.provider'
import { resolveLoginHint } from './loginHintClient.service'
import styles from './loginIdentifier.module.css'

/**
 * Cópia por valor de `LoginIdentifier.page.tsx` do painel (spec 348 T2c, D19): marca, título, campo
 * com rótulo em cima, botão e rodapé do design system. O provedor encontra alguém por `username` ou
 * pelo campo `email`, e só — documento e telefone ele não sabe procurar. Aqui a pessoa digita o que
 * lembra, nós resolvemos **quem é**, e o provedor recebe o login que ele conhece.
 *
 * A senha é o segundo passo e **não** passa por esta aplicação: ela é digitada na tela do Keycloak
 * (tema `transportada`, o mesmo do painel, claro e escuro), no fluxo de browser com PKCE.
 */
export function LoginIdentifierPage() {
  const [identifier, setIdentifier] = useState('')
  const [isSubmitting, setSubmitting] = useState(false)
  /** A marca da última visita é o primeiro quadro: sem ela, a tela nascia com o produto e trocava. */
  const [brand, setBrand] = useState<InstallationBrand | undefined>(readCachedInstallationBrand)
  /** Instalação sem logotipo configurado, ou API fora do ar: a marca do produto assume. */
  const [hasLogo, setHasLogo] = useState(true)
  const theme = useEffectiveColorTheme()

  useEffect(() => {
    let active = true
    void readInstallationBrand({
      apiUrl: getClientEnvironment().apiBaseUrl,
      fetch: globalThis.fetch.bind(globalThis),
    }).then((fetched) => {
      const resolved = mergeInstallationBrand({ cached: readCachedInstallationBrand(), fetched })
      writeCachedInstallationBrand(resolved)
      if (active) setBrand(resolved)
    })
    return () => {
      active = false
    }
  }, [])

  async function submit(): Promise<void> {
    const typed = identifier.trim()
    if (typed === '' || isSubmitting) return

    setSubmitting(true)
    /**
     * A resolução é conveniência, nunca porteiro: se a API não responder, seguimos com o que a
     * pessoa digitou. Barrar a entrada porque uma consulta de conforto falhou seria trocar um
     * atalho por um bloqueio.
     */
    const loginHint = await resolveLoginHint(typed).catch(() => typed)
    await getKeycloakAuthProvider().loginWith(loginHint)
  }

  return (
    <main className={styles.shell}>
      <form
        className={styles.card}
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <div className={styles.brand}>
          {brand === undefined ? (
            <Skeleton height="4.5rem" width="var(--space-16)" />
          ) : (
            <>
              <img
                alt=""
                aria-hidden="true"
                className={styles.brandMark}
                onError={() => setHasLogo(false)}
                src={
                  hasLogo
                    ? resolveThemedLogoUrl({ logoUrl: brand.logoUrl, theme })
                    : '/icons/icon.svg'
                }
              />
              <strong className={styles.brandName}>{brand.name ?? 'TransportAdA'}</strong>
            </>
          )}
        </div>

        <h1 className={styles.title}>Entrar</h1>
        <p className={styles.intro}>
          Digite seu e-mail, CPF, CNPJ ou telefone cadastrado para continuar.
        </p>

        <label className={styles.field}>
          <span>Identificador</span>
          <Input
            autoComplete="username"
            autoFocus
            onChange={(event) => setIdentifier(event.target.value)}
            type="text"
            value={identifier}
          />
          <span className={styles.hint}>Aceita e-mail, CPF, CNPJ ou telefone cadastrado.</span>
        </label>

        <Button disabled={identifier.trim() === '' || isSubmitting} type="submit">
          <Icon name="send" />
          {isSubmitting ? 'Enviando…' : 'Continuar'}
        </Button>
      </form>

      <ApplicationFooter />
    </main>
  )
}
