/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T4.5: a composição do grupo do escritório, fora do `main.ts` para o teste montar exatamente o que a produção monta.
 * Recebe os casos de uso REAIS da 144 (a mesma confirmação, o mesmo faturamento e as mesmas dependências de prévia do canal
 * Meta: nenhum segundo caminho de emissão) e devolve o despachante do comando e a consulta do cadastro do grupo.
 *
 * Sem cadastro (`findOfficeGroup` devolve `null`) o inbound do Evolution segue o caminho de antes e a liquidação não oferece a
 * fatura: o recurso só existe para grupo cadastrado e ligado no painel. Nenhuma chave de ambiente.
 */
import type { ApiLogger } from '../../shared/api.types.js'
import type { EvolutionGroupOfficePorts } from '../../whatsapp/application/evolution-group-inbound.service.js'
import { createOfficeGroupBillingUseCase } from './office-group-billing.use-case.js'
import {
  createOfficeGroupCommandService,
  type OfficeGroupCommandService,
} from './office-group-command.service.js'
import {
  createOfficeGroupConfirmUseCase,
  type OfficeGroupConfirmDependencies,
} from './office-group-confirm.use-case.js'
import { createOfficeGroupPreviewUseCase } from './office-group-preview.use-case.js'
import type { OfficeNumberResolutionRepositoryPort } from './office-number-resolution.port.js'
import type { PreviewDocumentSelectionDependencies } from './preview-document-selection.use-case.js'
import type { SettleWhatsAppCommandDependencies } from './settle-whatsapp-command.use-case.js'
import type { WhatsAppCommandRepositoryPort } from './whatsapp-command.port.js'

export type OfficeGroupRecord = Readonly<{
  enabled: boolean
  groupName: string
  responsibleUserId: string
}>

export type OfficeGroupCompositionDependencies = Readonly<{
  authorization: SettleWhatsAppCommandDependencies['authorization']
  billing: SettleWhatsAppCommandDependencies['billing']
  commands: WhatsAppCommandRepositoryPort
  confirmation: OfficeGroupConfirmDependencies['confirmation']
  documents: SettleWhatsAppCommandDependencies['documents']
  /** O cadastro do grupo do escritório (T2.3). */
  groups: Readonly<{
    findByGroup(
      input: Readonly<{ companyId: string; groupJid: string }>,
    ): Promise<OfficeGroupRecord | null>
  }>
  logger: ApiLogger
  numbers: OfficeNumberResolutionRepositoryPort
  preview: PreviewDocumentSelectionDependencies
  resolveActor: SettleWhatsAppCommandDependencies['resolveActor']
}>

export type OfficeGroupComposition = Readonly<{
  command: OfficeGroupCommandService
  findOfficeGroup(
    input: Readonly<{ companyId: string; groupJid: string }>,
  ): Promise<OfficeGroupRecord | null>
  findOpenOfficeRequestByRequester: NonNullable<
    EvolutionGroupOfficePorts['findOpenOfficeRequestByRequester']
  >
  logger: ApiLogger
}>

export function composeOfficeGroup(
  deps: OfficeGroupCompositionDependencies,
): OfficeGroupComposition {
  const findOfficeGroup: OfficeGroupComposition['findOfficeGroup'] = (input) =>
    deps.groups.findByGroup(input)
  const command = createOfficeGroupCommandService({
    bill: createOfficeGroupBillingUseCase({
      authorization: deps.authorization,
      billing: deps.billing,
      commands: deps.commands,
      documents: deps.documents,
      findGroup: findOfficeGroup,
      logger: deps.logger,
      resolveActor: deps.resolveActor,
    }),
    cancel: (input) => deps.commands.cancelOfficePreview(input),
    confirm: createOfficeGroupConfirmUseCase({
      authorization: deps.authorization,
      commands: deps.commands,
      confirmation: deps.confirmation,
      findGroup: findOfficeGroup,
      resolveActor: deps.resolveActor,
    }),
    findGroup: findOfficeGroup,
    logger: deps.logger,
    preview: createOfficeGroupPreviewUseCase({
      authorization: deps.authorization,
      numbers: deps.numbers,
      preview: deps.preview,
      resolveActor: deps.resolveActor,
    }),
  })
  return {
    command,
    findOfficeGroup,
    logger: deps.logger,
    findOpenOfficeRequestByRequester: (input) =>
      deps.commands.findOpenOfficeRequestByRequester(input),
  }
}

/**
 * As portas do grupo para o inbound do Evolution. `claimMessage` e `reply` são do webhook: a resposta sai pelo MESMO sender de
 * grupo (pacer da 289) do caminho do motorista, nunca por um sender novo.
 */
export function createOfficeGroupInboundPorts(
  office: OfficeGroupComposition,
  webhook: Pick<EvolutionGroupOfficePorts, 'claimMessage' | 'reply'>,
): EvolutionGroupOfficePorts {
  return {
    claimMessage: webhook.claimMessage,
    command: office.command,
    findOfficeGroup: office.findOfficeGroup,
    findOpenOfficeRequestByRequester: office.findOpenOfficeRequestByRequester,
    logger: office.logger,
    reply: webhook.reply,
  }
}
