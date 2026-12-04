/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { useDecideOccurrence, useOccurrences } from '@/modules/deliveries/queries/portal.query'
import { DecisionForm } from './DecisionForm.component'
import { OccurrenceParticipantConversation } from './OccurrenceParticipantConversation.component'
import {
  decisionLabel,
  isDecidable,
  stageLabel,
  toOccurrenceView,
} from './shared/occurrenceStatus.service'
import { OccurrenceStageTimeline } from '@/modules/shared/OccurrenceStageTimeline.component'
import { buildOccurrenceStageTimings } from '@/modules/shared/occurrenceStages.service'
import { toPeriodQuery } from '@/modules/shared/deliveryPeriod.service'
import type { DeliveryPeriod } from '@/modules/shared/deliveryPeriod.service'
import { PortalRequestError } from '@/modules/shared/portalClient.service'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import type {
  Occurrence,
  OccurrenceAttachment,
  OccurrenceDecisionKind,
} from '@/modules/shared/portal.types'

const NOTE_REQUIRED_CODE = 'OCCURRENCE_CASE_NOTE_REQUIRED'
const DECISION_CONFLICT_CODE = 'OCCURRENCE_CASE_DECISION_CONFLICT'

type OccurrenceListPageProps = Readonly<{
  client: PortalClient
  onClearTypeFilter?: () => void
  /** Período do resumo; com o tipo, a lista traz as ocorrências que o bloco por tipo contou. */
  period?: DeliveryPeriod
  /** Tipo escolhido no resumo; a lista mostra só as ocorrências dele. */
  typeFilter?: string | null
}>

export function OccurrenceListPage({
  client,
  onClearTypeFilter,
  period,
  typeFilter = null,
}: OccurrenceListPageProps) {
  const periodQuery = period === undefined ? null : toPeriodQuery(period, new Date())
  const occurrences = useOccurrences(
    client,
    typeFilter === null || periodQuery === null
      ? undefined
      : { period: periodQuery, typeName: typeFilter },
  )

  if (occurrences.isLoading) {
    return (
      <section className="page">
        <h1 className="page__title">Ocorrências</h1>
        <div className="skeleton" />
        <div className="skeleton" />
      </section>
    )
  }

  if (occurrences.error !== null) {
    return (
      <section className="page">
        <h1 className="page__title">Ocorrências</h1>
        <p className="page__subtitle">Não foi possível carregar as ocorrências agora.</p>
        <Button onClick={() => void occurrences.refetch()} type="button">
          Tentar de novo
        </Button>
      </section>
    )
  }

  const all = occurrences.data ?? []
  const items =
    typeFilter === null ? all : all.filter((item) => item.occurrenceTypeName === typeFilter)

  return (
    <section className="page">
      <h1 className="page__title">Ocorrências</h1>
      <p className="page__subtitle">
        {items.length === 0
          ? typeFilter === null
            ? 'Nenhuma ocorrência registrada nas suas notas.'
            : `Nenhuma ocorrência de ${typeFilter} no período.`
          : `${items.length} ocorrência(s) registrada(s).`}
      </p>
      {typeFilter !== null && (
        <p className="occurrence-filter">
          <span>
            Tipo: <strong>{typeFilter}</strong>
          </span>
          <Button onClick={onClearTypeFilter} type="button" variant="secondary">
            Ver todos os tipos
          </Button>
        </p>
      )}
      {items.map((occurrence) => (
        <OccurrenceCard
          client={client}
          key={occurrence.occurrenceId}
          occurrence={occurrence}
          onRefreshPhotos={() => occurrences.refetch()}
        />
      ))}
    </section>
  )
}

type OccurrenceCardProps = Readonly<{
  client: PortalClient
  occurrence: Occurrence
  onRefreshPhotos: () => Promise<unknown>
}>

function OccurrenceCard({ client, occurrence, onRefreshPhotos }: OccurrenceCardProps) {
  const decide = useDecideOccurrence(client)
  const view = toOccurrenceView(occurrence)

  function submit(input: { readonly kind: OccurrenceDecisionKind; readonly note: string }): void {
    decide.mutate({
      kind: input.kind,
      occurrenceId: occurrence.occurrenceId,
      ...(input.note === '' ? {} : { note: input.note }),
    })
  }

  return (
    <article className="panel">
      <div className="panel__row">
        <div>
          <p className="panel__label">Tipo</p>
          <p className="panel__value">{occurrence.occurrenceTypeName}</p>
        </div>
        <span className={`badge badge--${view.badge}`}>{view.label}</span>
      </div>
      <div className="panel__row">
        <span className="panel__label">{stageLabel(occurrence.stage)}</span>
        <span className="panel__value">
          {new Date(occurrence.openedAt).toLocaleString('pt-BR')}
        </span>
      </div>
      <div className="occurrence-card__times">
        <p className="panel__label">Quanto tempo levou em cada etapa</p>
        <OccurrenceStageTimeline
          hasCase={occurrence.caseStatus !== 'none'}
          hasSampleCount={false}
          stages={buildOccurrenceStageTimings(occurrence)}
        />
      </div>
      {occurrence.decisionKind !== null && (
        <div className="panel__row">
          <span className="panel__label">Sua decisão</span>
          <span className="panel__value">{decisionLabel(occurrence.decisionKind)}</span>
        </div>
      )}
      {occurrence.attachments.length > 0 && (
        <div className="panel__row">
          {occurrence.attachments.map((attachment) => (
            <OccurrencePhoto
              attachment={attachment}
              key={attachment.id}
              onRetry={onRefreshPhotos}
            />
          ))}
        </div>
      )}
      {isDecidable(occurrence) && (
        <DecisionForm isSubmitting={decide.isPending} onSubmit={submit} />
      )}
      {decide.isError && (
        <p className="panel__label">
          {describeDecisionError(
            decide.error instanceof PortalRequestError ? decide.error.code : '',
          )}
        </p>
      )}
      {occurrence.conversationRef !== null && (
        <OccurrenceParticipantConversation
          client={client}
          conversationRef={occurrence.conversationRef}
          unreadCount={occurrence.conversationUnreadCount}
        />
      )}
    </article>
  )
}

