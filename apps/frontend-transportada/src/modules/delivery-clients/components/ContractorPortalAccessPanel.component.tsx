/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState, type FormEvent, type JSX } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { formatPhone, formatStoredPhone, PHONE_MASK_LENGTH } from '@/modules/shared/phone.service'

import { useContractorPortalAccess } from '../hooks/useContractorPortalAccess.hook'
import {
  EMPTY_PORTAL_ACCESS_DRAFT,
  type PortalAccessAccount,
  type PortalAccessDraft,
} from '../shared/contractorPortalAccess.types'
import {
  buildPortalAccessInvite,
  validatePortalAccessDraft,
} from '../shared/contractorPortalAccess.validation'
import styles from '../styles/deliveryClients.module.css'

type ContractorPortalAccessPanelProps = Readonly<{
  contractorId: string
  /** D21 (T4b): a chave da contratante. Sem ela, nenhuma conta conversa, marcada ou não. */
  conversationEnabled: boolean
  /** Spec 354 RF-B6: a aba Coletas aparece no portal desta contratante. */
  pickupsEnabled: boolean
}>

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' })

/** Os códigos que a tela sabe explicar; o resto sai com o código, como nos painéis vizinhos. */
const KNOWN_ERROR_CODES = new Set([
  'COMPANY_USER_CONTACT_TAKEN',
  'CONTRACTOR_PORTAL_BINDING_NOT_FOUND',
  'FORBIDDEN',
  'REQUEST_FAILED',
])

function toErrorCode(error: unknown): string | undefined {
  return error instanceof Error ? error.message : undefined
}

function ErrorMessage({ error }: Readonly<{ error: unknown }>): JSX.Element | null {
  const { t } = useTranslation('contractorDirectory')
  const code = toErrorCode(error)
  if (code === undefined) return null
  return (
    <p className={styles.error} role="alert">
      {KNOWN_ERROR_CODES.has(code)
        ? t(`portalAccess.errors.${code}`)
        : t('portalAccess.errors.generic', { code })}
    </p>
  )
}

function StatusBadge({ account }: Readonly<{ account: PortalAccessAccount }>): JSX.Element {
  const { t } = useTranslation('contractorDirectory')
  if (account.status === 'active') {
    return <Badge variant="success">{t('portalAccess.status.active')}</Badge>
  }
  if (account.status === 'suspended') {
    return <Badge variant="secondary">{t('portalAccess.status.suspended')}</Badge>
  }
  return <Badge variant="warning">{t('portalAccess.status.invited')}</Badge>
}

function AccountCard({
  account,
  contractorConversationEnabled,
  isBusy,
  onRemove,
  onResend,
  onToggleConversation,
}: Readonly<{
  account: PortalAccessAccount
  contractorConversationEnabled: boolean
  isBusy: boolean
  onRemove: () => void
  onResend: () => void
  onToggleConversation: (enabled: boolean) => void
}>): JSX.Element {
  const { t } = useTranslation('contractorDirectory')
  const [isConfirmingRemoval, setConfirmingRemoval] = useState(false)
  const phone = formatStoredPhone(account.phone)

  return (
    <li className={styles.contactCard}>
      <div className={styles.contactCardHeader}>
        <p className={styles.contactName}>{account.name === '' ? account.email : account.name}</p>
        <StatusBadge account={account} />
      </div>
      <dl className={styles.contactFacts}>
        <div>
          <dt>{t('portalAccess.emailLabel')}</dt>
          <dd>{account.email}</dd>
        </div>
        <div>
          <dt>{t('portalAccess.phoneLabel')}</dt>
          <dd>{phone === '' ? t('portalAccess.noPhone') : phone}</dd>
        </div>
        {account.status === 'invited' && account.invitationExpiresAt !== null ? (
          <div>
            <dt>{t('portalAccess.invitationExpiresLabel')}</dt>
            <dd>{dateFormatter.format(new Date(account.invitationExpiresAt))}</dd>
          </div>
        ) : null}
      </dl>
      <Checkbox
        checked={account.conversationEnabled}
        disabled={isBusy}
        label={t('portalAccess.accountConversationLabel')}
        onChange={onToggleConversation}
      />
      {account.conversationEnabled && !contractorConversationEnabled ? (
        <p className={styles.hint}>{t('portalAccess.accountConversationBlocked')}</p>
      ) : null}
      <div className={styles.contactActions}>
        {isConfirmingRemoval ? (
          <>
            <p className={styles.hint}>
              {t('portalAccess.removeQuestion', {
                name: account.name === '' ? account.email : account.name,
              })}
            </p>
            <Button
              disabled={isBusy}
              onClick={onRemove}
              size="sm"
              type="button"
              variant="secondary"
            >
              <Icon name="trash" />
              {t('portalAccess.removeConfirm')}
            </Button>
            <Button
              disabled={isBusy}
              onClick={() => setConfirmingRemoval(false)}
              size="sm"
              type="button"
              variant="ghost"
            >
              {t('portalAccess.cancel')}
            </Button>
          </>
        ) : (
          <>
            {account.status === 'invited' ? (
              <Button
                disabled={isBusy}
                onClick={onResend}
                size="sm"
                type="button"
                variant="secondary"
              >
                <Icon name="send" />
                {t('portalAccess.resend')}
              </Button>
            ) : null}
            <Button
              disabled={isBusy}
              onClick={() => setConfirmingRemoval(true)}
              size="sm"
              type="button"
              variant="ghost"
            >
              <Icon name="trash" />
              {t('portalAccess.remove')}
            </Button>
          </>
        )}
      </div>
    </li>
  )
}

