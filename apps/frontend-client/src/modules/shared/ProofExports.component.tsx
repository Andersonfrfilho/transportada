/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useRef, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ProgressBar } from '@/components/ui/progress'
import { useProofExports, useRetryProofExport } from '@/modules/deliveries/queries/portal.query'
import {
  canDownloadProofExport,
  canRetryProofExport,
  PROOF_EXPORT_STATUS_LABELS,
  proofExportFailureMessage,
  proofExportItemBatchLabel,
  chunkProofExportIds,
  PROOF_EXPORT_ARCHIVE_MAX_FILES,
  proofExportArchiveFileName,
  proofExportPeriodLabel,
  proofExportStageProgress,
  buildProofExportRunRows,
  mergeProofExportPlaceholders,
  sortProofExportsByBatch,
} from '@/modules/deliveries/shared/proofExport.service'
import type { ProofExport, ProofExportStatus } from './portal.types'
import { useProofExportQueue } from './ProofExportQueue.context'
import type { PortalClient } from './portalClient.service'
import { formatShortDateTime } from './reportFormat.service'

/** Pausa entre um arquivo e o próximo: o navegador trata rajada de downloads como bloqueio de pop-up. */
const PROOF_EXPORT_DOWNLOAD_GAP_MS = 800

function archiveCountLabel(total: number): string {
  const archives = Math.ceil(total / PROOF_EXPORT_ARCHIVE_MAX_FILES)
  return archives === 1 ? 'um arquivo ZIP' : `${archives} arquivos ZIP`
}

type BulkDownload = Readonly<{ done: number; failed: number; running: boolean; total: number }>

type ProofExportsProps = Readonly<{ client: PortalClient }>

const BADGE_VARIANTS: Readonly<
  Record<ProofExportStatus, 'info' | 'secondary' | 'success' | 'warning'>
> = {
  expired: 'secondary',
  failed: 'warning',
  generating: 'info',
  pending: 'info',
  ready: 'success',
}

