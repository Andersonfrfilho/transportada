/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T5.2: `GET /whatsapp-command-origins?kind=cte_batch|billing_invoice&id=<uuid>`. Quem não vê o documento não vê
 * a origem: `cte_batch` pede `cte.read`, `billing_invoice` pede `billing.read` (a política só aceita quem tem uma das duas
 * e o `handle` exige a do `kind`). A empresa vem do contexto; sem origem é 404, igual para "não existe" e "é de outra
 * empresa". O telefone só sai nesta resposta.
 */
import { z } from 'zod'

import { parseAgainstSchema, readListQuery } from '../../http/request-parsing.service.js'
import { defineRoute } from '../../http/router.service.js'
import { ApiError } from '../../shared/api.error.js'
import {
  API_WHATSAPP_COMMAND_ORIGINS_PATH,
  HTTP_ERROR,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import type {
  ReadWhatsAppCommandOrigin,
  WhatsAppCommandOriginKind,
} from '../application/whatsapp-command-origin.use-case.js'

const QUERY_KEYS: ReadonlySet<string> = new Set(['id', 'kind'])
const KIND_PERMISSION = { billing_invoice: 'billing.read', cte_batch: 'cte.read' } as const

const querySchema = z
  .object({ id: z.string().uuid(), kind: z.enum(['cte_batch', 'billing_invoice']) })
  .strict()

type OriginInput = { readonly id: string; readonly kind: WhatsAppCommandOriginKind }

export function createWhatsAppCommandOriginRoutes(
  dependencies: Readonly<{ readOrigin: ReadWhatsAppCommandOrigin }>,
): readonly ReturnType<typeof defineRoute>[] {
  return [
    defineRoute<OriginInput>({
      async handle({ context, input }) {
        if (!context.scope.permissions.has(KIND_PERMISSION[input.kind])) {
          throw new ApiError(HTTP_ERROR.forbidden)
        }
        const origin = await dependencies.readOrigin({
          companyId: context.scope.companyId,
          documentId: input.id,
          documentKind: input.kind,
        })
        if (origin === null) {
          throw new ApiError({
            code: 'WHATSAPP_COMMAND_ORIGIN_NOT_FOUND',
            message: 'No WhatsApp origin for this document',
            status: 404,
          })
        }
        return new Response(JSON.stringify({ data: origin }), {
          headers: { 'content-type': JSON_CONTENT_TYPE },
          status: 200,
        })
      },
      method: 'GET',
      parse({ request }) {
        const query = readListQuery(new URL(request.url), QUERY_KEYS)
        return parseAgainstSchema(querySchema, Object.fromEntries(query.entries()))
      },
      pathname: API_WHATSAPP_COMMAND_ORIGINS_PATH,
      policy: { anyPermission: ['cte.read', 'billing.read'], scope: 'company' },
    }),
  ]
}
