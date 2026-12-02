/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState, type JSX } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Icon } from '@/components/ui/icon'
import { Skeleton } from '@/components/ui/skeleton'

import { useTripStopNfeXml } from '../hooks/useTripStopNfeXml.hook'
import {
  TRIP_STOP_NFE_XML_MAX_RECIPIENTS,
  type TripStopNfeXml,
} from '../shared/tripStopNfeXml.types'
import { isValidNfeXmlAddress } from '../shared/tripStopNfeXml.validation'
import styles from '../styles/deliveryClients.module.css'

type TripStopNfeXmlActionProps = Readonly<{
  /** Mudar a parada é `trip.manage` com a viagem ainda não saída; sem isso fica só leitura. */
  canEdit: boolean
  stopId: string
  tripId: string
}>

type EditorProps = Readonly<{
  isSaving: boolean
  onCancel: () => void
  onSave: (values: {
    addresses: readonly string[]
    contactIds: readonly string[]
    keepRecipientIds: readonly string[]
    required: boolean | null
    saveToClient: boolean
  }) => void
  stop: TripStopNfeXml
}>

function Editor({ isSaving, onCancel, onSave, stop }: EditorProps): JSX.Element {
  const { t } = useTranslation('deliveryClients')
  const hasOverride = stop.stopRecipients.length > 0
  const [isRequired, setRequired] = useState(stop.effectiveRequired)
  const [saveToClient, setSaveToClient] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    new Set(
      hasOverride
        ? stop.stopRecipients.flatMap((row) => (row.contactId === null ? [] : [row.contactId]))
        : stop.clientRecipients.flatMap((row) => (row.contactId === null ? [] : [row.contactId])),
    ),
  )
  const [kept, setKept] = useState(stop.stopRecipients.filter((row) => row.contactId === null))
  const [added, setAdded] = useState<readonly string[]>([])
  const [draft, setDraft] = useState('')
  const [isDraftInvalid, setDraftInvalid] = useState(false)

  const total = selected.size + kept.length + added.length
  const isFull = total >= TRIP_STOP_NFE_XML_MAX_RECIPIENTS

  function toggle(contactId: string, checked: boolean): void {
    const next = new Set(selected)
    if (checked) next.add(contactId)
    else next.delete(contactId)
    setSelected(next)
  }

  function addDraft(): void {
    const address = draft.trim()
    if (!isValidNfeXmlAddress(address)) {
      setDraftInvalid(true)
      return
    }
    if (!added.some((item) => item.toLowerCase() === address.toLowerCase())) {
      setAdded([...added, address])
    }
    setDraft('')
    setDraftInvalid(false)
  }

  function submit(): void {
    const pendingDraft = draft.trim()
    const addresses =
      pendingDraft !== '' && isValidNfeXmlAddress(pendingDraft) && !isFull
        ? [...added, pendingDraft]
        : added
    const isCatalogSelection =
      kept.length === 0 &&
      addresses.length === 0 &&
      selected.size === stop.clientRecipients.length &&
      stop.clientRecipients.every((row) => row.contactId !== null && selected.has(row.contactId))
    onSave({
      addresses: isCatalogSelection ? [] : addresses,
      contactIds: isCatalogSelection ? [] : [...selected],
      keepRecipientIds: isCatalogSelection ? [] : kept.map((row) => row.id),
      required: isRequired === stop.clientNeedsNfeXml ? null : isRequired,
      saveToClient,
    })
  }

  return (
    <form
      className={styles.clientEmailForm}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <Checkbox
        checked={isRequired}
        disabled={isSaving}
        label={t('stopXml.required')}
        onChange={setRequired}
      />
      {isRequired ? (
        <div className={styles.clientEmailGroup}>
          <span className={styles.stopXmlLabel}>{t('stopXml.recipients')}</span>
          {stop.clientRecipients.length === 0 && kept.length === 0 && added.length === 0 ? (
            <p className={styles.hint}>{t('stopXml.noRecipients')}</p>
          ) : null}
          <ul className={styles.clientEmailList}>
            {stop.clientRecipients.map((row) =>
              row.contactId === null ? null : (
                <li key={row.id}>
                  <Checkbox
                    checked={selected.has(row.contactId)}
                    disabled={isSaving || (isFull && !selected.has(row.contactId))}
                    label={row.addressMasked}
                    onChange={(checked) => toggle(row.contactId ?? '', checked)}
                  />
                </li>
              ),
            )}
            {kept.map((row) => (
              <li className={styles.stopXmlChip} key={row.id}>
                <span className={styles.document} title={row.addressMasked}>
                  {row.addressMasked}
                </span>
                <Badge variant="secondary">{t('stopXml.onlyThisRoute')}</Badge>
                <Button
                  aria-label={t('stopXml.removeOf', { address: row.addressMasked })}
                  onClick={() => setKept(kept.filter((item) => item.id !== row.id))}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  <Icon name="trash" size="sm" />
                </Button>
              </li>
            ))}
            {added.map((address) => (
              <li className={styles.stopXmlChip} key={address}>
                <span className={styles.document} title={address}>
                  {address}
                </span>
                <Badge variant="secondary">{t('stopXml.onlyThisRoute')}</Badge>
                <Button
                  aria-label={t('stopXml.removeOf', { address })}
                  onClick={() => setAdded(added.filter((item) => item !== address))}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  <Icon name="trash" size="sm" />
                </Button>
              </li>
            ))}
          </ul>
          <label className={styles.field}>
            <span>{t('stopXml.addField')}</span>
            <input
              aria-invalid={isDraftInvalid}
              autoComplete="off"
              disabled={isSaving || isFull}
              inputMode="email"
              onChange={(event) => {
                setDraft(event.target.value)
                setDraftInvalid(false)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addDraft()
                }
              }}
              placeholder={t('stopXml.addPlaceholder')}
              type="text"
              value={draft}
            />
            {isDraftInvalid ? (
              <span className={styles.error} role="alert">
                {t('clientEmails.failure.addressInvalid')}
              </span>
            ) : null}
          </label>
          {isFull ? (
            <p className={styles.hint}>
              {t('stopXml.limit', { max: TRIP_STOP_NFE_XML_MAX_RECIPIENTS })}
            </p>
          ) : null}
        </div>
      ) : null}
      <Checkbox
        checked={saveToClient}
        disabled={isSaving}
        label={t('stopXml.saveToClient')}
        onChange={setSaveToClient}
      />
      <div className={styles.contactActions}>
        <Button disabled={isSaving} onClick={onCancel} size="sm" type="button" variant="ghost">
          {t('clientEmails.cancel')}
        </Button>
        <Button disabled={isSaving} size="sm" type="submit">
          {t('clientEmails.save')}
        </Button>
      </div>
    </form>
  )
}

