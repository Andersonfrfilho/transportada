/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useId, useState, type JSX } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Select } from '@/components/ui/select'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { useModalDialog } from '@/modules/shared/useModalDialog.hook'

import { useNfseProviderQuery, useSaveNfseProviderMutation } from '../hooks/useNfseProvider.hook'
import {
  NFSE_PROVIDERS,
  resolveNfseProviderBlockers,
  type NfseProvider,
  type NfseProviderSettings,
} from '../shared/nfseProvider.service'
import {
  NFSE_PROVIDER_FAILURE,
  NfseProviderRequestError,
} from '../shared/nfseProviderClient.service'
import dialogStyles from '../styles/nfseInvoice.module.css'
import styles from '../styles/nfseSettings.module.css'

type NfseProviderPanelProps = Readonly<{
  /** `settings.manage`: sem ela a seção não aparece e a consulta não sobe (a API recusaria). */
  canManage: boolean
}>

function failureOf(error: unknown) {
  return error instanceof NfseProviderRequestError ? error.failure : NFSE_PROVIDER_FAILURE.FAILED
}

function formatDate(iso: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'short' }).format(new Date(iso))
}

function formatMoment(iso: string, language: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(iso),
  )
}

/**
 * Spec 345 T4.1: quem emite a NFS-e da empresa. A troca é decisão fiscal: pede confirmação e só muda a
 * tela com a resposta da API. O texto de "como voltar" fica sempre à vista — voltar é só trocar de novo.
 */
export function NfseProviderPanel({ canManage }: NfseProviderPanelProps): JSX.Element | null {
  const { i18n, t } = useTranslation('nfseInvoice')
  const titleId = useId()
  const query = useNfseProviderQuery({ enabled: canManage })
  const mutation = useSaveNfseProviderMutation()
  const [target, setTarget] = useState<NfseProvider | null>(null)
  const [switchedTo, setSwitchedTo] = useState<NfseProvider | null>(null)
  const settings = query.data
  const language = i18n.resolvedLanguage ?? 'pt-BR'

  function confirm(): void {
    if (target === null || mutation.isPending) return
    mutation.mutate(target, {
      onSuccess: () => {
        setSwitchedTo(target)
        setTarget(null)
      },
    })
  }

  function close(): void {
    if (mutation.isPending) return
    setTarget(null)
    mutation.reset()
  }

  if (!canManage) return null

  return (
    <section aria-labelledby={titleId} className={styles.settingsPanel}>
      <h2 id={titleId}>{t('provider.title')}</h2>
      {query.isPending ? (
        <SkeletonGroup label={t('provider.loading')}>
          <Skeleton height="2rem" width="60%" />
        </SkeletonGroup>
      ) : null}
      {query.isError ? (
        <div>
          <p className={styles.formStatusError} role="alert">
            {t(`provider.error.${failureOf(query.error)}`)}
          </p>
          <Button onClick={() => void query.refetch()} type="button" variant="secondary">
            <Icon name="refresh" />
            {t('provider.retry')}
          </Button>
        </div>
      ) : null}
      {settings === undefined ? null : (
        <>
          <p className={styles.fieldHint}>{t('provider.description')}</p>
          <label>
            <span>{t('provider.selectLabel')}</span>
            <Select
              ariaLabel={t('provider.selectLabel')}
              onChange={(value) => {
                if (value === settings.provider) return
                setSwitchedTo(null)
                mutation.reset()
                setTarget(value as NfseProvider)
              }}
              options={NFSE_PROVIDERS.map((provider) => ({
                label: t(`provider.names.${provider}`),
                value: provider,
              }))}
              value={settings.provider}
            />
          </label>
          <Readiness language={language} settings={settings} />
          {settings.provider === 'nacional' ? (
            <p className={styles.fieldHint}>{t('provider.rollback')}</p>
          ) : null}
          {switchedTo === null ? null : (
            <p className={styles.formStatusSuccess} role="status">
              {t('provider.switched', { name: t(`provider.names.${switchedTo}`) })}
            </p>
          )}
          {settings.updatedAt === null ? null : (
            <p className={styles.fieldHint}>
              {t('provider.lastChange', { when: formatMoment(settings.updatedAt, language) })}
            </p>
          )}
        </>
      )}
      {target === null || settings === undefined ? null : (
        <ConfirmDialog
          errorCode={mutation.isError ? failureOf(mutation.error) : null}
          onCancel={close}
          onConfirm={confirm}
          pending={mutation.isPending}
          settings={settings}
          target={target}
        />
      )}
    </section>
  )
}

