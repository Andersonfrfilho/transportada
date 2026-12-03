/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 B4: o que o portal do contratante oferece nesta empresa — assistente, recomendações, cidades de
 * cobertura (liga/desliga separado, porque expõe a cobertura da transportadora) e o prazo para um cliente contar como
 * inativo. Painel autocontido, só com `settings.manage`. Tudo nasce desligado.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'

import {
  useContractorPortalSettingsQuery,
  useSaveContractorPortalSettingsMutation,
} from '../hooks/useContractorPortalSettings.hook'
import { ContractorPortalSettingsRequestError } from '../shared/contractorPortalSettingsClient.service'
import {
  CONTRACTOR_PORTAL_INACTIVE_DAYS_MAX,
  CONTRACTOR_PORTAL_INACTIVE_DAYS_MIN,
  parseInactiveRecipientDays,
  type ContractorPortalSettings,
  type ContractorPortalSettingsBody,
} from '../shared/contractorPortalSettings.validation'
import styles from '../styles/businessCalendar.module.css'

export type ContractorPortalSettingsPanelProps = Readonly<{
  /** `settings.manage`: sem ela a seção não aparece e a consulta não sobe (a API recusaria). */
  canManage: boolean
}>

type Draft = Readonly<{
  assistantEnabled: boolean
  coverageCitiesEnabled: boolean
  inactiveRecipientDays: string
  recommendationsEnabled: boolean
}>

function startDraft(stored: ContractorPortalSettings): Draft {
  return {
    assistantEnabled: stored.assistantEnabled,
    coverageCitiesEnabled: stored.coverageCitiesEnabled,
    inactiveRecipientDays: String(stored.inactiveRecipientDays),
    recommendationsEnabled: stored.recommendationsEnabled,
  }
}

function toBody(draft: Draft): ContractorPortalSettingsBody | null {
  const inactiveRecipientDays = parseInactiveRecipientDays(draft.inactiveRecipientDays)
  if (inactiveRecipientDays === undefined) return null

  return {
    assistantEnabled: draft.assistantEnabled,
    coverageCitiesEnabled: draft.coverageCitiesEnabled,
    inactiveRecipientDays,
    recommendationsEnabled: draft.recommendationsEnabled,
  }
}

type FormProps = Readonly<{
  disabled: boolean
  onEdit: () => void
  onSave: (body: ContractorPortalSettingsBody) => void
  stored: ContractorPortalSettings
}>

/** Rascunho local: copia o gravado uma vez e remonta por `key` quando a gravação volta. */
function ContractorPortalSettingsForm({ disabled, onEdit, onSave, stored }: FormProps) {
  const { t } = useTranslation('companySettings')
  const daysId = useId()
  const [draft, setDraft] = useState<Draft>(() => startDraft(stored))
  const body = toBody(draft)

  function edit(patch: Partial<Draft>): void {
    onEdit()
    setDraft((current) => ({ ...current, ...patch }))
  }

  return (
    <div className={styles.form}>
      <section aria-labelledby={`${daysId}-features`} className={styles.block}>
        <h3 id={`${daysId}-features`}>{t('contractorPortal.features.title')}</h3>
        <Checkbox
          checked={draft.assistantEnabled}
          disabled={disabled}
          label={t('contractorPortal.features.assistant')}
          onChange={(assistantEnabled) => edit({ assistantEnabled })}
        />
        <Checkbox
          checked={draft.recommendationsEnabled}
          disabled={disabled}
          label={t('contractorPortal.features.recommendations')}
          onChange={(recommendationsEnabled) => edit({ recommendationsEnabled })}
        />
        <Checkbox
          checked={draft.coverageCitiesEnabled}
          disabled={disabled}
          label={t('contractorPortal.features.coverageCities')}
          onChange={(coverageCitiesEnabled) => edit({ coverageCitiesEnabled })}
        />
        <p className={styles.hint}>{t('contractorPortal.features.coverageHint')}</p>
      </section>
      <div className={styles.field}>
        <label className={styles.fieldLabel} htmlFor={daysId}>
          {t('contractorPortal.inactiveDays.label')}
        </label>
        <input
          aria-describedby={`${daysId}-hint`}
          aria-invalid={body === null ? true : undefined}
          className={styles.input}
          disabled={disabled}
          id={daysId}
          inputMode="numeric"
          maxLength={3}
          value={draft.inactiveRecipientDays}
          onChange={(event) =>
            edit({ inactiveRecipientDays: event.target.value.replace(/\D/gu, '') })
          }
        />
        <p className={styles.hint} id={`${daysId}-hint`}>
          {t('contractorPortal.inactiveDays.hint', {
            max: CONTRACTOR_PORTAL_INACTIVE_DAYS_MAX,
            min: CONTRACTOR_PORTAL_INACTIVE_DAYS_MIN,
          })}
        </p>
      </div>
      <div className={styles.actions}>
        <Button
          disabled={disabled || body === null}
          type="button"
          onClick={() => {
            if (body !== null) onSave(body)
          }}
        >
          <Icon name="save" />
          {t('contractorPortal.save')}
        </Button>
      </div>
    </div>
  )
}

export function ContractorPortalSettingsPanel({ canManage }: ContractorPortalSettingsPanelProps) {
  const { t } = useTranslation('companySettings')
  const titleId = useId()
  const query = useContractorPortalSettingsQuery({ enabled: canManage })
  const save = useSaveContractorPortalSettingsMutation()

  if (!canManage) return null

  const failureCode = readFailureCode(query.error ?? save.error)

  return (
    <section aria-labelledby={titleId} className={styles.panel}>
      <div className={styles.panelHeading}>
        <p className={styles.kicker}>{t('contractorPortal.kicker')}</p>
        <h2 id={titleId}>{t('contractorPortal.title')}</h2>
        <p className={styles.hint}>{t('contractorPortal.hint')}</p>
      </div>
      {query.data === undefined ? (
        <SkeletonGroup label={t('contractorPortal.title')}>
          <Skeleton height="var(--field-height)" width="100%" />
          <Skeleton height="var(--field-height)" width="100%" />
        </SkeletonGroup>
      ) : (
        <ContractorPortalSettingsForm
          disabled={save.isPending}
          key={query.data.updatedAt ?? 'default'}
          stored={query.data}
          onEdit={() => save.reset()}
          onSave={(body) => save.mutate(body)}
        />
      )}
      {save.isSuccess ? (
        <p className={styles.status} role="status">
          {t('contractorPortal.saved')}
        </p>
      ) : null}
      {failureCode === undefined ? null : (
        <p className={styles.refusal} role="alert">
          {t('contractorPortal.error', { code: failureCode })}
        </p>
      )}
    </section>
  )
}

function readFailureCode(error: unknown): string | undefined {
  if (error === null || error === undefined) return undefined
  return error instanceof ContractorPortalSettingsRequestError ? error.message : 'UNKNOWN'
}
