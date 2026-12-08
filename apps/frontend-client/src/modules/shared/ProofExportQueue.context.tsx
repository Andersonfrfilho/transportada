/* Copyright (c) 2026 Ada Technology. MIT License. */
import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'

import type { PortalClient } from './portalClient.service'
import { useProofExportBatches } from './useProofExportBatches.hook'

type ProofExportQueue = ReturnType<typeof useProofExportBatches>

const ProofExportQueueContext = createContext<ProofExportQueue | null>(null)

/**
 * A fila de lotes vive acima das páginas: trocar de aba, a lista recarregar ou uma página cair em "Tentar de novo"
 * desmonta o botão de comprovantes, e a fila não pode morrer junto. Só fechar o portal ou "Parar de pedir" a interrompe.
 */
export function ProofExportQueueProvider({
  children,
  client,
}: Readonly<{ children: ReactNode; client: PortalClient }>) {
  const queue = useProofExportBatches(client)

  return (
    <ProofExportQueueContext.Provider value={queue}>{children}</ProofExportQueueContext.Provider>
  )
}

export function useProofExportQueue(): ProofExportQueue {
  const queue = useContext(ProofExportQueueContext)
  if (queue === null) throw new Error('ProofExportQueueProvider ausente')
  return queue
}