function Readiness({
  language,
  settings,
}: Readonly<{ language: string; settings: NfseProviderSettings }>): JSX.Element {
  const { t } = useTranslation('nfseInvoice')
  const blockers = new Set(resolveNfseProviderBlockers(settings))

  return (
    <ul aria-label={t('provider.readiness.title')} className={styles.readinessList}>
      <li data-ready={!blockers.has('certificateMissing')}>
        <Icon name={blockers.has('certificateMissing') ? 'alert' : 'check'} />
        {settings.certificate.ready && settings.certificate.expiresAt !== null
          ? t('provider.readiness.certificateReady', {
              date: formatDate(settings.certificate.expiresAt, language),
            })
          : t('provider.readiness.certificateMissing')}
      </li>
      <li
        data-ready={
          !blockers.has('noActiveProfile') && !blockers.has('profilesWithoutNationalCode')
        }
      >
        <Icon
          name={
            blockers.has('noActiveProfile') || blockers.has('profilesWithoutNationalCode')
              ? 'alert'
              : 'check'
          }
        />
        {blockers.has('noActiveProfile')
          ? t('provider.readiness.noActiveProfile')
          : blockers.has('profilesWithoutNationalCode')
            ? t('provider.readiness.profilesWithoutNationalCode', {
                count: settings.profiles.withoutNationalTaxation,
              })
            : t('provider.readiness.profilesReady', { count: settings.profiles.active })}
      </li>
      <li data-ready>
        <Icon name="info" />
        {t(`provider.readiness.environment.${settings.fiscalEnvironment}`)}
      </li>
    </ul>
  )
}

function ConfirmDialog({
  errorCode,
  onCancel,
  onConfirm,
  pending,
  settings,
  target,
}: Readonly<{
  errorCode: null | string
  onCancel: () => void
  onConfirm: () => void
  pending: boolean
  settings: NfseProviderSettings
  target: NfseProvider
}>): JSX.Element {
  const { t } = useTranslation('nfseInvoice')
  const titleId = useId()
  const effectId = useId()
  const { dialogRef, handleKeyDown } = useModalDialog({ isOpen: true, onClose: onCancel })
  const blockers = target === 'nacional' ? resolveNfseProviderBlockers(settings) : []
  const blocked = blockers.includes('certificateMissing')

  return createPortal(
    <div className={dialogStyles.emissionOverlay} onKeyDown={handleKeyDown} role="presentation">
      <div
        aria-describedby={effectId}
        aria-labelledby={titleId}
        aria-modal="true"
        className={`${dialogStyles.emissionDialog} ${styles.confirmDialog}`}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className={dialogStyles.emissionHeader}>
          <h2 id={titleId}>
            {t('provider.confirm.title', { name: t(`provider.names.${target}`) })}
          </h2>
          <button
            aria-label={t('provider.confirm.close')}
            className={dialogStyles.iconAction}
            onClick={onCancel}
            type="button"
          >
            <Icon name="close" />
          </button>
        </header>
        <div className={styles.confirmBody}>
          <p className={dialogStyles.emissionHint} id={effectId}>
            {t(`provider.confirm.effect.${target}`)}
          </p>
          <p className={dialogStyles.emissionHint}>{t('provider.confirm.existingNotes')}</p>
          {blockers.map((blocker) => (
            <p className={styles.formStatusError} key={blocker} role="alert">
              <Icon name="alert" /> {t(`provider.confirm.blockers.${blocker}`)}
            </p>
          ))}
          {errorCode === null ? null : (
            <p className={styles.formStatusError} role="alert">
              <Icon name="alert" /> {t(`provider.error.${errorCode}`)}
            </p>
          )}
        </div>
        <footer className={dialogStyles.emissionFooter}>
          <button className={dialogStyles.ghostAction} onClick={onCancel} type="button">
            <Icon name="close" />
            {t('provider.confirm.back')}
          </button>
          <button
            className={dialogStyles.primaryAction}
            disabled={pending || blocked}
            onClick={onConfirm}
            type="button"
          >
            <Icon name="check" />
            {pending ? t('provider.confirm.saving') : t('provider.confirm.confirm')}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
