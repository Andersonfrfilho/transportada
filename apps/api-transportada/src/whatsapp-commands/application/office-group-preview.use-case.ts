/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.5 (D2–D6) — o comando `emitir` do grupo do escritório vira a prévia congelada da 144. Reaproveita a
 * classificação e o congelamento (`describeSelectedDocuments` + `freezeIssuancePreview`) sem o motor de grafo e sem
 * `dueDays`: o grupo só emite CT-e (NFS-e vai para "fora") e o vencimento só nasce na oferta de fatura (T4.3).
 *
 * Devolve dados estruturados; os textos do bot são da T3.7. O responsável é autorizado antes de qualquer consulta e o
 * telefone de quem pediu só entra no pedido (`origin`), nunca na resposta nem em mensagem de erro.
 */
import type { AuthorizationService } from '../../identity/application/authorization.service.js'
import { CTE_ISSUANCE_PERMISSIONS } from '../domain/issuance-confirmation.policy.js'
import {
  type IssuanceVolumetry,
  summarizeIssuanceVolumetry,
} from '../domain/issuance-volumetry.policy.js'
import { OfficeEmitterIndexOutOfRangeError } from '../domain/office-number-resolution.error.js'
import type {
  OfficeEmitterOption,
  OfficeNumberResolution,
  OfficeNumberResolutionRepositoryPort,
} from './office-number-resolution.port.js'
import {
  describeSelectedDocuments,
  freezeIssuancePreview,
  type PreviewDocumentSelectionDependencies,
} from './preview-document-selection.use-case.js'
import {
  resolveHumanActorForUser,
  type SettleWhatsAppCommandDependencies,
} from './settle-whatsapp-command.use-case.js'

/** Por que a nota do comando não entrou no pedido do grupo. */
export const OFFICE_OUTSIDE_NFSE_REASON = 'nfse_via_panel'

export type OfficeGroupPreviewDependencies = Readonly<{
  authorization: Pick<AuthorizationService, 'authorize'>
  numbers: OfficeNumberResolutionRepositoryPort
  preview: PreviewDocumentSelectionDependencies
  resolveActor: SettleWhatsAppCommandDependencies['resolveActor']
}>

export type OfficeGroupPreviewInput = Readonly<{
  command: Readonly<{
    emitterIndex?: number | undefined
    numbers: readonly number[]
    series?: string | undefined
  }>
  companyId: string
  groupJid: string
  requesterPhone: string
  responsibleUserId: string
}>

/** O que ficou de fora do pedido: o bot lista cada balde numa mensagem. */
export type OfficeGroupPreviewOutside = Readonly<{
  alreadyIssued: readonly number[]
  ambiguous: OfficeNumberResolution['ambiguous']
  nfse: readonly Readonly<{ number: string; reason: typeof OFFICE_OUTSIDE_NFSE_REASON }>[]
  notFound: readonly number[]
}>

export type OfficeGroupPreviewOutcome =
  | Readonly<{ emitterCount: number; kind: 'invalid_emitter_index' }>
  | Readonly<{
      ambiguous: OfficeNumberResolution['ambiguous']
      emitters: readonly OfficeEmitterOption[]
      kind: 'needs_emitter'
    }>
  | Readonly<{
      kind: 'nothing_to_issue'
      outside: OfficeGroupPreviewOutside
      volumetry: IssuanceVolumetry
    }>
  | Readonly<{
      expiresAt: Date
      kind: 'preview'
      outside: OfficeGroupPreviewOutside
      requestId: string
      shortCode: string
      volumetry: IssuanceVolumetry
    }>
  | Readonly<{ kind: 'responsible_invalid' }>

export type OfficeGroupPreview = (
  input: OfficeGroupPreviewInput,
) => Promise<OfficeGroupPreviewOutcome>

