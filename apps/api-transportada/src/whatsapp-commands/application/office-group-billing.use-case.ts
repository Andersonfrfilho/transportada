/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T4.3 (D4, D6; T3.1 item 4) — o `faturar <código> <dias>` do grupo do escritório. As conferências seguem uma ordem
 * fixa: grupo ligado, responsável com `billing.create` (revalidado, como na liquidação da 144), código, quem pediu, oferta
 * viva e responsável igual ao do pedido. Só então o UPDATE condicional `offered -> accepted` grava o vencimento e a fatura
 * corre: UMA por tomador, só com CT-e autorizado do pedido, em nome do `actorUserId` do pedido (procuração da D6 da 144).
 * `companyId` e `groupJid` vêm do despachante (o grupo achado), nunca do texto.
 *
 * A repetição (`accepted`) reexecuta a fatura com o vencimento JÁ gravado, ignorando os dias novos: as chaves de idempotência
 * `…:billing:<tomador>` fazem a segunda corrida devolver as faturas que existem, e um processo que caiu entre gravar o
 * vencimento e faturar converge. Devolve dados tipados (os textos são da fala) e nunca leva telefone, jid ou documento.
 */
import type { CreateBillingInvoiceInput } from '../../billing/application/billing.use-case.js'
import { safeLogInfo } from '../../logging/safe-logger.service.js'
import type { ApiLogger } from '../../shared/api.types.js'
import { resolveDueDate } from '../domain/document-selection.policy.js'
import type { OfficeBillingDueDays } from '../domain/office-command.constant.js'
import type { OfficeGroupBilledInput } from '../domain/office-group-speech.policy.js'
import {
  billAuthorizedCtes,
  canBillAs,
  readSnapshot,
  resolveHumanActorForUser,
  type SettleWhatsAppCommandDependencies,
} from './settle-whatsapp-command.use-case.js'
import type {
  WhatsAppCommandRepositoryPort,
  WhatsAppCommandRequest,
} from './whatsapp-command.port.js'

type Invoices = OfficeGroupBilledInput['invoices']

export type OfficeGroupBillingDependencies = Readonly<{
  authorization: SettleWhatsAppCommandDependencies['authorization']
  billing: SettleWhatsAppCommandDependencies['billing']
  commands: Pick<
    WhatsAppCommandRepositoryPort,
    'acceptBillingOffer' | 'findById' | 'findByShortCode' | 'listJournal' | 'recordJournalStep'
  >
  documents: SettleWhatsAppCommandDependencies['documents']
  /** O grupo do escritório da empresa, com o responsável do cadastro; `null` se não existe. */
  findGroup(
    input: Readonly<{ companyId: string; groupJid: string }>,
  ): Promise<Readonly<{ enabled: boolean; responsibleUserId: string }> | null>
  logger: ApiLogger
  resolveActor: SettleWhatsAppCommandDependencies['resolveActor']
}>

export type OfficeGroupBillingInput = Readonly<{
  code: string
  companyId: string
  dueDays: OfficeBillingDueDays
  groupJid: string
  now: Date
  /** Só dígitos; nunca vai para log nem para o resultado. */
  requesterPhone: string
}>

export type OfficeGroupBillingOutcome =
  | Readonly<{ invoices: Invoices; kind: 'already_billed' }>
  | Readonly<{ invoices: Invoices; kind: 'billed' }>
  | Readonly<{ failed: number; invoices: Invoices; kind: 'partial' }>
  | Readonly<{ failed: number; kind: 'failed' }>
  | Readonly<{ kind: 'code_not_found' }>
  | Readonly<{ kind: 'group_disabled' }>
  | Readonly<{ kind: 'no_billing_permission' }>
  | Readonly<{ kind: 'not_requester' }>
  | Readonly<{ kind: 'offer_expired' }>
  | Readonly<{ kind: 'responsible_changed' }>

export type OfficeGroupBilling = (
  input: OfficeGroupBillingInput,
) => Promise<OfficeGroupBillingOutcome>