function describeDecisionError(code: string): string {
  if (code === DECISION_CONFLICT_CODE) {
    return 'Esta ocorrência já foi decidida com outra opção — não é possível mudar agora.'
  }
  if (code === NOTE_REQUIRED_CODE) {
    return 'Para "Outra solução" é preciso escrever o motivo.'
  }

  return 'Não foi possível registrar sua decisão agora.'
}

type PhotoStatus = 'failed' | 'loaded' | 'loading'

type OccurrencePhotoProps = Readonly<{
  attachment: OccurrenceAttachment
  onRetry: () => Promise<unknown>
}>

/**
 * A URL assinada vence em 5 minutos. Uma falha de carregamento tenta buscar a lista de novo (o
 * `refetch` traz URL nova) **uma vez** antes de admitir falha de verdade — sem isso a miniatura
 * fica "não foi possível carregar" para sempre, como já mordeu no painel interno.
 */
function OccurrencePhoto({ attachment, onRetry }: OccurrencePhotoProps) {
  const [status, setStatus] = useState<PhotoStatus>('loading')
  const [hasAutoRetried, setHasAutoRetried] = useState(false)
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    setStatus('loading')
    setHasAutoRetried(false)
  }, [attachment.thumbnailUrl])

  if (attachment.expired) {
    return <p className="panel__label">Foto expirada</p>
  }

  if (attachment.thumbnailUrl === null) {
    return <p className="panel__label">Sem miniatura disponível</p>
  }

  function retry(): void {
    setHasAutoRetried(false)
    setStatus('loading')
    void onRetry()
  }

  function handleError(): void {
    if (hasAutoRetried) {
      setStatus('failed')
      return
    }
    setHasAutoRetried(true)
    void onRetry()
  }

  if (status === 'failed') {
    return (
      <div>
        <p className="panel__label">Não foi possível carregar a foto.</p>
        <Button variant="secondary" onClick={retry} type="button">
          Tentar de novo
        </Button>
      </div>
    )
  }

  return (
    <div>
      <Button
        aria-label={`Ver foto ${attachment.position} em tamanho original`}
        className="occurrence-photo-button"
        variant="ghost"
        onClick={() => setIsOpen((current) => !current)}
        type="button"
      >
        <img
          alt={`Foto ${attachment.position} da ocorrência`}
          className="occurrence-photo"
          onError={handleError}
          onLoad={() => setStatus('loaded')}
          src={attachment.thumbnailUrl}
        />
      </Button>
      {isOpen && (
        <OccurrenceOriginalPhoto
          attachment={attachment}
          onClose={() => setIsOpen(false)}
          onRetry={onRetry}
        />
      )}
    </div>
  )
}

type OccurrenceOriginalPhotoProps = Readonly<{
  attachment: OccurrenceAttachment
  onClose: () => void
  onRetry: () => Promise<unknown>
}>

function OccurrenceOriginalPhoto({ attachment, onClose, onRetry }: OccurrenceOriginalPhotoProps) {
  const [status, setStatus] = useState<PhotoStatus>('loading')
  const [hasAutoRetried, setHasAutoRetried] = useState(false)

  useEffect(() => {
    setStatus('loading')
    setHasAutoRetried(false)
  }, [attachment.downloadUrl])

  if (attachment.downloadUrl === null) {
    return <p className="panel__label">Foto original indisponível</p>
  }

  function handleError(): void {
    if (hasAutoRetried) {
      setStatus('failed')
      return
    }
    setHasAutoRetried(true)
    void onRetry()
  }

  return (
    <div className="panel">
      <div className="panel__row">
        <p className="panel__label">Foto original</p>
        <Button variant="secondary" onClick={onClose} type="button">
          Fechar
        </Button>
      </div>
      {status === 'failed' ? (
        <div>
          <p className="panel__label">Não foi possível carregar a foto.</p>
          <Button
            variant="secondary"
            onClick={() => {
              setHasAutoRetried(false)
              setStatus('loading')
              void onRetry()
            }}
            type="button"
          >
            Tentar de novo
          </Button>
        </div>
      ) : (
        <img
          alt={`Foto original ${attachment.position} da ocorrência`}
          className="occurrence-photo occurrence-photo--large"
          onError={handleError}
          onLoad={() => setStatus('loaded')}
          src={attachment.downloadUrl}
        />
      )}
    </div>
  )
}
