/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import clientEmailStyles from '@/modules/client-email/styles/clientEmail.module.css'
import { useIsOnline } from '@/modules/conversation/hooks/useIsOnline.hook'
import { useBackButtonClose } from '@/modules/shared/useBackButtonClose.hook'
import { useModalDialog } from '@/modules/shared/useModalDialog.hook'

import { useNfeXmlPending } from '../hooks/useNfeXmlPending.hook'
import { useNfeXmlSend } from '../hooks/useNfeXmlSend.hook'
import type { NfeXmlRecipientRef, NfeXmlState } from '../shared/nfeXml.types'
import { getNfeXmlRuntime } from '../shared/nfeXmlInstance.service'
import {
  looksLikeEmailAddress,
  preselectedKeys,
  recipientKey,
  resolveReasonKey,
  toRecipientRef,
} from '../shared/nfeXmlView.service'

const styles = clientEmailStyles

type NfeXmlSendSheetProps = Readonly<{
  documentId: string
  isResend: boolean
  noteLabel: string
  onClose: () => void
  state: NfeXmlState | undefined
}>

type AddMode = 'save' | 'send'

/**
 * Spec 349 T5 (D10/D13): a folha de envio do XML. É o único passo que envia: abrir a folha não manda nada, fechar cancela,
 * e o botão "Enviar para N e-mails" é a confirmação. Mostra os e-mails marcados (mascarados, por referência), deixa
 * digitar outro e avisa quando o cliente já tem e-mail cadastrado. Sem sinal, o envio entra na fila.
 */