export function createOfficeGroupBillingUseCase(
  deps: OfficeGroupBillingDependencies,
): OfficeGroupBilling {
  return async (input) => {
    const group = await deps.findGroup({ companyId: input.companyId, groupJid: input.groupJid })
    if (group === null || !group.enabled) return { kind: 'group_disabled' }

    const actor = await resolveHumanActorForUser(deps.resolveActor, {
      companyId: input.companyId,
      userId: group.responsibleUserId,
    })
    if (actor === null || !canBillAs(deps, actor)) return { kind: 'no_billing_permission' }

    const request = await deps.commands.findByShortCode({
      code: input.code,
      companyId: input.companyId,
      groupJid: input.groupJid,
    })
    if (request === undefined) return { kind: 'code_not_found' }
    if (request.requesterPhone !== input.requesterPhone) return { kind: 'not_requester' }
    if (!isOfferOpen(request, input.now)) return { kind: 'offer_expired' }
    if (request.actorUserId !== group.responsibleUserId) return { kind: 'responsible_changed' }

    if (request.billingOfferStatus === 'accepted') return bill(deps, input, request, 'repeat')

    const dueDate = resolveDueDate({ days: input.dueDays, now: input.now })
    const accepted = await deps.commands.acceptBillingOffer({
      companyId: input.companyId,
      dueDate,
      groupJid: input.groupJid,
      id: request.id,
      now: input.now,
      phone: input.requesterPhone,
    })
    if (accepted) return bill(deps, input, { ...request, dueDate }, 'first')

    // Perdeu a corrida: se o outro aceitou, converge com o vencimento que ele gravou; senão a oferta não vale mais.
    const current = await deps.commands.findById({ companyId: input.companyId, id: request.id })
    return current?.billingOfferStatus === 'accepted'
      ? bill(deps, input, current, 'repeat')
      : { kind: 'offer_expired' }
  }
}

/** `accepted` já passou pelo prazo no momento de aceitar; `offered` só vale até `billingOfferExpiresAt`. */
function isOfferOpen(request: WhatsAppCommandRequest, now: Date): boolean {
  if (request.billingOfferStatus === 'accepted') return true
  return (
    request.billingOfferStatus === 'offered' &&
    request.billingOfferExpiresAt !== undefined &&
    request.billingOfferExpiresAt.getTime() > now.getTime()
  )
}

async function bill(
  deps: OfficeGroupBillingDependencies,
  input: OfficeGroupBillingInput,
  request: WhatsAppCommandRequest,
  mode: 'first' | 'repeat',
): Promise<OfficeGroupBillingOutcome> {
  const { dueDate } = request
  // `accepted` sem vencimento não existe (o UPDATE grava os dois juntos): recusa em vez de faturar sem data.
  if (dueDate === undefined) return { kind: 'offer_expired' }

  const created: Record<string, unknown>[] = []
  const recording = {
    billing: {
      async create(invoiceInput: CreateBillingInvoiceInput) {
        const invoice = await deps.billing.create(invoiceInput)
        created.push(invoice)
        return invoice
      },
    },
    commands: deps.commands,
  }
  const snapshot = await readSnapshot(deps, request)
  const result = await billAuthorizedCtes(recording, {
    correlationId: crypto.randomUUID(),
    dueDate,
    request,
    snapshot,
  })
  // A fatura já foi gravada e a oferta já está `accepted`: valor fora do padrão não lança, vira falha tipada (resposta ao grupo).
  const parsed = created.map((invoice) => toInvoice(invoice, dueDate))
  const invoices = parsed.filter((invoice) => invoice !== null)
  const unreadable = parsed.length - invoices.length
  safeLogInfo({
    logger: deps.logger,
    message: 'whatsapp.command.office_billing',
    metadata: {
      companyId: request.companyId,
      failed: String(result.failures.length + unreadable),
      invoices: String(invoices.length),
      mode,
      requestId: request.id,
    },
  })
  const failed = result.failures.length + unreadable
  if (failed === 0 && invoices.length > 0) {
    return mode === 'first' ? { invoices, kind: 'billed' } : { invoices, kind: 'already_billed' }
  }
  return invoices.length > 0 ? { failed, invoices, kind: 'partial' } : { failed, kind: 'failed' }
}

const CENTS_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/

/** O faturamento devolve `numeric(14,2)` como texto; a conta é em centavos `bigint`, sem float. */
function toInvoice(
  invoice: Readonly<Record<string, unknown>>,
  dueDate: string,
): Invoices[number] | null {
  const total = String(invoice['totalAmount'] ?? '')
  const match = CENTS_PATTERN.exec(total)
  if (match === null) return null
  return {
    amountCents: BigInt(match[1] ?? '0') * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0'),
    dueDate,
    number: String(invoice['invoiceNumber'] ?? ''),
    takerName: String(invoice['customerName'] ?? ''),
  }
}
