/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { ProgressBar } from '@/components/ui/progress'
import { Select } from '@/components/ui/select'
import { useProofExportPreview, useProofExports } from '@/modules/deliveries/queries/portal.query'
import {
  proofExportBatchesToRequest,
  proofExportBatchLabel,
  proofExportBatchProgressText,
  proofExportBatchSizeOptions,
  proofExportReadyProgressText,
} from '@/modules/deliveries/shared/proofExport.service'
import type { DeliveryPeriodQuery } from './portal.types'
import type { PortalClient } from './portalClient.service'
import styles from './proofsExportDialog.module.css'
import { useProofExportBatches } from './useProofExportBatches.hook'

type ProofsExportDialogProps = Readonly<{
  client: PortalClient
  filter?: Readonly<{ search?: string | undefined; status?: string | undefined }> | undefined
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
  client,
  filter,
  filterSummary,
  onClose,
  period,
}: ProofsExportDialogProps) {
  const [batchSize, setBatchSize] = useState(DEFAULT_BATCH_SIZE)
  const [chosen, setChosen] = useState<number | 'all'>('all')
  const preview = useProofExportPreview(client, { batchSize, enabled: true, filter, period })
  const exportsQuery = useProofExports(client)
  const { reset, run, start, stop } = useProofExportBatches(client)
  const data = preview.data
  const isRunning = run.status === 'running'
  const hasStarted = run.status !== 'idle'

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const requested = new Set(run.requestedIds)
  const mine = (exportsQuery.data ?? []).filter((item) => requested.has(item.id))
  const readyCount = mine.filter((item) => item.status === 'ready').length
  const failedCount = mine.filter((item) => item.status === 'failed').length
  const batches = data === undefined ? [] : proofExportBatchesToRequest(data, chosen)
  const batchOptions =
    data === undefined
      ? []
      : Array.from({ length: data.batchCount }, (_, offset) => offset + 1).map((index) => ({
          label: proofExportBatchLabel({ index, size: data.batchSize }, data),
          value: String(index),
        }))

  function changeBatchSize(value: string): void {
    setBatchSize(Number(value))
    setChosen('all')
  }

  return (
    <div className={styles.backdrop}>
      <div
        aria-labelledby="proofs-export-title"
        aria-modal="true"
        className={styles.dialog}
        role="dialog"
      >
        <header className={styles.header}>
          <h2 className={styles.title} id="proofs-export-title">
            Gerar comprovantes (PDF)
          </h2>
          <Button aria-label="Fechar" onClick={onClose} size="sm" type="button" variant="ghost">
            <Icon name="close" />
          </Button>
        </header>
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
                {data.batchCount === 1 ? 'PDF' : 'PDFs'} de até {data.batchSize} comprovantes.
              </p>
              {data.truncated && (
                <p className={styles.alert}>
                  O filtro tem notas demais para contar de uma vez. Reduza o período para gerar
                  tudo.
                </p>
              )}
            </div>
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
            {!hasStarted && (
              <div className={styles.fields}>
                <div className="field">
                  <span className="field__label">Comprovantes por PDF</span>
                  <Select
                    ariaLabel="Comprovantes por PDF"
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
              completed={run.requestedIds.length}
              label="Progresso dos pedidos de PDF"
              total={run.total}
              valueText={
                run.status === 'done'
                  ? `${run.total} de ${run.total} pedidos feitos`
                  : proofExportBatchProgressText(run.requestedIds.length, run.total)
              }
            />
            <p className={styles.muted}>
              {proofExportReadyProgressText(readyCount, run.total)}
              {failedCount > 0 ? ` · ${failedCount} falharam (gere de novo em "Meus PDFs")` : ''}
            </p>
            {run.waiting && (
              <p className={styles.muted}>
                Aguardando vagas: o portal gera até 3 PDFs por vez. O próximo lote sai sozinho.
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
              disabled={batches.length === 0}
              onClick={() => void start({ batches, filter, period })}
              type="button"
            >
              <Icon name="download" size="sm" />
              {batches.length === 1 ? 'Gerar 1 PDF' : `Gerar ${batches.length} PDFs`}
            </Button>
          )}
          {hasStarted && (
            <Button onClick={onClose} type="button">
              Fechar
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