export function createOfficeGroupPreviewUseCase(
  deps: OfficeGroupPreviewDependencies,
): OfficeGroupPreview {
  return async (input) => {
    const actor = await resolveHumanActorForUser(deps.resolveActor, {
      companyId: input.companyId,
      userId: input.responsibleUserId,
    })
    if (actor === null || !canIssueCte(deps.authorization, actor))
      return { kind: 'responsible_invalid' }

    const resolution = await resolveNumbers(deps, input)
    if (resolution.kind === 'invalid_emitter_index') return resolution
    const { resolved } = resolution
    if (resolved.ambiguous.length > 0) {
      return { ambiguous: resolved.ambiguous, emitters: resolved.emitters, kind: 'needs_emitter' }
    }
    const outside = {
      alreadyIssued: resolved.alreadyIssued,
      ambiguous: resolved.ambiguous,
      notFound: resolved.notFound,
    }
    if (resolved.resolved.length === 0) {
      return {
        kind: 'nothing_to_issue',
        outside: { ...outside, nfse: [] },
        volumetry: summarizeIssuanceVolumetry([]),
      }
    }

    const classified = await describeSelectedDocuments({
      context: actor.scope,
      deps: deps.preview,
      documentIds: resolved.resolved.map((item) => item.candidate.documentId),
    })
    const entries = classified.filter((entry) => entry.classification.output !== 'nfse')
    const nfse = classified
      .filter((entry) => entry.classification.output === 'nfse')
      .map((entry) => ({ number: entry.number, reason: OFFICE_OUTSIDE_NFSE_REASON }) as const)
    const fullOutside = { ...outside, nfse }
    if (!entries.some((entry) => entry.classification.output === 'cte')) {
      return {
        kind: 'nothing_to_issue',
        outside: fullOutside,
        volumetry: summarizeIssuanceVolumetry(entries),
      }
    }

    const frozen = await freezeIssuancePreview({
      context: actor.scope,
      deps: deps.preview,
      dueDate: undefined,
      entries,
      origin: {
        channel: 'evolution_group',
        groupJid: input.groupJid,
        requesterPhone: input.requesterPhone,
      },
      period: undefined,
    })
    if (frozen.kind !== 'previewed') return { kind: 'responsible_invalid' }
    if (frozen.shortCode === undefined) throw new Error('OFFICE_PREVIEW_WITHOUT_SHORT_CODE')
    return {
      expiresAt: frozen.expiresAt,
      kind: 'preview',
      outside: fullOutside,
      requestId: frozen.requestId,
      shortCode: frozen.shortCode,
      volumetry: frozen.volumetry,
    }
  }
}

/** As mesmas permissões que a confirmação cobra (`canIssue`): quem não as tem não abre prévia. */
export function canIssueCte(
  authorization: OfficeGroupPreviewDependencies['authorization'],
  actor: Parameters<OfficeGroupPreviewDependencies['authorization']['authorize']>[0],
): boolean {
  return CTE_ISSUANCE_PERMISSIONS.every((permission) => {
    try {
      authorization.authorize(actor, { permission, scope: 'company' })
      return true
    } catch {
      return false
    }
  })
}

async function resolveNumbers(
  deps: OfficeGroupPreviewDependencies,
  input: OfficeGroupPreviewInput,
): Promise<
  | Readonly<{ emitterCount: number; kind: 'invalid_emitter_index' }>
  | Readonly<{ kind: 'ok'; resolved: OfficeNumberResolution }>
> {
  try {
    const resolved = await deps.numbers.resolveNumbers({
      companyId: input.companyId,
      numbers: input.command.numbers,
      ...(input.command.emitterIndex === undefined
        ? {}
        : { emitterIndex: input.command.emitterIndex }),
      ...(input.command.series === undefined ? {} : { series: input.command.series }),
    })
    return { kind: 'ok', resolved }
  } catch (error) {
    if (error instanceof OfficeEmitterIndexOutOfRangeError) {
      return { emitterCount: error.emitterCount, kind: 'invalid_emitter_index' }
    }
    throw error
  }
}