function InviteForm({
  error,
  isBusy,
  onSubmit,
}: Readonly<{
  error: unknown
  isBusy: boolean
  onSubmit: (draft: PortalAccessDraft, reset: () => void) => void
}>): JSX.Element {
  const { t } = useTranslation('contractorDirectory')
  const [draft, setDraft] = useState<PortalAccessDraft>(EMPTY_PORTAL_ACCESS_DRAFT)
  const [submitted, setSubmitted] = useState(false)
  const errors = submitted ? validatePortalAccessDraft(draft) : {}

  function update(changes: Partial<PortalAccessDraft>): void {
    setDraft((current) => ({ ...current, ...changes }))
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    setSubmitted(true)
    if (buildPortalAccessInvite(draft) === undefined) return
    onSubmit(draft, () => {
      setDraft(EMPTY_PORTAL_ACCESS_DRAFT)
      setSubmitted(false)
    })
  }

  return (
    <form
      aria-labelledby="portal-access-invite-title"
      className={styles.contactForm}
      noValidate
      onSubmit={handleSubmit}
    >
      <h3 id="portal-access-invite-title">{t('portalAccess.inviteTitle')}</h3>
      <p className={styles.hint}>{t('portalAccess.inviteHint')}</p>
      <div className={styles.contactFields}>
        <label className={styles.field}>
          <span>{t('portalAccess.nameLabel')}</span>
          <input
            aria-invalid={errors.name !== undefined}
            autoComplete="off"
            disabled={isBusy}
            onChange={(event) => update({ name: event.target.value })}
            placeholder={t('portalAccess.namePlaceholder')}
            value={draft.name}
          />
          {errors.name === undefined ? null : (
            <p className={styles.error} role="alert">
              {t(`portalAccess.draftErrors.${errors.name}`)}
            </p>
          )}
        </label>
        <label className={styles.field}>
          <span>{t('portalAccess.emailLabel')}</span>
          <input
            aria-invalid={errors.email !== undefined}
            autoComplete="off"
            disabled={isBusy}
            onChange={(event) => update({ email: event.target.value })}
            placeholder={t('portalAccess.emailPlaceholder')}
            type="email"
            value={draft.email}
          />
          {errors.email === undefined ? null : (
            <p className={styles.error} role="alert">
              {t(`portalAccess.draftErrors.${errors.email}`)}
            </p>
          )}
        </label>
        <label className={styles.field}>
          <span>{t('portalAccess.whatsappLabel')}</span>
          <input
            aria-invalid={errors.phone !== undefined}
            autoComplete="tel"
            disabled={isBusy}
            inputMode="tel"
            maxLength={PHONE_MASK_LENGTH}
            onChange={(event) => update({ phone: formatPhone(event.target.value) })}
            placeholder={t('portalAccess.phonePlaceholder')}
            type="tel"
            value={draft.phone}
          />
          {errors.phone === undefined ? null : (
            <p className={styles.error} role="alert">
              {t(`portalAccess.draftErrors.${errors.phone}`)}
            </p>
          )}
        </label>
      </div>
      <Checkbox
        checked={draft.conversationEnabled}
        disabled={isBusy}
        label={t('portalAccess.accountConversationLabel')}
        onChange={(checked) => update({ conversationEnabled: checked })}
      />
      <div className={styles.contactActions}>
        <Button disabled={isBusy} type="submit">
          <Icon name="send" />
          {t('portalAccess.invite')}
        </Button>
      </div>
      <ErrorMessage error={error} />
    </form>
  )
}

