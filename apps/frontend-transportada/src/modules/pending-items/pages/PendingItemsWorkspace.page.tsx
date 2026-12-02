/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { useAuthMeQuery } from '@/modules/identity/queries/useAuthMe.query'
import { buildFleetVehicleRoute } from '@/modules/fleet/shared/fleetRoute.service'
import { buildTripRoute } from '@/modules/trip/shared/tripRoute.service'

import { usePendingItems } from '../hooks/usePendingItems.hook'
import { CanhotoProofPreview } from '../components/CanhotoProofPreview.component'
import { FieldReportHoldList } from '../components/FieldReportHoldList.component'
import { AddressSuggestionMap } from '../components/AddressSuggestionMap.component'
import type {
  AddressSuggestionDecision,
  AddressSuggestionPendingItem,
  CanhotoOtherDocumentDecision,
  CanhotoOtherDocumentPendingItem,
  ContractorAddressChangeDecision,
  ContractorAddressChangePendingItem,
  PendingItem,
} from '../shared/pendingItemsClient.service'
import styles from '../styles/pendingItems.module.css'

const PENDING_ITEMS_SKELETON_ROW_COUNT = 4

export function PendingItemsWorkspacePage() {
  const { t } = useTranslation('pendingItems')
  const authQuery = useAuthMeQuery()
  const permissions = authQuery.data?.data.permissions ?? []
  const companyId = authQuery.data?.data.company.id

  const workspace = usePendingItems({
    ...(companyId === undefined ? {} : { companyId }),
    permissions,
  })

  const status =
    authQuery.isError || workspace.pageQuery.isError
      ? 'error'
      : !workspace.controller.canReadPendingItems
        ? 'forbidden'
        : authQuery.isLoading || workspace.pageQuery.isLoading
          ? 'loading'
          : 'success'

  return (
    <main className={styles.shell}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>{t('eyebrow')}</p>
        <h1>{t('title')}</h1>
        <p className={styles.intro}>{t('intro')}</p>
      </header>

      {status === 'forbidden' ? (
        <p className={styles.boundary} role="alert">
          {t('boundary.forbidden')}
        </p>
      ) : status === 'error' ? (
        <p className={styles.boundary} role="alert">
          {t('status.error')}
        </p>
      ) : status === 'loading' ? (
        <SkeletonGroup className={styles.list} label={t('status.loading')}>
          {Array.from({ length: PENDING_ITEMS_SKELETON_ROW_COUNT }, (_, index) => (
            <div className={styles.row} key={index}>
              <Skeleton variant="text" width="60%" />
              <Skeleton height="var(--control-height-compact)" width="8rem" />
            </div>
          ))}
        </SkeletonGroup>
      ) : workspace.items.length === 0 ? (
        <p className={styles.empty}>{t('empty')}</p>
      ) : (
        <>
          <ul className={styles.list}>
            {workspace.items.map((item) => (
              <PendingItemRow
                canDecide={workspace.controller.canDecideAddressSuggestions}
                isDeciding={
                  workspace.decisionMutation.isPending ||
                  workspace.canhotoDecisionMutation.isPending ||
                  workspace.addressChangeMutation.isPending
                }
                item={item}
                key={`${item.kind}-${item.entityId}`}
                onDecide={(decision) =>
                  workspace.decisionMutation.mutate({ decision, suggestionId: item.entityId })
                }
                onDecideAddressChange={(decision) =>
                  workspace.addressChangeMutation.mutate({ decision, requestId: item.entityId })
                }
                onDecideCanhoto={(decision, canhotoItem) =>
                  workspace.canhotoDecisionMutation.mutate({ decision, item: canhotoItem })
                }
              />
            ))}
          </ul>
          {workspace.canhotoDecisionMutation.isError ? (
            <p className={styles.boundary} role="alert">
              {t('status.canhoto.failed')}
            </p>
          ) : null}
          {workspace.addressChangeMutation.isError ? (
            <p className={styles.boundary} role="alert">
              {t('addressChange.failed')}
            </p>
          ) : null}
          {workspace.decisionMutation.isError ? (
            <p className={styles.boundary} role="alert">
              {t('status.decisionError')}
            </p>
          ) : null}
          {workspace.nextCursor === null ? null : (
            <Button onClick={workspace.goToNextPage} type="button" variant="ghost">
              <Icon name="page-next" />
              {t('actions.loadMore')}
            </Button>
          )}
        </>
      )}
      <FieldReportHoldList
        {...(companyId === undefined ? {} : { companyId })}
        permissions={permissions}
      />
    </main>
  )
}

