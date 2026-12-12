/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useTranslation } from 'react-i18next'

import { formatPhone } from './phone.service'
import { useMomentFormatter } from './useMomentFormatter.hook'
import styles from './whatsappOriginNote.module.css'
import { useWhatsappCommandOriginQuery } from './useWhatsappCommandOrigin.hook'
import type { WhatsappCommandOriginKind } from './whatsappCommandOriginClient.service'

const BRAZIL_COUNTRY_CODE = '55'

type WhatsappOriginNoteProps = Readonly<{
  enabled: boolean
  id: string
  kind: WhatsappCommandOriginKind
}>

/** `+55 (11) 91111-0001`: DDI brasileiro com a máscara de leitura; outro formato sai só com `+`. */
function formatRequesterPhone(digits: string): string {
  const national =
    digits.startsWith(BRAZIL_COUNTRY_CODE) && digits.length > BRAZIL_COUNTRY_CODE.length + 9
      ? digits.slice(BRAZIL_COUNTRY_CODE.length)
      : null
  return national === null ? `+${digits}` : `+${BRAZIL_COUNTRY_CODE} ${formatPhone(national)}`
}

/**
 * Spec 355 T5.2: "Pedido pelo WhatsApp, grupo X, por +55 …, em …". Só aparece quando a API devolve a origem: sem pedido
 * do grupo (404), carregando ou com erro não há nada na tela, nem aviso de falha — é informação extra, não bloqueia o
 * detalhe.
 */
export function WhatsappOriginNote({ enabled, id, kind }: WhatsappOriginNoteProps) {
  const { t } = useTranslation('whatsappOrigin')
  const formatMoment = useMomentFormatter()
  const query = useWhatsappCommandOriginQuery({ enabled, id, kind })
  const origin = query.data
  if (origin === undefined || origin === null) return null
  return (
    <p className={styles.note} role="note">
      {t('note', {
        group: origin.groupName,
        moment: formatMoment(origin.requestedAt),
        phone: formatRequesterPhone(origin.requesterPhone),
      })}
    </p>
  )
}
