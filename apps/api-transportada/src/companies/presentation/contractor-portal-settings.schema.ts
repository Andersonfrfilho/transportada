/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { z } from 'zod'

import { parseBody } from '../../http/request-parsing.service.js'
import {
  CONTRACTOR_PORTAL_INACTIVE_DAYS_MAX,
  CONTRACTOR_PORTAL_INACTIVE_DAYS_MIN,
} from '../../shared/contractor-portal-settings.constant.js'

/** `.strict()`: a empresa vem do contexto, e `companyId` ou ator no corpo são recusados. */
const contractorPortalSettingsSchema = z
  .object({
    assistantEnabled: z.boolean(),
    coverageCitiesEnabled: z.boolean(),
    inactiveRecipientDays: z
      .number()
      .int()
      .min(CONTRACTOR_PORTAL_INACTIVE_DAYS_MIN)
      .max(CONTRACTOR_PORTAL_INACTIVE_DAYS_MAX),
    recommendationsEnabled: z.boolean(),
  })
  .strict()

export function parseContractorPortalSettingsBody(
  request: Request,
): Promise<z.infer<typeof contractorPortalSettingsSchema>> {
  return parseBody(contractorPortalSettingsSchema, request)
}
