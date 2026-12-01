/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'

import { Input } from '@/components/ui/input'
import { ApplicationFooter } from '@/components/ApplicationFooter.component'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'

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
          <img alt="" aria-hidden="true" className={styles.brandMark} src="/icons/icon.svg" />
          <strong className={styles.brandName}>TransportAdA</strong>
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
