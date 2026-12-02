/* Copyright (c) 2026 Ada Technology. MIT License. */
import { QueryClientContext } from '@tanstack/react-query'
import { useContext, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { formatActivityTime } from '@/modules/driver-trip/shared/documentActivity.service'

import { useNfeXmlPending } from '../hooks/useNfeXmlPending.hook'
import { useNfeXmlState } from '../hooks/useNfeXmlState.hook'
import { resolveReasonKey, summarizeDeliveries } from '../shared/nfeXmlView.service'
import styles from '../styles/nfeXml.module.css'
import { NfeXmlSendSheet } from './NfeXmlSendSheet.component'

type NfeXmlMoreActionsProps = Readonly<{
  documentId: string
  /** "NF 17234" — o que identifica a nota para leitor de tela e na folha. */
  noteLabel: string
}>

/**
 * Spec 349 T5 (D10): o envio do XML mora num menu "Mais ações" da nota, longe de Entreguei/Não entreguei, para não ser
 * tocado por acidente. O primeiro toque só abre a lista; o item abre a folha; só o botão "Enviar" da folha envia.
 * Vale em qualquer estado da nota (D4). Depois de enviado o estado ("XML enviado às 14:32") aparece como texto e o botão passa a "Enviar o XML de novo".
 */
export function NfeXmlMoreActions(props: NfeXmlMoreActionsProps) {
  // Sem provedor de consulta (teste de renderização estática) não há o que perguntar.
  return useContext(QueryClientContext) === undefined ? null : <NfeXmlMoreActionsMenu {...props} />
}

function NfeXmlMoreActionsMenu({ documentId, noteLabel }: NfeXmlMoreActionsProps) {
  const { t } = useTranslation('nfeXml')
  const panelId = useId()
  const [isMenuOpen, setMenuOpen] = useState(false)
  const [sheet, setSheet] = useState<'closed' | 'resend' | 'send'>('closed')
  const state = useNfeXmlState({ documentId, isEnabled: true })
  const pending = useNfeXmlPending(documentId)
  const summary = summarizeDeliveries(state.data?.deliveries ?? [])
  const queuedCount = pending.filter((item) => item.state === 'queued').length
  const isDelivered = summary.kind === 'sent' || summary.kind === 'queued'

  return (
    <div className={styles.moreActions}>
      <Button
        aria-controls={panelId}
        aria-expanded={isMenuOpen}
        className={styles.moreToggle}
        onClick={() => setMenuOpen((current) => !current)}
        type="button"
        variant="ghost"
      >
        {t('menu.label')}
        <Icon aria-hidden="true" name="chevron-down" size="sm" />
      </Button>
      {isMenuOpen ? (
        <div className={styles.morePanel} id={panelId}>
          {summary.kind === 'sent' || summary.kind === 'queued' ? (
            <p className={styles.sentState} data-kind={summary.kind} role="status">
              <Icon aria-hidden="true" name="check" size="sm" />
              <span>
                {summary.kind === 'sent'
                  ? t('state.sent', { count: summary.count, time: formatActivityTime(summary.at) })
                  : t('state.queued', { count: summary.count })}
              </span>
            </p>
          ) : null}
          {summary.kind === 'failed' || summary.kind === 'skipped' ? (
            <p className={styles.sentState} data-kind={summary.kind} role="status">
              <Icon aria-hidden="true" name="alert" size="sm" />
              <span>
                {t(`state.${summary.kind}`, {
                  reason: t(`reason.${resolveReasonKey(summary.reason)}`),
                })}
              </span>
            </p>
          ) : null}
          {queuedCount > 0 ? (
            <p className={styles.sentState} role="status">
              <Icon aria-hidden="true" name="clock" size="sm" />
              <span>{t('pending.queued', { count: queuedCount })}</span>
            </p>
          ) : null}
          <Button
            aria-label={t('menu.itemAria', { note: noteLabel })}
            className={styles.moreItem}
            onClick={() => setSheet(isDelivered ? 'resend' : 'send')}
            type="button"
            variant="secondary"
          >
            <Icon aria-hidden="true" name="send" size="sm" />
            <span>{isDelivered ? t('menu.resend') : t('menu.send')}</span>
          </Button>
        </div>
      ) : null}
      {/* No `body`: o cartão da nota pode ter `opacity` quando resolvida, e isso prende o `fixed` da folha dentro dele. */}
      {sheet === 'closed'
        ? null
        : createPortal(
            <NfeXmlSendSheet
              documentId={documentId}
              isResend={sheet === 'resend'}
              noteLabel={noteLabel}
              onClose={() => setSheet('closed')}
              state={state.data}
            />,
            document.body,
          )}
    </div>
  )
}
