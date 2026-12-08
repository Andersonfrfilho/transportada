/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Button } from '@/components/ui/button'
import { ProgressBar } from '@/components/ui/progress'
import { useProofExports } from '@/modules/deliveries/queries/portal.query'
import {
  proofExportBatchProgressText,
  proofExportReadyProgressText,
} from '@/modules/deliveries/shared/proofExport.service'
import { resolveProgressPercent } from './progress.service'
import type { PortalClient } from './portalClient.service'
import { useProofExportQueue } from './ProofExportQueue.context'

type ProofExportMinimizedProps = Readonly<{
  client: PortalClient
  /** Reabre o modal de conferência no andamento do pedido. */
  onOpen: () => void
}>

/**
 * Com o modal minimizado o pedido de lotes continua e o andamento fica à vista no canto da tela. Some quando não há
 * pedido; terminado, fica com "Dispensar" para a pessoa ver que acabou.
 */
export function ProofExportMinimized({ client, onOpen }: ProofExportMinimizedProps) {
  const { reset, run } = useProofExportQueue()
  const exportsQuery = useProofExports(client)
  if (run.status === 'idle' || run.total === 0) return null

  const requested = new Set(run.requestedIds)
  const mine = (exportsQuery.data ?? []).filter((item) => requested.has(item.id))
  const readyCount = mine.filter((item) => item.status === 'ready').length
  const completed = run.requestedIds.length + readyCount
  const total = run.total * 2
  const isFinished = run.status !== 'running'
  const allReady = readyCount === run.total
  const headline =
    run.status === 'running'
      ? proofExportBatchProgressText(run.requestedIds.length, run.total)
      : allReady
        ? 'Todos os PDFs estão prontos'
        : run.status === 'stopped'
          ? 'Pedido interrompido'
          : 'Pedidos feitos, gerando os PDFs'

  return (
    <aside aria-label="Andamento dos PDFs de comprovantes" className="proof-minimized">
      <div role="status">
        <strong className="proof-minimized__title">{headline}</strong>
        <ProgressBar
          completed={completed}
          label="Progresso da geração dos PDFs"
          total={total}
          valueText={`${resolveProgressPercent({ completed, total })}% concluído · ${proofExportReadyProgressText(readyCount, run.total)}`}
        />
        <span className="proof-minimized__meta">
          {proofExportReadyProgressText(readyCount, run.total)}
          {run.waiting !== null && ' · aguardando vaga'}
        </span>
      </div>
      <div className="proof-minimized__actions">
        <Button onClick={onOpen} size="sm" type="button" variant="secondary">
          Abrir
        </Button>
        {isFinished && (
          <Button onClick={reset} size="sm" type="button" variant="ghost">
            Dispensar
          </Button>
        )}
      </div>
    </aside>
  )
}