/** "Meus PDFs": os pedidos de comprovantes, com o estado de cada um e o link do que ficou pronto. */
export function ProofExports({ client }: ProofExportsProps) {
  const exports = useProofExports(client)
  const [bulk, setBulk] = useState<BulkDownload | null>(null)
  const [linkFailed, setLinkFailed] = useState(false)
  const isMounted = useRef(true)
  const isRunning = useRef(false)
  useEffect(() => {
    isMounted.current = true
    return () => {
      isMounted.current = false
    }
  }, [])
  const retry = useRetryProofExport(client)
  const { run } = useProofExportQueue()
  const items = sortProofExportsByBatch(exports.data ?? [])
  // Pedido de lotes em andamento: os que ainda não foram pedidos aparecem na lista, cada um com o motivo da espera.
  const requestedIndexes = new Set(run.requestedBatches.map((entry) => entry.batchIndex))
  const placeholders =
    run.status === 'running'
      ? buildProofExportRunRows({
          batchIndexes: run.batchIndexes,
          batchTitles: run.batchTitles,
          exports: [],
          requestedBatches: run.requestedBatches,
          status: run.status,
          waiting: run.waiting,
        }).filter((row) => !requestedIndexes.has(row.batchIndex))
      : []
  if (items.length === 0 && placeholders.length === 0) return null

  async function handleDownload(id: string): Promise<void> {
    setLinkFailed(false)
    try {
      const link = await client.readProofExportLink(id)
      window.location.assign(link.url)
    } catch {
      setLinkFailed(true)
    }
  }

  const readyItems = items.filter(canDownloadProofExport)

  /** Um ZIP por grupo de até 12 PDFs, montado no servidor: o navegador baixa um arquivo só, sem rajada de downloads. */
  async function handleDownloadAll(): Promise<void> {
    if (isRunning.current) return
    isRunning.current = true
    setBulk({ done: 0, failed: 0, running: true, total: readyItems.length })
    const groups = chunkProofExportIds(sortProofExportsByBatch(readyItems).map((item) => item.id))
    let done = 0
    let failed = 0
    for (const [index, ids] of groups.entries()) {
      if (!isMounted.current) break
      try {
        const archive = await client.downloadProofExportsArchive(ids)
        const url = URL.createObjectURL(archive)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = proofExportArchiveFileName({
          day: new Date(),
          part: index + 1,
          parts: groups.length,
        })
        document.body.append(anchor)
        anchor.click()
        anchor.remove()
        setTimeout(() => URL.revokeObjectURL(url), PROOF_EXPORT_DOWNLOAD_GAP_MS * 10)
        done += ids.length
      } catch {
        failed += ids.length
      }
      if (isMounted.current) {
        setBulk({ done: done + failed, failed, running: true, total: readyItems.length })
      }
      await new Promise((resolve) => setTimeout(resolve, PROOF_EXPORT_DOWNLOAD_GAP_MS))
    }
    isRunning.current = false
    if (isMounted.current) {
      setBulk({ done: done + failed, failed, running: false, total: readyItems.length })
    }
  }

  return (
    <section aria-label="Meus PDFs" className="panel proof-exports">
      <div className="panel__row">
        <h2 className="panel__title">Meus PDFs</h2>
        {readyItems.length > 1 && (
          <Button
            disabled={bulk?.running === true}
            onClick={() => void handleDownloadAll()}
            type="button"
            variant="secondary"
          >
            {bulk?.running === true
              ? `Baixando ${bulk.done} de ${bulk.total}…`
              : `Baixar todos (${readyItems.length})`}
          </Button>
        )}
      </div>
      <p aria-live="polite" className="visually-hidden">
        {bulk?.running === true ? `Baixando ${bulk.done} de ${bulk.total}` : ''}
      </p>
      {bulk !== null && !bulk.running && (
        <p
          className={
            bulk.failed === 0 ? 'proofs-pdf__notice' : 'proofs-pdf__notice proof-exports__failure'
          }
          role="status"
        >
          {bulk.failed === 0
            ? `${bulk.total} PDFs baixados em ${archiveCountLabel(bulk.total)}.`
            : `${bulk.total - bulk.failed} de ${bulk.total} PDFs baixados; ${bulk.failed} falharam. Baixe esses pelo botão de cada linha.`}
        </p>
      )}
      {linkFailed && (
        <p className="proof-exports__failure" role="alert">
          Não foi possível abrir esse PDF agora. Tente de novo em instantes.
        </p>
      )}
      <ul className="proof-exports__list">
        {mergeProofExportPlaceholders(items, placeholders).map((entry) =>
          'batchIndex' in entry ? (
            <li className="proof-exports__item" key={`pending-${entry.batchIndex}`}>
              <div className="proof-exports__info">
                <span className="proof-exports__period">
                  {entry.title ?? `Lote ${entry.batchIndex}`}
                </span>
                <span className="proof-exports__meta">Pedido ainda não feito</span>
              </div>
              <Badge variant={entry.tone}>{entry.label}</Badge>
            </li>
          ) : (
            <ProofExportRow
              key={entry.id}
              item={entry}
              onDownload={() => void handleDownload(entry.id)}
              onRetry={() => retry.mutate(entry.id)}
              isRetrying={retry.isPending}
            />
          ),
        )}
      </ul>
    </section>
  )
}

type ProofExportRowProps = Readonly<{
  isRetrying: boolean
  item: ProofExport
  onDownload: () => void
  onRetry: () => void
}>

function ProofExportRow({ isRetrying, item, onDownload, onRetry }: ProofExportRowProps) {
  return (
    <li className="proof-exports__item">
      <div className="proof-exports__info">
        <span className="proof-exports__period">
          {proofExportPeriodLabel(item)}
          {proofExportItemBatchLabel(item) !== null && ` · ${proofExportItemBatchLabel(item)}`}
        </span>
        <span className="proof-exports__meta">
          Pedido em {formatShortDateTime(item.createdAt)}
          {item.proofCount !== null && ` · ${item.proofCount} comprovantes`}
        </span>
        {item.status === 'failed' && (
          <span className="proof-exports__failure">
            {proofExportFailureMessage(item.failureCode)}
          </span>
        )}
      </div>
      <Badge variant={BADGE_VARIANTS[item.status]}>{PROOF_EXPORT_STATUS_LABELS[item.status]}</Badge>
      {canDownloadProofExport(item) && (
        <Button onClick={onDownload} type="button" variant="secondary">
          Baixar
        </Button>
      )}
      {canRetryProofExport(item) && (
        <Button disabled={isRetrying} onClick={onRetry} type="button" variant="secondary">
          Gerar de novo
        </Button>
      )}
      {proofExportStageProgress(item) !== null && (
        <div className="proof-exports__progress">
          <ProgressBar
            completed={proofExportStageProgress(item) ?? 0}
            label={`Andamento do PDF: ${PROOF_EXPORT_STATUS_LABELS[item.status]}`}
            total={100}
            valueText={`${PROOF_EXPORT_STATUS_LABELS[item.status]} · ${proofExportStageProgress(item) ?? 0}%`}
          />
        </div>
      )}
    </li>
  )
}
