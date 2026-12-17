/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T5.1 (D1/D2): o grupo do escritório no WhatsApp — quem estiver nele pede CT-e em nome do responsável
 * escolhido. Painel autocontido, só com `settings.manage`. O JID do grupo só vai para a API; a tela mostra o nome.
 * A permissão do responsável (`cte.manage` + `cte.submit`) é cobrada pela API: a tela só mostra a recusa.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { Select } from '@/components/ui/select'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'

import {
  useAvailableOfficeGroupsQuery,
  useOfficeGroupCandidatesQuery,
  useOfficeWhatsappGroupMutations,
  useOfficeWhatsappGroupsQuery,
} from '../hooks/useOfficeWhatsappGroup.hook'
import { OfficeWhatsappGroupRequestError } from '../shared/officeWhatsappGroupClient.service'
import type {
  AvailableOfficeGroup,
  OfficeWhatsappGroup,
} from '../shared/officeWhatsappGroup.validation'
import styles from '../styles/businessCalendar.module.css'
import { OfficeWhatsappGroupRemoveDialog } from './OfficeWhatsappGroupRemoveDialog.component'

export type OfficeWhatsappGroupPanelProps = Readonly<{
  /** `settings.manage`: sem ela o bloco não aparece e as consultas não sobem (a API recusaria). */
  canManage: boolean
}>

const KNOWN_ERRORS = new Set([
  'OFFICE_WHATSAPP_GROUP_TAKEN',
  'OFFICE_GROUP_RESPONSIBLE_INVALID',
  'OFFICE_WHATSAPP_GROUP_NOT_FOUND',
])

function errorKey(error: unknown): string {
  return error instanceof OfficeWhatsappGroupRequestError && KNOWN_ERRORS.has(error.code)
    ? `officeWhatsappGroup.errors.${error.code}`
    : 'officeWhatsappGroup.errors.default'
}

