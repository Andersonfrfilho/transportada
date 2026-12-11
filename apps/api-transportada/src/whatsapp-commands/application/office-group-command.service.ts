/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.8: **o despachante do comando do grupo do escritório.** Recebe o texto de quem escreveu (já sem a marcação do
 * bot), lê o comando (`parseOfficeGroupCommand`, T3.3), chama o caso de uso certo (prévia T3.5, confirmação T3.6, fatura
 * T4.3) e devolve a fala (T3.7). Não toca em Evolution nem em banco além das portas injetadas.
 *
 * - Nunca lança por erro de negócio: cada caso de uso devolve um resultado tipado. O erro inesperado é capturado, vai a log só
 *   pelo nome (a mensagem do Drizzle carrega os parâmetros da consulta, telefone incluso) e não gera resposta.
 * - Grupo desligado: só comando reconhecido ouve "desligada"; conversa solta fica em silêncio.
 * - Limite de prévias por remetente em memória (molde do `takeTagHint` do inbound): uma resposta de "calma" e silêncio no resto
 *   da janela. É por processo: com mais de uma réplica o teto efetivo é de 5 por réplica, o que ainda segura a rajada.
 */
import type { ApiLogger } from '../../shared/api.types.js'
import {
  OFFICE_GROUP_PREVIEWS_PER_WINDOW,
  OFFICE_GROUP_PREVIEW_WINDOW_MS,
} from '../domain/office-command.constant.js'
import type { OfficeBillingDueDays } from '../domain/office-command.constant.js'
import { parseOfficeGroupCommand } from '../domain/office-group-command.policy.js'
import {
  type OfficeGroupSpeech,
  speakOfficeGroupCancel,
  speakOfficeGroupCommandHint,
  speakOfficeGroupConfirm,
  speakOfficeGroupPreview,
  speakOfficeGroupRateLimited,
} from '../domain/office-group-speech.policy.js'
import type { OfficeGroupConfirm } from './office-group-confirm.use-case.js'
import type { OfficeGroupPreview } from './office-group-preview.use-case.js'

export type OfficeGroupCommandInput = Readonly<{
  companyId: string
  groupJid: string
  groupName?: string | undefined
  now: Date
  /** Só dígitos, já validado pelo inbound (10 a 15). */
  requesterPhone: string
  /** Sem a marcação do bot. */
  text: string
}>

/** `faturar <código> <dias>` (T4.3): ausente, o comando responde a ajuda. */
export type OfficeGroupBillHandler = (
  input: Readonly<{
    code: string
    companyId: string
    dueDays: OfficeBillingDueDays
    groupJid: string
    now: Date
    requesterPhone: string
    responsibleUserId: string
  }>,
) => Promise<OfficeGroupSpeech>

export type OfficeGroupCommandDependencies = Readonly<{
  bill?: OfficeGroupBillHandler | undefined
  cancel(
    input: Readonly<{
      code?: string
      companyId: string
      groupJid: string
      now: Date
      phone: string
    }>,
  ): Promise<boolean>
  confirm: OfficeGroupConfirm
  findGroup(
    input: Readonly<{ companyId: string; groupJid: string }>,
  ): Promise<Readonly<{ enabled: boolean; responsibleUserId: string }> | null>
  logger: Pick<ApiLogger, 'warn'>
  preview: OfficeGroupPreview
}>

export type OfficeGroupCommandService = Readonly<{
  handle(input: OfficeGroupCommandInput): Promise<Readonly<{ reply: OfficeGroupSpeech | null }>>
}>

type Window = { count: number; startedAt: number; warned: boolean }

export function createOfficeGroupCommandService(
  deps: OfficeGroupCommandDependencies,
): OfficeGroupCommandService {
  const windows = new Map<string, Window>()

  /** `ok` até o teto da janela; no primeiro excesso `warn` (uma resposta de calma); no resto da janela `silent`. */
  function takePreviewSlot(input: OfficeGroupCommandInput): 'ok' | 'silent' | 'warn' {
    const at = input.now.getTime()
    if (windows.size > 1000) {
      for (const [key, window] of windows) {
        if (at - window.startedAt >= OFFICE_GROUP_PREVIEW_WINDOW_MS) windows.delete(key)
      }
    }
    const key = `${input.companyId}|${input.groupJid}|${input.requesterPhone}`
    const current = windows.get(key)
    if (current === undefined || at - current.startedAt >= OFFICE_GROUP_PREVIEW_WINDOW_MS) {
      windows.set(key, { count: 1, startedAt: at, warned: false })
      return 'ok'
    }
    if (current.count < OFFICE_GROUP_PREVIEWS_PER_WINDOW) {
      current.count += 1
      return 'ok'
    }
    if (current.warned) return 'silent'
    current.warned = true
    return 'warn'
  }

  async function dispatch(input: OfficeGroupCommandInput): Promise<OfficeGroupSpeech | null> {
    const { companyId, groupJid, now, requesterPhone } = input
    const group = await deps.findGroup({ companyId, groupJid })
    if (group === null) return null
    const command = parseOfficeGroupCommand(input.text)
    if (!group.enabled) {
      return command.kind === 'help' ? null : speakOfficeGroupConfirm({ kind: 'group_disabled' })
    }
    switch (command.kind) {
      case 'emit': {
        const slot = takePreviewSlot(input)
        if (slot === 'silent') return null
        if (slot === 'warn') return speakOfficeGroupRateLimited()
        return speakOfficeGroupPreview(
          await deps.preview({
            command: {
              ...(command.emitterIndex === undefined ? {} : { emitterIndex: command.emitterIndex }),
              numbers: command.numbers,
              ...(command.series === undefined ? {} : { series: command.series }),
            },
            companyId,
            groupJid,
            requesterPhone,
            responsibleUserId: group.responsibleUserId,
          }),
        )
      }
      case 'confirm':
        return speakOfficeGroupConfirm(
          await deps.confirm({ code: command.code, companyId, groupJid, now, requesterPhone }),
        )
      case 'cancel':
        return speakOfficeGroupCancel(
          await deps.cancel({
            ...(command.code === undefined ? {} : { code: command.code }),
            companyId,
            groupJid,
            now,
            phone: requesterPhone,
          }),
        )
      case 'bill':
        if (deps.bill === undefined) return speakOfficeGroupCommandHint({ kind: 'help' })
        return deps.bill({
          code: command.code,
          companyId,
          dueDays: command.dueDays,
          groupJid,
          now,
          requesterPhone,
          responsibleUserId: group.responsibleUserId,
        })
      case 'bill_invalid_days':
      case 'confirm_without_code':
      case 'emit_invalid':
      case 'help':
        return speakOfficeGroupCommandHint(command)
    }
  }

  return {
    async handle(input) {
      try {
        return { reply: await dispatch(input) }
      } catch (error) {
        // Só o nome: a mensagem do Drizzle leva os parâmetros da consulta (telefone, jid) e o corpo do erro, nunca.
        deps.logger.warn('office_group_command.failed', {
          companyId: input.companyId,
          errorName: error instanceof Error ? error.name : typeof error,
        })
        return { reply: null }
      }
    },
  }
}