/**
 * Spec 348 T9 (D25): quem desta contratante entra no portal. Lista as contas amarradas a ela, dá
 * acesso (convite por e-mail com o papel `contractor` e o vínculo numa chamada), reenvia o convite,
 * remove o vínculo e liga a conversa e o tratamento de ocorrências (D21): a chave da contratante e,
 * dentro dela, cada conta. Tudo exige `users.manage`, como a tela de usuários.
 *
 * Mesmo molde dos contatos da contratante logo acima na ficha: cartões, rótulo em cima do campo e
 * os botões do design system.
 */
export function ContractorPortalAccessPanel({
  contractorId,
  conversationEnabled,
  pickupsEnabled,
}: ContractorPortalAccessPanelProps): JSX.Element {
  const { t } = useTranslation('contractorDirectory')
  const access = useContractorPortalAccess(contractorId)
  const [invitedEmail, setInvitedEmail] = useState<string | undefined>(undefined)
  const [resentUserId, setResentUserId] = useState<string | undefined>(undefined)
  const contractorConversation = access.contractorConversationMutation.data ?? conversationEnabled
  const contractorPickups = access.contractorPickupsMutation.data ?? pickupsEnabled
  const isBusy =
    access.inviteMutation.isPending ||
    access.removeMutation.isPending ||
    access.resendMutation.isPending ||
    access.accountConversationMutation.isPending ||
    access.contractorConversationMutation.isPending ||
    access.contractorPickupsMutation.isPending
  const accounts = access.accountsQuery.data ?? []
  const listError =
    access.removeMutation.error ??
    access.resendMutation.error ??
    access.accountConversationMutation.error ??
    access.contractorConversationMutation.error ??
    access.contractorPickupsMutation.error

  return (
    <section aria-labelledby="portal-access-title" className={styles.form}>
      <h2 id="portal-access-title">{t('portalAccess.title')}</h2>
      <p className={styles.hint}>{t('portalAccess.hint')}</p>

      <Checkbox
        checked={contractorConversation}
        disabled={isBusy}
        label={t('portalAccess.contractorConversationLabel')}
        onChange={(checked) => access.contractorConversationMutation.mutate(checked)}
      />
      <p className={styles.hint}>
        {contractorConversation
          ? t('portalAccess.contractorConversationOn')
          : t('portalAccess.contractorConversationOff')}
      </p>

      <Checkbox
        checked={contractorPickups}
        disabled={isBusy}
        label={t('portalAccess.contractorPickupsLabel')}
        onChange={(checked) => access.contractorPickupsMutation.mutate(checked)}
      />
      <p className={styles.hint}>
        {contractorPickups
          ? t('portalAccess.contractorPickupsOn')
          : t('portalAccess.contractorPickupsOff')}
      </p>

      {access.accountsQuery.isPending ? (
        <SkeletonGroup label={t('portalAccess.loading')}>
          <Skeleton height="7rem" width="100%" />
          <Skeleton height="7rem" width="100%" />
        </SkeletonGroup>
      ) : access.accountsQuery.isError ? (
        <ErrorMessage error={access.accountsQuery.error} />
      ) : (
        <ul aria-label={t('portalAccess.listLabel')} className={styles.contactList}>
          {accounts.map((account) => (
            <AccountCard
              account={account}
              contractorConversationEnabled={contractorConversation}
              isBusy={isBusy}
              key={account.membershipId}
              onRemove={() => access.removeMutation.mutate(account.membershipId)}
              onResend={() =>
                access.resendMutation.mutate(account.userId, {
                  onSuccess: () => setResentUserId(account.userId),
                })
              }
              onToggleConversation={(enabled) =>
                access.accountConversationMutation.mutate({
                  enabled,
                  membershipId: account.membershipId,
                })
              }
            />
          ))}
          {accounts.length === 0 ? (
            <li className={styles.hint}>{t('portalAccess.empty')}</li>
          ) : null}
        </ul>
      )}

      {resentUserId === undefined ? null : (
        <p className={styles.hint} role="status">
          {t('portalAccess.resent', {
            name: accounts.find((account) => account.userId === resentUserId)?.name ?? '',
          })}
        </p>
      )}
      <ErrorMessage error={listError} />

      <InviteForm
        error={access.inviteMutation.error}
        isBusy={isBusy}
        onSubmit={(draft, reset) => {
          const body = buildPortalAccessInvite(draft)
          if (body === undefined) return
          access.inviteMutation.mutate(body, {
            onSuccess: () => {
              setInvitedEmail(body.email)
              reset()
            },
          })
        }}
      />
      {invitedEmail === undefined ? null : (
        <p className={styles.hint} role="status">
          {t('portalAccess.invited', { email: invitedEmail })}
        </p>
      )}
    </section>
  )
}
