/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useMutation } from '@tanstack/react-query'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import {
  proofsPdfErrorMessage,
  proofsPdfFileName,
} from '@/modules/deliveries/shared/deliveryProof.service'
import type { DeliveryPeriodQuery } from './portal.types'
import type { PortalClient } from './portalClient.service'

type ProofsPdfButtonProps = Readonly<{
  client: PortalClient
  /** O filtro em uso na lista de notas; o PDF traz só os comprovantes dessas notas. */
  filter?: Readonly<{ search?: string | undefined; status?: string | undefined }>
  /** `null` quando o período escolhido é inválido: o botão fica desligado. */
  period: DeliveryPeriodQuery | null
}>

/** Os comprovantes das notas do período (e do filtro, quando há) num PDF só, gerado pela API. */
export function ProofsPdfButton({ client, filter, period }: ProofsPdfButtonProps) {
  const download = useMutation({
    mutationFn: async (query: DeliveryPeriodQuery) => {
      const pdf = await client.downloadDeliveryProofsPdf(query, filter)
      saveFile(pdf, proofsPdfFileName(query))
    },
  })

  return (
    <div className="proofs-pdf">
      <Button
        disabled={period === null || download.isPending}
        onClick={() => {
          if (period !== null) download.mutate(period)
        }}
        type="button"
        variant="secondary"
      >
        <Icon name="download" size="sm" />
        {download.isPending ? 'Gerando PDF…' : 'Baixar comprovantes (PDF)'}
      </Button>
      {download.error !== null && (
        <p className="proofs-pdf__error" role="alert">
          {proofsPdfErrorMessage(download.error)}
        </p>
      )}
    </div>
  )
}

function saveFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}
