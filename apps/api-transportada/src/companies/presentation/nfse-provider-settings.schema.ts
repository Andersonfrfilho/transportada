/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { z } from 'zod'

import { NFSE_ISSUANCE_PROVIDERS } from '../../database/nfse.schema.js'
import { parseBody } from '../../http/request-parsing.service.js'

/** `.strict()`: a empresa vem do contexto e o ambiente da instalação; nenhum dos dois entra pelo corpo. */
const nfseProviderSettingsSchema = z.object({ provider: z.enum(NFSE_ISSUANCE_PROVIDERS) }).strict()

export function parseNfseProviderSettingsBody(
  request: Request,
): Promise<z.infer<typeof nfseProviderSettingsSchema>> {
  return parseBody(nfseProviderSettingsSchema, request)
}
