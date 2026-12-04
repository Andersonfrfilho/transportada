/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { useRequestProofExport } from '@/modules/deliveries/queries/portal.query'
import {
  proofExportErrorMessage,
  proofExportRequestedMessage,
} from '@/modules/deliveries/shared/proofExport.service'
import type { DeliveryPeriodQuery } from './portal.types'
import type { PortalClient } from './portalClient.service'

type ProofsPdfButtonProps = Readonly<{
  client: PortalClient
  /** O filtro em uso na lista de notas; o PDF traz só os comprovantes dessas notas. */
  filter?: Readonly<{ search?: string | undefined; status?: string | undefined }>
  /** `null` quando o período escolhido é inválido: o botão fica desligado. */
  period: DeliveryPeriodQuery | null
}>

/** Pede o PDF dos comprovantes do período (e do filtro, quando há); ele aparece em "Meus PDFs". */
export function ProofsPdfButton({ client, filter, period }: ProofsPdfButtonProps) {
  const request = useRequestProofExport(client)

  return (
    <div className="proofs-pdf">
      <Button
        disabled={period === null || request.isPending}
        onClick={() => {
          if (period !== null) request.mutate({ filter, period })
        }}
        type="button"
        variant="secondary"
      >
        <Icon name="download" size="sm" />
        {request.isPending ? 'Pedindo PDF…' : 'Gerar comprovantes (PDF)'}
      </Button>
      {request.isSuccess && (
        <p className="proofs-pdf__notice" role="status">
          {proofExportRequestedMessage()}
        </p>
      )}
      {request.error !== null && (
        <p className="proofs-pdf__error" role="alert">
          {proofExportErrorMessage(request.error)}
        </p>
      )}
    </div>
  )
}
