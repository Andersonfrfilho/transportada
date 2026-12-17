/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.6 (D2–D4) — o `sim <código>` do grupo do escritório. As conferências seguem uma ordem fixa: grupo ligado,
 * responsável do cadastro válido, código, quem pediu, prévia viva e responsável igual ao do pedido. Só então a
 * confirmação da 144 corre, com `requester` — ela mesma recobra dono e canal. `companyId` e `groupJid` vêm do despachante
 * (o grupo achado), nunca do texto. Devolve dados tipados (os textos do bot são da T3.7) e o telefone nunca sai daqui.
 */
import type { AuthorizationService } from '../../identity/application/authorization.service.js'
import type {
  ConfirmDocumentSelectionOutcome,
  DocumentSelectionConfirmation,
} from './confirm-document-selection.use-case.js'
import { canIssueCte } from './office-group-preview.use-case.js'
import {
  resolveHumanActorForUser,
  type SettleWhatsAppCommandDependencies,
} from './settle-whatsapp-command.use-case.js'
import type { IssuanceStepFailure } from './issuance-journal.service.js'
import type { WhatsAppCommandRepositoryPort } from './whatsapp-command.port.js'

export type OfficeGroupConfirmDependencies = Readonly<{
  authorization: Pick<AuthorizationService, 'authorize'>
  commands: Pick<WhatsAppCommandRepositoryPort, 'findByShortCode'>
  confirmation: Pick<DocumentSelectionConfirmation, 'confirm'>
  /** O grupo do escritório da empresa, com o responsável do cadastro; `null` se não existe. */
  findGroup(
    input: Readonly<{ companyId: string; groupJid: string }>,
  ): Promise<Readonly<{ enabled: boolean; responsibleUserId: string }> | null>
  resolveActor: SettleWhatsAppCommandDependencies['resolveActor']
}>

export type OfficeGroupConfirmInput = Readonly<{
  code: string
  companyId: string
  groupJid: string
  now: Date
  requesterPhone: string
}>

export type OfficeGroupConfirmOutcome =
  | Readonly<{
      failures: readonly IssuanceStepFailure[]
      issued: number
      kind: 'confirmed'
      requestId: string
    }>
  | Readonly<{ kind: 'already_confirmed' }>
  | Readonly<{ kind: 'changed' }>
  | Readonly<{ kind: 'code_not_found' }>
  | Readonly<{ kind: 'expired' }>
  | Readonly<{ kind: 'group_disabled' }>
  | Readonly<{ kind: 'in_progress' }>
  | Readonly<{ kind: 'not_requester' }>
  | Readonly<{ kind: 'responsible_changed' }>
  | Readonly<{ kind: 'responsible_invalid' }>

export type OfficeGroupConfirm = (
  input: OfficeGroupConfirmInput,
) => Promise<OfficeGroupConfirmOutcome>

export function createOfficeGroupConfirmUseCase(
  deps: OfficeGroupConfirmDependencies,
): OfficeGroupConfirm {
  return async (input) => {
    const group = await deps.findGroup({ companyId: input.companyId, groupJid: input.groupJid })
    if (group === null || !group.enabled) return { kind: 'group_disabled' }

    const actor = await resolveHumanActorForUser(deps.resolveActor, {
      companyId: input.companyId,
      userId: group.responsibleUserId,
    })
    if (actor === null || !canIssueCte(deps.authorization, actor))
      return { kind: 'responsible_invalid' }

    const request = await deps.commands.findByShortCode({
      code: input.code,
      companyId: input.companyId,
      groupJid: input.groupJid,
    })
    if (request === undefined) return { kind: 'code_not_found' }
    if (request.requesterPhone !== input.requesterPhone) return { kind: 'not_requester' }
    if (
      request.status === 'expired' ||
      request.status === 'superseded' ||
      (request.status === 'previewed' && request.expiresAt.getTime() <= input.now.getTime())
    ) {
      return { kind: 'expired' }
    }
    if (request.actorUserId !== group.responsibleUserId) return { kind: 'responsible_changed' }

    const outcome = await deps.confirmation.confirm({
      actor,
      requestId: request.id,
      requester: { groupJid: input.groupJid, phone: input.requesterPhone },
    })
    return mapOutcome(outcome, request.id)
  }
}

function mapOutcome(
  outcome: ConfirmDocumentSelectionOutcome,
  requestId: string,
): OfficeGroupConfirmOutcome {
  switch (outcome.kind) {
    case 'dispatched':
      return { failures: outcome.failures, issued: outcome.issued, kind: 'confirmed', requestId }
    case 'already_dispatched':
      return { kind: 'already_confirmed' }
    case 'in_progress':
      return { kind: 'in_progress' }
    case 'forbidden':
      return { kind: 'responsible_invalid' }
    case 'superseded':
      return { kind: 'changed' }
    case 'expired':
    case 'not_found':
      return { kind: 'expired' }
  }
}
