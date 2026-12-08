/* Copyright (c) 2026 Ada Technology. MIT License. */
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
  const retry = useRetryProofExport(client)
  const items = exports.data ?? []
  if (items.length === 0) return null

  async function handleDownload(id: string): Promise<void> {
    const link = await client.readProofExportLink(id)
    window.location.assign(link.url)
  }

  return (
    <section aria-label="Meus PDFs" className="panel proof-exports">
      <h2 className="panel__title">Meus PDFs</h2>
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
