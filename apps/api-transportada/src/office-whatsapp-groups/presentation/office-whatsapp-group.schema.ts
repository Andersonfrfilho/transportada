/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { z } from 'zod'

import { WHATSAPP_GROUP_JID_PATTERN } from '../../fleet/presentation/driver-whatsapp-group.schema.js'

const GROUP_NAME_MAX_LENGTH = 200

export const createOfficeWhatsappGroupBodySchema = z
  .object({
    groupJid: z.string().max(80).regex(WHATSAPP_GROUP_JID_PATTERN),
    groupName: z.string().trim().max(GROUP_NAME_MAX_LENGTH).default(''),
    responsibleUserId: z.uuid(),
  })
  .strict()

export const updateOfficeWhatsappGroupBodySchema = z
  .object({
    enabled: z.boolean().optional(),
    responsibleUserId: z.uuid().optional(),
  })
  .strict()
