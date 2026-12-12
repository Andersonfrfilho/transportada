/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T2.2: o cadastro do grupo do escritório. Tudo é `settings.manage`; o `companyId` vem do contexto e o corpo é
 * `.strict()`, então um `companyId` enviado pelo cliente é 400.
 */
import { z } from 'zod'

import { parseBody, parseUuidPathIdentifier } from '../../http/request-parsing.service.js'
import { defineRoute } from '../../http/router.service.js'
import {
  API_OFFICE_WHATSAPP_GROUP_PATH,
  API_OFFICE_WHATSAPP_GROUPS_AVAILABLE_PATH,
  API_OFFICE_WHATSAPP_GROUPS_PATH,
  JSON_CONTENT_TYPE,
} from '../../shared/api.constant.js'
import type { OfficeWhatsappGroupUseCase } from '../application/office-whatsapp-group.use-case.js'
import {
  createOfficeWhatsappGroupBodySchema,
  updateOfficeWhatsappGroupBodySchema,
} from './office-whatsapp-group.schema.js'

const SETTINGS_MANAGE_POLICY = { permission: 'settings.manage', scope: 'company' } as const

type GroupInput = { readonly correlationId: string; readonly id: string }
type CreateInput = z.infer<typeof createOfficeWhatsappGroupBodySchema> & {
  readonly correlationId: string
}

export function createOfficeWhatsappGroupRoutes(dependencies: {
  readonly useCase: OfficeWhatsappGroupUseCase
}): readonly ReturnType<typeof defineRoute>[] {
  const { useCase } = dependencies
  return [
    defineRoute<undefined>({
      async handle({ context }) {
        const groups = await useCase.list({ companyId: context.scope.companyId })
        return jsonResponse(200, { data: groups })
      },
      method: 'GET',
      parse: () => undefined,
      pathname: API_OFFICE_WHATSAPP_GROUPS_PATH,
      policy: SETTINGS_MANAGE_POLICY,
    }),
    defineRoute<undefined>({
      async handle({ context }) {
        const groups = await useCase.listAvailable({ companyId: context.scope.companyId })
        return jsonResponse(200, { data: groups })
      },
      method: 'GET',
      parse: () => undefined,
      pathname: API_OFFICE_WHATSAPP_GROUPS_AVAILABLE_PATH,
      policy: SETTINGS_MANAGE_POLICY,
    }),
    defineRoute<CreateInput>({
      async handle({ context, input }) {
        const group = await useCase.create({
          actorPermissions: context.scope.permissions,
          actorUserId: context.scope.userId,
          companyId: context.scope.companyId,
          correlationId: input.correlationId,
          groupJid: input.groupJid,
          groupName: input.groupName,
          responsibleUserId: input.responsibleUserId,
        })
        return jsonResponse(201, { data: group })
      },
      method: 'POST',
      async parse({ correlationId, request }) {
        const body = await parseBody(createOfficeWhatsappGroupBodySchema, request)
        return { ...body, correlationId }
      },
      pathname: API_OFFICE_WHATSAPP_GROUPS_PATH,
      policy: SETTINGS_MANAGE_POLICY,
    }),
    defineRoute<
      GroupInput & {
        readonly enabled: boolean | undefined
        readonly responsibleUserId: string | undefined
      }
    >({
      async handle({ context, input }) {
        const group = await useCase.update({
          actorPermissions: context.scope.permissions,
          actorUserId: context.scope.userId,
          companyId: context.scope.companyId,
          correlationId: input.correlationId,
          enabled: input.enabled,
          id: input.id,
          responsibleUserId: input.responsibleUserId,
        })
        return jsonResponse(200, { data: group })
      },
      method: 'PATCH',
      async parse({ correlationId, pathParameters, request }) {
        const body = await parseBody(updateOfficeWhatsappGroupBodySchema, request)
        return {
          correlationId,
          enabled: body.enabled,
          id: parseUuidPathIdentifier(pathParameters.id ?? ''),
          responsibleUserId: body.responsibleUserId,
        }
      },
      // `raw`: o id ruim chega ao `parseUuidPathIdentifier` e responde 400, não 404 de rota ausente.
      pathParameterFormat: 'raw',
      pathname: API_OFFICE_WHATSAPP_GROUP_PATH,
      policy: SETTINGS_MANAGE_POLICY,
    }),
    defineRoute<GroupInput>({
      async handle({ context, input }) {
        await useCase.remove({
          actorUserId: context.scope.userId,
          companyId: context.scope.companyId,
          correlationId: input.correlationId,
          id: input.id,
        })
        return new Response(null, { status: 204 })
      },
      method: 'DELETE',
      parse({ correlationId, pathParameters }) {
        return { correlationId, id: parseUuidPathIdentifier(pathParameters.id ?? '') }
      },
      // `raw`: o id ruim chega ao `parseUuidPathIdentifier` e responde 400, não 404 de rota ausente.
      pathParameterFormat: 'raw',
      pathname: API_OFFICE_WHATSAPP_GROUP_PATH,
      policy: SETTINGS_MANAGE_POLICY,
    }),
  ]
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'cache-control': 'no-store', 'content-type': JSON_CONTENT_TYPE },
    status,
  })
}