type PendingItemRowProps = Readonly<{
  canDecide: boolean
  isDeciding: boolean
  item: PendingItem
  onDecide: (decision: AddressSuggestionDecision) => void
  onDecideAddressChange: (decision: ContractorAddressChangeDecision) => void
  onDecideCanhoto: (
    decision: CanhotoOtherDocumentDecision,
    item: CanhotoOtherDocumentPendingItem,
  ) => void
}>

function PendingItemRow({
  canDecide,
  isDeciding,
  item,
  onDecide,
  onDecideAddressChange,
  onDecideCanhoto,
}: PendingItemRowProps) {
  const { t } = useTranslation('pendingItems')

  if (item.kind === 'contractorAddressChangeRequested') {
    return (
      <ContractorAddressChangeRow
        canDecide={canDecide}
        isDeciding={isDeciding}
        item={item}
        onDecide={onDecideAddressChange}
      />
    )
  }

  if (item.kind === 'addressSuggestedByDriver') {
    return (
      <AddressSuggestionRow
        canDecide={canDecide}
        isDeciding={isDeciding}
        item={item}
        onDecide={onDecide}
      />
    )
  }

  if (item.kind === 'canhotoOtherDocument') {
    return (
      <CanhotoOtherDocumentRow
        canDecide={canDecide}
        isDeciding={isDeciding}
        item={item}
        onDecide={onDecideCanhoto}
      />
    )
  }

  return (
    <li className={styles.row}>
      <span>{t(`items.${item.kind}`, { plate: item.label })}</span>
      <a className={styles.link} href={buildFleetVehicleRoute(item.entityId)}>
        {t('actions.openVehicle')}
      </a>
    </li>
  )
}

function AddressSuggestionRow({
  canDecide,
  isDeciding,
  item,
  onDecide,
}: Omit<PendingItemRowProps, 'item' | 'onDecideAddressChange' | 'onDecideCanhoto'> &
  Readonly<{ item: AddressSuggestionPendingItem }>) {
  const { t } = useTranslation('pendingItems')
  const { distanceMeters } = item.details

  return (
    <li className={styles.suggestion}>
      <div className={styles.suggestionHeader}>
        <span>{t(`items.${item.kind}`, { address: item.label })}</span>
        <span>
          {distanceMeters === null
            ? t('distanceUnknown')
            : t('distance', { meters: distanceMeters })}
        </span>
      </div>
      <AddressSuggestionMap details={item.details} label={item.label} />
      {canDecide ? (
        <div className={styles.suggestionActions}>
          <Button disabled={isDeciding} onClick={() => onDecide('apply')} type="button">
            {t('actions.apply')}
          </Button>
          <Button
            disabled={isDeciding}
            onClick={() => onDecide('dismiss')}
            type="button"
            variant="ghost"
          >
            {t('actions.dismiss')}
          </Button>
        </div>
      ) : null}
    </li>
  )
}

type CanhotoOtherDocumentRowProps = Readonly<{
  canDecide: boolean
  isDeciding: boolean
  item: CanhotoOtherDocumentPendingItem
  onDecide: (decision: CanhotoOtherDocumentDecision, item: CanhotoOtherDocumentPendingItem) => void
}>

