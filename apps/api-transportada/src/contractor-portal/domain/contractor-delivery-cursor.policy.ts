/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { z } from 'zod'

import { CHAVE_PATTERN } from '../../shared/tax-id.service.js'
import type { ContractorDeliveryPosition } from '../application/contractor-portal.types.js'

const cursorSchema = z
  .object({
    accessKey: z.string().regex(CHAVE_PATTERN),
    issuedAt: z.string().datetime({ offset: true }),
    rank: z.number().int().min(0).max(2),
  })
  .strict()

/** O cursor é só posição na ordenação: não carrega recorte, período nem id interno. */
export function encodeContractorDeliveryCursor(position: ContractorDeliveryPosition): string {
  return Buffer.from(JSON.stringify(position), 'utf8').toString('base64url')
}

/** `null` quando o texto não é um cursor nosso. */
export function decodeContractorDeliveryCursor(value: string): ContractorDeliveryPosition | null {
  try {
    const parsed = cursorSchema.safeParse(
      JSON.parse(Buffer.from(value, 'base64url').toString('utf8')),
    )

    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