export function NfeXmlSendSheet({
  documentId,
  isResend,
  noteLabel,
  onClose,
  state,
}: NfeXmlSendSheetProps) {
  const { t } = useTranslation('nfeXml')
  const isOnline = useIsOnline()
  const titleId = useId()
  const addressId = useId()
  const { dialogRef, handleKeyDown } = useModalDialog({ isOpen: true, onClose })
  useBackButtonClose(onClose)
  const { reset, send, status } = useNfeXmlSend({ documentId, isOnline })
  const pending = useNfeXmlPending(documentId)
  const recipients = state?.recipients ?? []
  const [selectedKeys, setSelectedKeys] = useState<readonly string[]>(() =>
    preselectedKeys(recipients),
  )
  const [isAdding, setAdding] = useState(false)
  const [address, setAddress] = useState('')
  const [mode, setMode] = useState<AddMode>('send')
  const [showInvalid, setShowInvalid] = useState(false)

  const isSending = status.kind === 'sending'
  const hasNewAddress = isAdding && address.trim().length > 0
  const total = selectedKeys.length + (hasNewAddress ? 1 : 0)
  const queuedCount = pending.filter((item) => item.state === 'queued').length
  const failedItems = pending.filter((item) => item.state === 'failed')
  const showRegisteredWarning = hasNewAddress && state?.clientHasRegistered === true

  function toggle(key: string): void {
    setSelectedKeys((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    )
  }

  function handleSubmit(event: FormEvent): void {
    event.preventDefault()
    if (total === 0 || isSending) return
    if (hasNewAddress && !looksLikeEmailAddress(address)) {
      setShowInvalid(true)
      return
    }
    setShowInvalid(false)
    const refs: NfeXmlRecipientRef[] = recipients
      .filter((option) => selectedKeys.includes(recipientKey(option)))
      .flatMap((option) => toRecipientRef(option) ?? [])
    if (hasNewAddress) refs.push({ address: address.trim(), saveToClient: mode === 'save' })
    void send({ recipients: refs, resend: isResend })
  }

  function handleAnother(): void {
    reset()
    setSelectedKeys([])
    setAddress('')
    setAdding(false)
    setMode('send')
  }

  return (
    <div
      aria-labelledby={titleId}
      aria-modal="true"
      className={styles.backdrop}
      onClick={onClose}
      onKeyDown={handleKeyDown}
      ref={dialogRef}
      role="dialog"
      tabIndex={-1}
    >
      <form
        className={styles.sheet}
        noValidate
        onClick={(event) => event.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <header className={styles.sheetHeader}>
          <h2 className={styles.sheetTitle} id={titleId}>
            {t('sheet.title', { note: noteLabel })}
          </h2>
          <button
            aria-label={t('sheet.cancel')}
            className={styles.sheetClose}
            onClick={onClose}
            type="button"
          >
            <Icon aria-hidden="true" name="close" />
          </button>
        </header>

        {status.kind === 'sent' ? (
          <section aria-live="polite" className={styles.resultList}>
            <ul className={styles.resultItems}>
              {status.outcome.results.map((result) => (
                <li
                  className={styles.resultItem}
                  data-kind={result.outcome === 'skipped' ? 'skipped' : 'queued'}
                  key={result.addressMasked}
                >
                  <Icon
                    aria-hidden="true"
                    name={result.outcome === 'skipped' ? 'alert' : 'check'}
                    size="sm"
                  />
                  <span>
                    {result.addressMasked} · {t(`result.${result.outcome}`)}
                    {result.outcome === 'skipped'
                      ? ` (${t(`reason.${resolveReasonKey(result.reason)}`)})`
                      : ''}
                  </span>
                </li>
              ))}
            </ul>
            <Button onClick={onClose} type="button" variant="secondary">
              {t('sheet.close')}
            </Button>
          </section>
        ) : status.kind === 'queued' ? (
          <section aria-live="polite" className={styles.resultList}>
            <p className={styles.note}>{t('result.queuedOffline')}</p>
            <Button onClick={handleAnother} type="button" variant="secondary">
              {t('add.button')}
            </Button>
          </section>
        ) : (
          <>
            {isOnline ? null : <p className={styles.note}>{t('sheet.offlineHint')}</p>}
            {isResend ? <p className={styles.note}>{t('sheet.resendHint')}</p> : null}
            {recipients.length > 0 ? (
              <fieldset className={styles.savedList}>
                <legend className={styles.legend}>{t('sheet.savedTitle')}</legend>
                {recipients.map((option) => {
                  const key = recipientKey(option)
                  return (
                    <label className={styles.savedItem} key={key}>
                      <input
                        checked={selectedKeys.includes(key)}
                        className={styles.check}
                        onChange={() => toggle(key)}
                        type="checkbox"
                      />
                      <span className={styles.savedText}>
                        <strong>{option.addressMasked}</strong>
                        <span className={styles.savedLabel}>
                          {option.label ?? t(`source.${option.source}`)}
                        </span>
                      </span>
                    </label>
                  )
                })}
              </fieldset>
            ) : state === undefined ? null : (
              <p className={styles.note}>{t('sheet.empty')}</p>
            )}

            {isAdding ? (
              <div className={styles.addBox}>
                <label className={styles.addLabel} htmlFor={addressId}>
                  {t('add.address')}
                </label>
                <input
                  autoComplete="off"
                  className={`panel__input ${styles.addInput}`}
                  id={addressId}
                  inputMode="email"
                  onChange={(event) => setAddress(event.target.value)}
                  type="email"
                  value={address}
                />
                {showInvalid ? (
                  <p className={styles.error} role="alert">
                    {t('add.invalid')}
                  </p>
                ) : null}
                {showRegisteredWarning ? (
                  <p className={styles.note} role="status">
                    {t('add.registeredWarning')}
                  </p>
                ) : null}
                <fieldset className={styles.modeGroup}>
                  <legend className={styles.legend}>{t('add.modeLabel')}</legend>
                  {(['send', 'save'] as const).map((value) => (
                    <label className={styles.modeItem} key={value}>
                      <input
                        checked={mode === value}
                        name="nfe-xml-mode"
                        onChange={() => setMode(value)}
                        type="radio"
                      />
                      <span>{value === 'send' ? t('add.sendOnly') : t('add.saveAndSend')}</span>
                    </label>
                  ))}
                </fieldset>
              </div>
            ) : (
              <Button onClick={() => setAdding(true)} type="button" variant="secondary">
                {t('add.button')}
              </Button>
            )}

            {queuedCount > 0 ? (
              <p className={styles.note} role="status">
                {t('pending.queued', { count: queuedCount })}
              </p>
            ) : null}
            {failedItems.map((item) => (
              <p className={styles.error} key={item.request.idempotencyKey} role="alert">
                {t('pending.failed')}{' '}
                <button
                  className={styles.linkButton}
                  onClick={() =>
                    void getNfeXmlRuntime().outbox.requeue(item.request.idempotencyKey)
                  }
                  type="button"
                >
                  {t('pending.retry')}
                </button>{' '}
                <button
                  className={styles.linkButton}
                  onClick={() =>
                    void getNfeXmlRuntime().outbox.discard(item.request.idempotencyKey)
                  }
                  type="button"
                >
                  {t('pending.discard')}
                </button>
              </p>
            ))}
            {status.kind === 'error' ? (
              <p className={styles.error} role="alert">
                {t(`error.${status.errorKey}`)}
              </p>
            ) : null}
            <Button aria-busy={isSending} disabled={total === 0 || isSending} type="submit">
              <Icon aria-hidden="true" name="send" size="sm" />
              {isSending ? t('sheet.sending') : t('sheet.send', { count: total })}
            </Button>
          </>
        )}
      </form>
    </div>
  )
}
