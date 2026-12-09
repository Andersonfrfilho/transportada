/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { ProgressBar } from '@/components/ui/progress'
import { Select } from '@/components/ui/select'
import {
  useProofExportPreview,
  useProofExports,
  useReplaceSavedProofFilters,
  useSavedProofFilters,
} from '@/modules/deliveries/queries/portal.query'
import {
  EMPTY_SIMPLE_FILTER,
  createEmptyDraft,
  describeAdvancedFilter,
  draftToSavedAdvanced,
  newSavedFilterId,
  normalizeSavedFilterName,
  removeSavedFilter,
  savedAdvancedToDraft,
  upsertSavedFilter,
  normalizeAdvancedFilter,
  simpleFilterToDraft,
} from '@/modules/deliveries/shared/proofExportAdvancedFilter.service'
import type {
  AdvancedFilterDraft,
  SavedProofFilter,
  SimpleFilterValues,
} from '@/modules/deliveries/shared/proofExportAdvancedFilter.service'
import { useProfile } from '@/modules/profile/queries/profile.query'
import {
  proofExportBatchesToRequest,
  proofExportSingleBatchNotice,
  buildProofExportRunRows,
  proofExportBatchLabel,
  proofExportRangeLabel,
  proofExportBatchProgressText,
  proofExportBatchSizeOptions,
  noteNumberRangeSummary,
  parseNoteNumberRange,
  proofExportReadyProgressText,
} from '@/modules/deliveries/shared/proofExport.service'
import { resolveProgressPercent } from './progress.service'
import type { DeliveryPeriodQuery, ProofExportFilter } from './portal.types'
import type { PortalClient } from './portalClient.service'
import { ProofExportSavedFilters } from './ProofExportSavedFilters.component'
import { ProofExportFilterFields } from './ProofExportFilterFields.component'
import type { FilterMode } from './ProofExportFilterFields.component'
import styles from './proofsExportDialog.module.css'
import type { useProofExportBatches } from './useProofExportBatches.hook'

type ProofsExportDialogProps = Readonly<{
  batches: ReturnType<typeof useProofExportBatches>
  client: PortalClient
  filter?: ProofExportFilter | undefined
  /** Texto do filtro em uso ("Entregues", busca…), para o cliente conferir o que entra. */
  filterSummary: string | null
  onClose: () => void
  period: DeliveryPeriodQuery
}>

const DEFAULT_BATCH_SIZE = 100

/**
 * Antes de gerar, mostra o que o filtro atual junta (total, amostra de notas) e deixa escolher o tamanho do lote e
 * qual lote baixar; ao confirmar, pede os PDFs um a um com o andamento na própria janela.
 */
