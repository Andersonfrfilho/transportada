/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useProofExports, useRetryProofExport } from '@/modules/deliveries/queries/portal.query'
import {
  canDownloadProofExport,
  canRetryProofExport,
  PROOF_EXPORT_STATUS_LABELS,
  proofExportFailureMessage,
  proofExportItemBatchLabel,
  proofExportPeriodLabel,
} from '@/modules/deliveries/shared/proofExport.service'
import type { ProofExport, ProofExportStatus } from './portal.types'
import type { PortalClient } from './portalClient.service'
import { formatShortDateTime } from './reportFormat.service'

/** Pausa entre um download e o próximo: o navegador trata rajada de arquivos como bloqueio de pop-up. */
const PROOF_EXPORT_DOWNLOAD_GAP_MS = 800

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
  const retry = useRetryProofExport(client)
  const items = exports.data ?? []
  if (items.length === 0) return null

  async function handleDownload(id: string): Promise<void> {
    const link = await client.readProofExportLink(id)
    window.location.assign(link.url)
  }

  const readyItems = items.filter(canDownloadProofExport)

  /** Um link assinado por vez (vida de 5 min); o navegador baixa cada um e pode pedir licença para vários arquivos. */
  async function handleDownloadAll(): Promise<void> {
    setBulk({ done: 0, failed: 0, running: true, total: readyItems.length })
    let failed = 0
    for (const [index, item] of readyItems.entries()) {
      try {
        const link = await client.readProofExportLink(item.id)
        const anchor = document.createElement('a')
        anchor.href = link.url
        anchor.download = ''
        anchor.click()
      } catch {
        failed += 1
      }
      setBulk({ done: index + 1, failed, running: true, total: readyItems.length })
      await new Promise((resolve) => setTimeout(resolve, PROOF_EXPORT_DOWNLOAD_GAP_MS))
    }
    setBulk({ done: readyItems.length, failed, running: false, total: readyItems.length })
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
      {bulk !== null && !bulk.running && (
        <p className="proofs-pdf__notice" role="status">
          {bulk.failed === 0
            ? `${bulk.total} PDFs enviados para o download.`
            : `${bulk.total - bulk.failed} de ${bulk.total} PDFs enviados; ${bulk.failed} falharam. Baixe esses pelo botão de cada linha.`}
        </p>
      )}
      <ul className="proof-exports__list">
        {items.map((item) => (
          <ProofExportRow
            key={item.id}
            item={item}
            onDownload={() => void handleDownload(item.id)}
            onRetry={() => retry.mutate(item.id)}
            isRetrying={retry.isPending}
          />
        ))}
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
    </li>
  )
}