export function OfficeWhatsappGroupPanel({ canManage }: OfficeWhatsappGroupPanelProps) {
  const { t } = useTranslation('companySettings')
  const titleId = useId()
  const groups = useOfficeWhatsappGroupsQuery({ enabled: canManage })
  const available = useAvailableOfficeGroupsQuery({ enabled: canManage })
  const candidates = useOfficeGroupCandidatesQuery({ enabled: canManage })
  const mutations = useOfficeWhatsappGroupMutations()
  const [groupJid, setGroupJid] = useState('')
  const [responsibleUserId, setResponsibleUserId] = useState('')
  const [removing, setRemoving] = useState<OfficeWhatsappGroup | undefined>(undefined)

  if (!canManage) return null

  const chosen = (available.data ?? []).find((group) => group.groupJid === groupJid)
  const chosenOwner = chosen?.owner ?? null
  const canCreate =
    chosen !== undefined &&
    chosenOwner === null &&
    responsibleUserId !== '' &&
    !mutations.create.isPending
  const responsibleName = (userId: string): string =>
    (candidates.data ?? []).find((candidate) => candidate.userId === userId)?.name ??
    t('officeWhatsappGroup.responsibleUnknown')
  const failure = [mutations.create, mutations.update, mutations.remove].find(
    (mutation) => mutation.isError,
  )

  function create(): void {
    if (chosen === undefined || !canCreate) return
    mutations.create.mutate(
      { groupJid: chosen.groupJid, groupName: chosen.name, responsibleUserId },
      {
        onSuccess: () => {
          setGroupJid('')
          setResponsibleUserId('')
        },
      },
    )
  }

  return (
    <section aria-labelledby={titleId} className={styles.panel}>
      <div className={styles.panelHeading}>
        <h2 id={titleId}>{t('officeWhatsappGroup.title')}</h2>
        <p className={styles.hint}>{t('officeWhatsappGroup.subtitle')}</p>
      </div>

      <div className={styles.refusal} role="note">
        <strong>{t('officeWhatsappGroup.warningTitle')}</strong>
        <p>{t('officeWhatsappGroup.warning')}</p>
      </div>

      {groups.isPending ? (
        <SkeletonGroup label={t('officeWhatsappGroup.loading')}>
          <Skeleton height="2rem" width="60%" />
        </SkeletonGroup>
      ) : null}
      {groups.isError ? (
        <div className={styles.block}>
          <p className={styles.alert} role="alert">
            {t('officeWhatsappGroup.loadError')}
          </p>
          <Button onClick={() => void groups.refetch()} type="button" variant="secondary">
            <Icon name="refresh" />
            {t('officeWhatsappGroup.retry')}
          </Button>
        </div>
      ) : null}

      {groups.data === undefined ? null : (
        <section className={styles.block}>
          {groups.data.length === 0 ? (
            <p className={styles.hint}>{t('officeWhatsappGroup.empty')}</p>
          ) : (
            <ul className={styles.kindList}>
              {groups.data.map((group) => (
                <li className={styles.kindRow} key={group.id}>
                  <div>
                    <strong>{group.groupName}</strong>
                    <p className={styles.hint}>
                      {t('officeWhatsappGroup.responsible', {
                        name: responsibleName(group.responsibleUserId),
                      })}
                    </p>
                  </div>
                  <div className={styles.actions}>
                    <Checkbox
                      ariaLabel={t('officeWhatsappGroup.toggleAria', { name: group.groupName })}
                      checked={group.enabled}
                      disabled={mutations.update.isPending}
                      label={t('officeWhatsappGroup.enabled')}
                      onChange={(enabled) => {
                        mutations.update.reset()
                        mutations.update.mutate({ id: group.id, patch: { enabled } })
                      }}
                    />
                    <Button
                      onClick={() => {
                        mutations.remove.reset()
                        setRemoving(group)
                      }}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      <Icon name="trash" />
                      {t('officeWhatsappGroup.removeAction')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className={styles.block}>
        <h3>{t('officeWhatsappGroup.new')}</h3>
        <div className={styles.form}>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{t('officeWhatsappGroup.groupLabel')}</span>
            {available.isPending ? (
              <SkeletonGroup label={t('officeWhatsappGroup.loadingGroups')}>
                <Skeleton height="var(--field-height)" width="100%" />
              </SkeletonGroup>
            ) : (
              <Select
                ariaLabel={t('officeWhatsappGroup.groupLabel')}
                emptyLabel={t('officeWhatsappGroup.noGroups')}
                onChange={(value) => {
                  mutations.create.reset()
                  setGroupJid(value)
                }}
                options={groupOptions(available.data ?? [], t)}
                placeholder={t('officeWhatsappGroup.groupPlaceholder')}
                searchPlaceholder={t('officeWhatsappGroup.groupSearch')}
                value={groupJid}
              />
            )}
            {available.isError ? (
              <p className={styles.alert} role="alert">
                {t('officeWhatsappGroup.groupsError')}
              </p>
            ) : null}
            {chosenOwner === null ? null : (
              <p className={styles.hint}>{t(`officeWhatsappGroup.taken.${chosenOwner.kind}`)}</p>
            )}
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{t('officeWhatsappGroup.responsibleLabel')}</span>
            <Select
              ariaLabel={t('officeWhatsappGroup.responsibleLabel')}
              emptyLabel={t('officeWhatsappGroup.noCandidates')}
              onChange={(value) => {
                mutations.create.reset()
                setResponsibleUserId(value)
              }}
              options={(candidates.data ?? []).map((candidate) => ({
                label: candidate.name,
                ...(candidate.maskedEmail === null ? {} : { description: candidate.maskedEmail }),
                value: candidate.userId,
              }))}
              placeholder={t('officeWhatsappGroup.responsiblePlaceholder')}
              value={responsibleUserId}
            />
            <p className={styles.hint}>{t('officeWhatsappGroup.responsibleHint')}</p>
          </div>
          <div className={styles.actions}>
            <Button disabled={!canCreate} onClick={create} type="button">
              <Icon name="save" />
              {mutations.create.isPending
                ? t('officeWhatsappGroup.saving')
                : t('officeWhatsappGroup.save')}
            </Button>
          </div>
        </div>
      </section>

      {failure === undefined ? null : (
        <p className={styles.alert} role="alert">
          {t(errorKey(failure.error))}
        </p>
      )}

      <OfficeWhatsappGroupRemoveDialog
        group={removing}
        isRemoving={mutations.remove.isPending}
        onCancel={() => setRemoving(undefined)}
        onConfirm={() => {
          if (removing === undefined) return
          mutations.remove.mutate(removing.id, { onSuccess: () => setRemoving(undefined) })
        }}
      />
    </section>
  )
}

function groupOptions(
  groups: readonly AvailableOfficeGroup[],
  t: (key: string) => string,
): readonly { description?: string; label: string; value: string }[] {
  return groups.map((group) => ({
    ...(group.owner === null
      ? {}
      : { description: t(`officeWhatsappGroup.takenOption.${group.owner.kind}`) }),
    label: group.name,
    value: group.groupJid,
  }))
}
