/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * O lote de um pedido é uma fatia da lista de comprovantes do filtro, na mesma ordem em que a API planejou
 * (emissão mais recente primeiro, comprovantes de cada nota na ordem de chegada). Sem lote, a lista segue inteira.
 */
export function sliceProofBatch<TProof>(
  proofs: readonly TProof[],
  batch: { readonly batch?: number | undefined; readonly batchSize?: number | undefined },
  limit: number,
): readonly TProof[] {
  if (batch.batch === undefined || batch.batchSize === undefined) return proofs
  const start = (batch.batch - 1) * batch.batchSize
  return proofs.slice(start, start + Math.min(batch.batchSize, limit))
}
