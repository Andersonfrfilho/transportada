/* Copyright (c) 2026 Ada Technology. MIT License. */
import { QueryClientContext, useQueries } from '@tanstack/react-query'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'

import { Icon } from '@/components/ui/icon'

import { nfeXmlStateQueryKey } from '../hooks/useNfeXmlState.hook'
import { getNfeXmlRuntime } from '../shared/nfeXmlInstance.service'
import { isStopHighlighted } from '../shared/nfeXmlView.service'
import styles from '../styles/nfeXml.module.css'

type NfeXmlStopNoticeProps = Readonly<{ documentIds: readonly string[] }>

/**
 * Spec 349 T5 (RF7): a parada cujo cliente precisa do XML ganha um aviso em destaque, enquanto nada saiu. Compartilha a
 * consulta (e o cache) com o menu "Mais ações" da nota; somente leitura — o envio continua só no menu.
 */
export function NfeXmlStopNotice(props: NfeXmlStopNoticeProps) {
  return useContext(QueryClientContext) === undefined ? null : <NfeXmlStopNoticeBody {...props} />
}

function NfeXmlStopNoticeBody({ documentIds }: NfeXmlStopNoticeProps) {
  const { t } = useTranslation('nfeXml')
  const states = useQueries({
    queries: documentIds.map((documentId) => ({
      queryFn: () => getNfeXmlRuntime().api.read(documentId),
      queryKey: nfeXmlStateQueryKey(documentId),
      retry: false,
      staleTime: 60_000,
    })),
  })
  if (!isStopHighlighted(states.map((state) => state.data))) return null

  return (
    <aside aria-label={t('stopNotice.label')} className={styles.stopNotice}>
      <p className={styles.stopNoticeLine}>
        <Icon aria-hidden="true" name="mail" size="sm" />
        <span>{t('stopNotice.text')}</span>
      </p>
    </aside>
  )
}