/**
 * Spec 349 T4 (D2, RF2): o "cliente precisa receber o XML" de uma parada da viagem. Nasce do cadastro do cliente; quem
 * monta a rota muda só para esta parada (`só nesta rota`) e, se quiser, guarda a escolha e os e-mails novos no cadastro.
 * Os endereços só aparecem mascarados; o claro só vai no corpo do PUT.
 */
export function TripStopNfeXmlAction({
  canEdit,
  stopId,
  tripId,
}: TripStopNfeXmlActionProps): JSX.Element | null {
  const { t } = useTranslation('deliveryClients')
  const { listQuery, saveMutation } = useTripStopNfeXml({ enabled: true, tripId })
  const [isEditing, setEditing] = useState(false)

  if (listQuery.isLoading) return <Skeleton height="1.5rem" />
  const stop = listQuery.data?.find((item) => item.stopId === stopId)
  if (stop === undefined) return null

  const recipients = stop.stopRecipients.length > 0 ? stop.stopRecipients : stop.clientRecipients
  const isOverride = stop.required !== null || stop.stopRecipients.length > 0

  return (
    <section aria-label={t('stopXml.title')} className={styles.stopXml}>
      <div className={styles.stopXmlSummary}>
        <span className={styles.stopXmlLabel}>{t('stopXml.title')}</span>
        {stop.effectiveRequired ? (
          <Badge variant="info">{t('stopXml.on')}</Badge>
        ) : (
          <Badge variant="secondary">{t('stopXml.off')}</Badge>
        )}
        {isOverride ? <Badge variant="secondary">{t('stopXml.onlyThisRoute')}</Badge> : null}
        {canEdit && !isEditing ? (
          <Button onClick={() => setEditing(true)} size="sm" type="button" variant="ghost">
            <Icon name="edit" size="sm" />
            {t('stopXml.edit')}
          </Button>
        ) : null}
      </div>
      {stop.effectiveRequired && !isEditing ? (
        recipients.length === 0 ? (
          <p className={styles.error}>{t('stopXml.noRecipientsWarning')}</p>
        ) : (
          <p className={styles.hint}>{recipients.map((row) => row.addressMasked).join(' · ')}</p>
        )
      ) : null}
      {isEditing ? (
        <Editor
          isSaving={saveMutation.isPending}
          onCancel={() => {
            saveMutation.reset()
            setEditing(false)
          }}
          onSave={(values) =>
            saveMutation.mutate({ stopId, values }, { onSuccess: () => setEditing(false) })
          }
          stop={stop}
        />
      ) : null}
      {saveMutation.isError ? (
        <p className={styles.error} role="alert">
          {t(
            saveMutation.error?.message === 'TRIP_STOP_NFE_XML_TRIP_CLOSED'
              ? 'stopXml.failure.closed'
              : saveMutation.error?.message === 'DELIVERY_CLIENT_EMAIL_LIMIT_REACHED'
                ? 'stopXml.failure.limit'
                : 'stopXml.failure.generic',
          )}
        </p>
      ) : null}
    </section>
  )
}
