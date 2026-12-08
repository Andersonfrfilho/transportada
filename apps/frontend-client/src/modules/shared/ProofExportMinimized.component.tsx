/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect } from 'react'

import { Button } from '@/components/ui/button'
import { ProgressBar } from '@/components/ui/progress'
import { useProofExports } from '@/modules/deliveries/queries/portal.query'
import { proofExportReadyProgressText } from '@/modules/deliveries/shared/proofExport.service'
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
  const isVisible = run.status !== 'idle' && run.total > 0
  // O chip é fixo no canto: enquanto aparece, a página ganha folga embaixo para ele não cobrir a última linha.
  useEffect(() => {
    if (!isVisible) return undefined
    document.body.classList.add('has-proof-minimized')
    return () => document.body.classList.remove('has-proof-minimized')
  }, [isVisible])
  if (!isVisible) return null

  const requested = new Set(run.requestedIds)
  const mine = (exportsQuery.data ?? []).filter((item) => requested.has(item.id))
  const readyCount = mine.filter((item) => item.status === 'ready').length
  const completed = run.requestedIds.length + readyCount
  const total = run.total * 2
  const isFinished = run.status !== 'running'
  const allReady = readyCount === run.total
  const readyText = `${readyCount} prontos`
  const headline =
    run.status === 'running'
      ? `Lote ${Math.min(run.requestedIds.length + 1, run.total)} de ${run.total} · ${readyText}`
      : allReady
        ? `Todos os ${run.total} PDFs prontos`
        : run.status === 'stopped'
          ? `Pedido interrompido · ${readyText}`
          : `Pedidos feitos · ${readyText}`

  return (
    <aside aria-label="Andamento dos PDFs de comprovantes" className="proof-minimized">
      <div className="proof-minimized__body" role="status">
        <span className="proof-minimized__title">{headline}</span>
        <div className="proof-minimized__bar">
          <ProgressBar
            completed={completed}
            label="Progresso da geração dos PDFs"
            total={total}
            valueText={`${resolveProgressPercent({ completed, total })}% concluído · ${proofExportReadyProgressText(readyCount, run.total)}`}
          />
        </div>
      </div>
      <div className="proof-minimized__actions">
        <Button onClick={onOpen} type="button" variant="ghost">
          Abrir
        </Button>
        {isFinished && (
          <Button onClick={reset} type="button" variant="ghost">
            Dispensar
          </Button>
        )}
      </div>
    </aside>
  )
}