export function ProofsExportDialog({
  batches: queue,
  client,
  filter: baseFilter,
  filterSummary: baseSummary,
  onClose,
  period,
}: ProofsExportDialogProps) {
  const [batchSize, setBatchSize] = useState(DEFAULT_BATCH_SIZE)
  const [chosen, setChosen] = useState<number | 'all'>('all')
  const [numberFrom, setNumberFrom] = useState('')
  const [numberTo, setNumberTo] = useState('')
  const [filterMode, setFilterMode] = useState<FilterMode>('simple')
  const [simpleValues, setSimpleValues] = useState<SimpleFilterValues>(EMPTY_SIMPLE_FILTER)
  const [advancedDraft, setAdvancedDraft] = useState<AdvancedFilterDraft>(createEmptyDraft)
  const [selectedSavedId, setSelectedSavedId] = useState('')
  const [savedError, setSavedError] = useState<string | null>(null)
  const savedQuery = useSavedProofFilters(client)
  const replaceSaved = useReplaceSavedProofFilters(client)
  const savedFilters = savedQuery.data ?? []
  const profile = useProfile(client)
  const companies = profile.data?.companies ?? []
  const noteRange = parseNoteNumberRange(numberFrom, numberTo)
  const normalized = normalizeAdvancedFilter(
    filterMode === 'simple' ? simpleFilterToDraft(simpleValues) : advancedDraft,
  )
  const filterError =
    noteRange.error ??
    (normalized.invalidCount > 0
      ? 'Confira os valores dos filtros: há campo fora do formato.'
      : null)
  const filter: ProofExportFilter = {
    ...baseFilter,
    ...noteRange.range,
    advanced: normalized.request,
  }
  const rangeSummary = noteNumberRangeSummary(noteRange.range)
  const advancedSummary =
    normalized.request === undefined ? null : describeAdvancedFilter(normalized.request)
  const filterSummary =
    [baseSummary, rangeSummary, advancedSummary]
      .filter((part) => part !== null && part !== '')
      .join(' · ') || null
  const preview = useProofExportPreview(client, {
    batchSize,
    enabled: filterError === null,
    filter,
    period,
  })
  const exportsQuery = useProofExports(client)
  const { reset, run, start, stop } = queue
  // Com a faixa inválida a conferência anterior não vale: some a contagem em vez de mostrar número velho.
  const data = filterError === null ? preview.data : undefined
  const isRunning = run.status === 'running'
  const hasStarted = run.status !== 'idle'

  const dialogRef = useRef<HTMLDivElement | null>(null)

  // Modal de verdade: foco entra na janela, o fundo fica inerte (nem Tab nem leitor de tela chegam nele) e o foco
  // volta ao botão de origem ao fechar.
  useEffect(() => {
    const origin = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const root = document.getElementById('root')
    root?.setAttribute('inert', '')
    dialogRef.current?.focus()
    return () => {
      root?.removeAttribute('inert')
      origin?.focus()
    }
  }, [])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose()
      if (event.key !== 'Tab' || dialogRef.current === null) return
      const focusable = [
        ...dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled])'),
      ]
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (first === undefined || last === undefined) return
      const isOnStart =
        document.activeElement === first || document.activeElement === dialogRef.current
      if (event.shiftKey && isOnStart) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const requested = new Set(run.requestedIds)
  const mine = (exportsQuery.data ?? []).filter((item) => requested.has(item.id))
  const runRows = buildProofExportRunRows({
    batchIndexes: run.batchIndexes,
    batchTitles: run.batchTitles,
    exports: exportsQuery.data ?? [],
    requestedBatches: run.requestedBatches,
    status: run.status,
    waiting: run.waiting,
  })
  const readyCount = mine.filter((item) => item.status === 'ready').length
  const failedCount = mine.filter((item) => item.status === 'failed').length
  const batches = data === undefined ? [] : proofExportBatchesToRequest(data, chosen)
  const batchTitles: Record<number, string> = {}
  for (const batch of batches) {
    if (data === undefined) break
    batchTitles[batch.index] =
      `${proofExportRangeLabel(period.from ?? null, period.to ?? null)} · ${proofExportBatchLabel(batch, data)}`
  }
  const singleBatchNotice = data === undefined ? null : proofExportSingleBatchNotice(data, chosen)
  const batchOptions =
    data === undefined
      ? []
      : Array.from({ length: data.batchCount }, (_, offset) => offset + 1).map((index) => ({
          label: proofExportBatchLabel({ index, size: data.batchSize }, data),
          value: String(index),
        }))

  function applySaved(filter: SavedProofFilter): void {
    setSelectedSavedId(filter.id)
    setSavedError(null)
    setFilterMode(filter.mode)
    setSimpleValues(filter.simple)
    setAdvancedDraft(savedAdvancedToDraft(filter.advanced))
    setNumberFrom(filter.numberFrom)
    setNumberTo(filter.numberTo)
    setChosen('all')
  }

  function saveCurrent(rawName: string): void {
    const name = normalizeSavedFilterName(rawName)
    const outcome = upsertSavedFilter(savedFilters, {
      advanced: draftToSavedAdvanced(advancedDraft),
      id: newSavedFilterId(),
      mode: filterMode,
      name,
      numberFrom,
      numberTo,
      simple: simpleValues,
    })
    if (outcome.error !== null) {
      setSavedError(outcome.error)
      return
    }
    setSavedError(null)
    replaceSaved.mutate(outcome.list, {
      onError: () => setSavedError('Não foi possível salvar o filtro agora. Tente de novo.'),
      onSuccess: () => setSelectedSavedId(outcome.saved.id),
    })
  }

  function deleteSaved(id: string): void {
    setSavedError(null)
    replaceSaved.mutate(removeSavedFilter(savedFilters, id), {
      onError: () => setSavedError('Não foi possível excluir o filtro agora. Tente de novo.'),
      onSuccess: () => setSelectedSavedId(''),
    })
  }

  function changeBatchSize(value: string): void {
    setBatchSize(Number(value))
    setChosen('all')
  }

  return createPortal(
    <div
      className={styles.backdrop}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        aria-labelledby="proofs-export-title"
        aria-modal="true"
        className={styles.dialog}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className={styles.header}>
          <h2 className={styles.title} id="proofs-export-title">
            Gerar comprovantes (PDF)
          </h2>
          <Button aria-label="Minimizar" onClick={onClose} size="sm" type="button" variant="ghost">
            <Icon name="minus" />
          </Button>
        </header>
        {!hasStarted && (
          <div className={styles.fields}>
            <div className="field">
              <label className="field__label" htmlFor="proofs-note-from">
                Nota de
              </label>
              <Input
                aria-invalid={noteRange.error !== null}
                id="proofs-note-from"
                inputMode="numeric"
                onChange={(event) => {
                  setNumberFrom(event.target.value)
                  setChosen('all')
                }}
                placeholder="Ex.: 48000"
                value={numberFrom}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="proofs-note-to">
                Nota até
              </label>
              <Input
                aria-invalid={noteRange.error !== null}
                id="proofs-note-to"
                inputMode="numeric"
                onChange={(event) => {
                  setNumberTo(event.target.value)
                  setChosen('all')
                }}
                placeholder="Ex.: 48500"
                value={numberTo}
              />
            </div>
          </div>
        )}
        {!hasStarted && (
          <ProofExportSavedFilters
            error={savedError}
            isSaving={replaceSaved.isPending}
            onApply={applySaved}
            onDelete={deleteSaved}
            onSave={saveCurrent}
            saved={savedFilters}
            selectedId={selectedSavedId}
          />
        )}
        {!hasStarted && (
          <ProofExportFilterFields
            companies={companies}
            draft={advancedDraft}
            mode={filterMode}
            onDraftChange={(next) => {
              setAdvancedDraft(next)
              setChosen('all')
            }}
            onModeChange={setFilterMode}
            onSimpleChange={(next) => {
              setSimpleValues(next)
              setChosen('all')
            }}
            simple={simpleValues}
          />
        )}
        {filterError !== null && (
          <p className={styles.alert} role="alert">
            {filterError}
          </p>
        )}
        {preview.isLoading && (
          <p aria-busy="true" className={styles.muted} role="status">
            Conferindo quantos comprovantes entram neste filtro…
          </p>
        )}
        {preview.error !== null && (
          <p className={styles.alert} role="alert">
            Não foi possível conferir os comprovantes agora. Tente de novo.
          </p>
        )}
        {data !== undefined && data.proofCount === 0 && (
          <p className={styles.muted}>Nenhum comprovante de entrega neste filtro.</p>
        )}
        {data !== undefined && data.proofCount > 0 && (
          <>
            <div className={styles.summary}>
              <p className={styles.total}>
                {data.truncated ? 'Pelo menos ' : ''}
                {data.proofCount} {data.proofCount === 1 ? 'comprovante' : 'comprovantes'} em{' '}
                {data.noteCount} {data.noteCount === 1 ? 'nota' : 'notas'}
              </p>
              <p className={styles.muted}>
                {filterSummary ?? 'Sem filtro de situação ou busca'}. Vão em {data.batchCount}{' '}
                {data.batchCount === 1 ? 'PDF' : 'PDFs'} de até {data.batchSize} comprovantes. A
                conferência vale para agora: entregas novas depois podem mudar a divisão dos lotes.
              </p>
              {singleBatchNotice !== null && (
                <p className={styles.alert} role="status">
                  {singleBatchNotice}
                </p>
              )}
              {data.truncated && (
                <p className={styles.alert}>
                  O filtro tem notas demais para contar de uma vez. Reduza o período para gerar
                  tudo.
                </p>
              )}
            </div>
            {!hasStarted && (
              <div>
                <p className={styles.muted}>
                  Primeiras notas
                  {data.noteCount > data.sample.length ? ` (de ${data.noteCount})` : ''}
                </p>
                <ul aria-label="Primeiras notas do filtro" className={styles.sample}>
                  {data.sample.map((note) => (
                    <li className={styles.sampleRow} key={`${note.series}-${note.number}`}>
                      <span className={styles.sampleName}>
                        Nota {note.number}
                        {note.recipientName === null ? '' : ` · ${note.recipientName}`}
                      </span>
                      <span className={styles.sampleCount}>
                        {note.proofCount} {note.proofCount === 1 ? 'comprovante' : 'comprovantes'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!hasStarted && (
              <div className={styles.fields}>
                <div className="field">
                  <span className="field__label">Comprovantes por PDF</span>
                  <Select
                    ariaLabel="Comprovantes por PDF"
                    disabled={preview.isFetching}
                    onChange={changeBatchSize}
                    options={proofExportBatchSizeOptions(data.maxBatchSize).map((size) => ({
                      label: `${size} por PDF`,
                      value: String(size),
                    }))}
                    value={String(batchSize)}
                  />
                </div>
                <div className="field">
                  <span className="field__label">O que gerar</span>
                  <Select
                    ariaLabel="O que gerar"
                    disabled={preview.isFetching}
                    onChange={(value) => setChosen(value === 'all' ? 'all' : Number(value))}
                    options={[
                      { label: `Todos os lotes (${data.batchCount})`, value: 'all' },
                      ...batchOptions,
                    ]}
                    value={chosen === 'all' ? 'all' : String(chosen)}
                  />
                </div>
              </div>
            )}
          </>
        )}
        {hasStarted && (
          <div role="status">
            <ProgressBar
              completed={run.requestedIds.length + readyCount}
              label="Progresso da geração dos PDFs"
              total={run.total * 2}
              valueText={`${resolveProgressPercent({ completed: run.requestedIds.length + readyCount, total: run.total * 2 })}% concluído · ${proofExportReadyProgressText(readyCount, run.total)}`}
            />
            <p className={styles.muted}>
              {run.status === 'done'
                ? `${run.total} de ${run.total} pedidos feitos`
                : proofExportBatchProgressText(run.requestedIds.length, run.total)}
              {failedCount > 0 ? ` · ${failedCount} falharam (gere de novo em "Meus PDFs")` : ''}
            </p>
            {run.waiting && (
              <p className={styles.muted}>
                {run.waiting === 'rate'
                  ? 'Muitos pedidos seguidos: o portal espera um pouco. O próximo lote sai sozinho.'
                  : 'Aguardando vaga: o portal gera até 3 PDFs por vez. O próximo lote sai sozinho.'}
              </p>
            )}
            <ul aria-label="Lotes deste pedido" className={styles.runList}>
              {runRows.map((row) => (
                <li className={styles.runRow} key={row.batchIndex}>
                  <span>
                    Lote {row.batchIndex} de {data?.batchCount ?? run.total}
                  </span>
                  <Badge variant={row.tone}>{row.label}</Badge>
                </li>
              ))}
            </ul>
            {run.status === 'running' && (
              <p className={styles.hint}>
                Minimizar não interrompe: os lotes continuam sendo pedidos e o andamento fica no
                canto da tela. Para parar, use &quot;Parar de pedir&quot;.
              </p>
            )}
            {run.status === 'done' && (
              <p className={styles.muted}>Baixe cada PDF pronto em &quot;Meus PDFs&quot;.</p>
            )}
          </div>
        )}
        {run.error !== null && (
          <p className={styles.alert} role="alert">
            {run.error}
          </p>
        )}
        <div className={styles.footer}>
          {isRunning && (
            <Button onClick={stop} type="button" variant="secondary">
              Parar de pedir
            </Button>
          )}
          {!hasStarted && (
            <Button onClick={onClose} type="button" variant="secondary">
              Cancelar
            </Button>
          )}
          {hasStarted && !isRunning && (
            <Button onClick={reset} type="button" variant="secondary">
              Voltar à conferência
            </Button>
          )}
          {!hasStarted && data !== undefined && data.proofCount > 0 && (
            <Button
              disabled={batches.length === 0 || data.truncated || filterError !== null}
              onClick={() => void start({ batchTitles, batches, filter, period })}
              type="button"
            >
              <Icon name="download" size="sm" />
              {batches.length === 1 ? 'Gerar 1 PDF' : `Gerar ${batches.length} PDFs`}
            </Button>
          )}
          {hasStarted && (
            <Button onClick={onClose} type="button">
              Minimizar
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
