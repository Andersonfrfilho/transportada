/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import type { DeliveryPeriodQuery, ProofExportFilter } from './portal.types'
import type { PortalClient } from './portalClient.service'
import { ProofExportMinimized } from './ProofExportMinimized.component'
import { ProofsExportDialog } from './ProofsExportDialog.component'
import { useProofExportQueue } from './ProofExportQueue.context'

type ProofsPdfButtonProps = Readonly<{
  client: PortalClient
  /** O filtro em uso na lista de notas; o PDF traz só os comprovantes dessas notas. */
  filter?: ProofExportFilter
  /** Texto do filtro para a conferência ("Entregues", busca…). */
  filterSummary?: string | null
  /** `null` quando o período escolhido é inválido: o botão fica desligado. */
  period: DeliveryPeriodQuery | null
}>

/**
 * Abre a conferência do que vai ser gerado (total do filtro, amostra e lotes); os PDFs pedidos aparecem em "Meus PDFs".
 */
export function ProofsPdfButton({
  client,
  filter,
  filterSummary = null,
  period,
}: ProofsPdfButtonProps) {
  const [isOpen, setIsOpen] = useState(false)
  const batches = useProofExportQueue()

  return (
    <div className="proofs-pdf">
      <Button
        disabled={period === null}
        onClick={() => setIsOpen(true)}
        type="button"
        variant="secondary"
      >
        <Icon name="download" size="sm" />
        Gerar comprovantes (PDF)
      </Button>
      {!isOpen && <ProofExportMinimized client={client} onOpen={() => setIsOpen(true)} />}
      {isOpen && period !== null && (
        <ProofsExportDialog
          batches={batches}
          client={client}
          filter={filter}
          filterSummary={filterSummary}
          onClose={() => setIsOpen(false)}
          period={period}
        />
      )}
    </div>
  )
}