/** Spec 344 T5d: "a foto da NF X parece ser da NF Y" — Aplicar move, Descartar mantém. */
function CanhotoOtherDocumentRow({
  canDecide,
  isDeciding,
  item,
  onDecide,
}: CanhotoOtherDocumentRowProps) {
  const { t } = useTranslation('pendingItems')
  const { details } = item
  const target = details.targetNumber === null ? undefined : details

  return (
    <li className={styles.suggestion}>
      <div className={styles.suggestionHeader}>
        <span>
          {target === undefined
            ? t('items.canhotoOtherDocument.unknown', {
                number: item.label,
                read: details.readNumber,
              })
            : t('items.canhotoOtherDocument.matched', {
                number: item.label,
                target: target.targetNumber,
                targetSeries: target.targetSeries ?? '',
              })}
        </span>
        <span>
          {details.targetSameTrip === false
            ? t('canhoto.otherTrip')
            : details.targetCanhotoApproved === true
              ? t('canhoto.alreadyApproved')
              : null}
        </span>
      </div>
      <CanhotoProofPreview
        documentId={details.documentId}
        proofId={item.entityId}
        tripId={details.tripId}
      />
      {canDecide ? (
        <div className={styles.suggestionActions}>
          {details.movable ? (
            <Button disabled={isDeciding} onClick={() => onDecide('apply', item)} type="button">
              {t('actions.apply')}
            </Button>
          ) : null}
          <Button
            disabled={isDeciding}
            onClick={() => onDecide('dismiss', item)}
            type="button"
            variant="ghost"
          >
            {t('actions.dismiss')}
          </Button>
        </div>
      ) : null}
    </li>
  )
}

type ContractorAddressChangeRowProps = Readonly<{
  canDecide: boolean
  isDeciding: boolean
  item: ContractorAddressChangePendingItem
  onDecide: (decision: ContractorAddressChangeDecision) => void
}>

/**
 * Spec 348 T4c (D23): o pedido da contratante pelo portal. "Confirmar e aplicar" só aparece quando a
 * API diz que vale agora; senão a linha diz por quê e fica só "Recusar".
 */
function ContractorAddressChangeRow({
  canDecide,
  isDeciding,
  item,
  onDecide,
}: ContractorAddressChangeRowProps) {
  const { i18n, t } = useTranslation('pendingItems')
  const { details } = item
  const requestedAt = new Date(details.requestedAt).toLocaleString(i18n.language, {
    dateStyle: 'short',
    timeStyle: 'short',
  })

  return (
    <li className={styles.suggestion}>
      <div className={styles.suggestionHeader}>
        <span>
          {t('items.contractorAddressChangeRequested', {
            address: item.label,
            number: details.documentNumber,
            requester: details.requesterName ?? t('addressChange.requesterFallback'),
            series: details.documentSeries,
          })}
        </span>
        <span className={styles.mapNote}>
          {t('addressChange.requestedAt', { moment: requestedAt })}
          {details.reason === null
            ? null
            : ` · ${t('addressChange.reason', { reason: details.reason })}`}
        </span>
        {details.blockReason === null ? null : (
          <span className={styles.duplicateNote}>
            {t(`addressChange.blocked.${details.blockReason}`)}
          </span>
        )}
      </div>
      <div className={styles.suggestionActions}>
        {canDecide && details.confirmable ? (
          <Button disabled={isDeciding} onClick={() => onDecide('confirm')} type="button">
            {t('addressChange.confirm')}
          </Button>
        ) : null}
        {canDecide ? (
          <Button
            disabled={isDeciding}
            onClick={() => onDecide('refuse')}
            type="button"
            variant="ghost"
          >
            {t('addressChange.refuse')}
          </Button>
        ) : null}
        {details.tripId === null ? null : (
          <a className={styles.link} href={buildTripRoute(details.tripId)}>
            {t('addressChange.openTrip')}
          </a>
        )}
      </div>
    </li>
  )
}
