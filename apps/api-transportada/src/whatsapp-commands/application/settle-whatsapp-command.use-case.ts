/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 144 T014 — a liquidação (D6.4–D6.6). Quem detecta é o worker; quem decide é esta função, que
 * recalcula o estado de cada documento pelo banco antes de tocar em fatura. A fatura sai **em nome
 * de quem confirmou**, depois de revalidar que a membership dele ainda está ativa e ainda fatura: sem
 * isso, um usuário suspenso entre a confirmação e a liquidação faturaria por procuração.
 *
 * O tomador de cada CT-e sai do grupo congelado na prévia, nunca de uma reclassificação: depois da
 * emissão as notas estão vinculadas, e reclassificar daria outro resultado. Ele coincide com o que o
 * faturamento lê (`buildBillingTakerJoin`) porque os dois resolvem o mesmo `taker` do perfil sobre o
 * mesmo participante da nota — `0` é o emitente, `3` o destinatário.
 */
import type { CreateBillingInvoiceInput } from '../../billing/application/billing.use-case.js'
import { SERVICE_COMPANY_ROLES } from '../../database/identity.schema.js'
import type { WhatsAppCommandSettlementCode } from '../../database/whatsapp-command.schema.js'
import type { AuthorizationService } from '../../identity/application/authorization.service.js'
import type { AuthenticatedContext, CompanyContext } from '../../identity/domain/tenant-context.js'
import { safeLogError, safeLogInfo } from '../../logging/safe-logger.service.js'
import { ApiError } from '../../shared/api.error.js'
import type { ApiLogger } from '../../shared/api.types.js'
import { normalizeTaxId } from '../../shared/tax-id.service.js'
import {
  buildIssuanceGroups,
  describeIssuanceGroup,
} from '../domain/issuance-confirmation.policy.js'
import { buildBillingInvoiceIdempotencyKey } from '../domain/issuance-idempotency.policy.js'
import { OFFICE_BILLING_OFFER_HOURS } from '../domain/office-group-speech.constant.js'
import { speakOfficeGroupSettlement } from '../domain/office-group-speech.policy.js'
import {
  computeNextSettlementAttemptAt,
  hasExhaustedSettlementAttempts,
  toSettlementErrorCode,
} from '../domain/whatsapp-command-settlement-retry.policy.js'
import {
  classifyWhatsAppCommandDocument,
  decideWhatsAppCommandSettlement,
  type WhatsAppCommandDocumentOutcome,
  type WhatsAppCommandSettlementVerdict,
} from '../domain/whatsapp-command-settlement.policy.js'
import type {
  ConfirmDocumentSelectionOutcome,
  DocumentSelectionConfirmation,
} from './confirm-document-selection.use-case.js'
import {
  buildWhatsAppCommandSettlementSummary,
  type SettlementBillingFailure,
  type SettlementFailedGroup,
  type SettlementInvoice,
} from './whatsapp-command-settlement-summary.service.js'
import type {
  SettlementCteDocument,
  SettlementNfseInvoice,
  WhatsAppCommandSettlementReaderPort,
} from './whatsapp-command-settlement.port.js'
import type {
  WhatsAppCommandJournalStep,
  WhatsAppCommandRepositoryPort,
  WhatsAppCommandRequest,
  WhatsAppCommandSettlementOutcome,
  WhatsAppCommandSettlingStatus,
} from './whatsapp-command.port.js'

const BILLING_CREATE_POLICY = { permission: 'billing.create', scope: 'company' } as const
const TAKER_MISSING = 'WHATSAPP_COMMAND_TAKER_MISSING'
const UNKNOWN_GROUP_LABEL = 'Grupo do pedido'
const REQUEST_PREFIX_LENGTH = 8
const HOUR_MS = 3_600_000
/** Sem documento, nota nem motivo: não se sabe se quem confirmou ainda tem acesso (T014b M2). */
const SETTLEMENT_FAILED_MESSAGE = (requestId: string): string =>
  `Não consegui concluir o pedido ${requestId.slice(0, REQUEST_PREFIX_LENGTH)}. Confira os documentos no painel.`

export type SettleWhatsAppCommandDependencies = Readonly<{
  authorization: Pick<AuthorizationService, 'authorize'>
  billing: Readonly<{
    create(input: CreateBillingInvoiceInput): Promise<Readonly<Record<string, unknown>>>
  }>
  clock: () => Date
  commands: Pick<
    WhatsAppCommandRepositoryPort,
    | 'abandonSettlement'
    | 'deferSettlement'
    | 'findById'
    | 'listJournal'
    | 'markSettled'
    | 'recordJournalStep'
  >
  documents: WhatsAppCommandSettlementReaderPort
  logger: ApiLogger
  /**
   * Spec 355: o grupo do escritório do pedido `evolution_group`. Ausente (ou grupo apagado), o pedido liquida sem oferta e sem
   * entrega: o resultado fica no painel.
   */
  officeGroups?: Readonly<{
    findOfficeGroup(input: {
      readonly companyId: string
      readonly groupJid: string
    }): Promise<null | { readonly enabled: boolean }>
  }>
  /** Membership ativa + empresa ativa + permissões, pelo mesmo caminho do canal; `null` é recusa. */
  resolveActor(input: {
    readonly companyId: string
    readonly userId: string
  }): Promise<AuthenticatedContext<CompanyContext> | null>
  resume: DocumentSelectionConfirmation['resume']
}>

export type SettleWhatsAppCommandInput = Readonly<{
  companyId: string
  correlationId: string
  requestId: string
}>

/** Para onde o worker leva o resumo: o chat do ator (Meta, 144), o grupo (jid) ou lugar nenhum (spec 355). */
export type SettlementDelivery = 'actor_meta' | 'none' | Readonly<{ group: string }>

export type SettleWhatsAppCommandOutcome =
  | Readonly<{ kind: 'already_settled' }>
  /** T020 (B2): lançou fora do domínio; a varredura só volta a ele depois do recuo. */
  | Readonly<{ kind: 'deferred' }>
  | Readonly<{ kind: 'not_found' }>
  | Readonly<{ kind: 'resumed'; result: ConfirmDocumentSelectionOutcome['kind'] }>
  | Readonly<{
      kind: 'settled'
      /** Só a oferta de fatura do grupo (T4.2): o código curto e quantos CT-e autorizados ela cobre. */
      billingOffer?: Readonly<{ count: number; shortCode: string }> | undefined
      /** Ausente no canal Meta (144): ele é `actor_meta`. No grupo, o worker lê `delivery`, nunca a `message`. */
      delivery?: SettlementDelivery | undefined
      /** O resumo do pedido do grupo, pronto para o worker enviar; só com `delivery = { group }`. */
      groupMessage?: Readonly<{ mentionRequester: boolean; text: string }> | undefined
      /** Ausente quando o ator perdeu o acesso: o resumo não sai para ele (T014b). Sempre ausente no grupo. */
      message: string | undefined
      settlementOutcome: WhatsAppCommandSettlementCode
      status: WhatsAppCommandSettlementOutcome
    }>
  | Readonly<{ kind: 'waiting' }>

export type SettleWhatsAppCommand = (
  input: SettleWhatsAppCommandInput,
) => Promise<SettleWhatsAppCommandOutcome>

type Deps = SettleWhatsAppCommandDependencies

export type SettlementSnapshot = Readonly<{
  ctes: readonly SettlementCteDocument[]
  failedGroups: readonly SettlementFailedGroup[]
  nfse: readonly SettlementNfseInvoice[]
  outcomes: readonly WhatsAppCommandDocumentOutcome[]
}>

export type BillingResult = Readonly<{
  failures: readonly SettlementBillingFailure[]
  invoices: readonly SettlementInvoice[]
}>

/** O que a fatura precisa: o caso de uso de faturamento e o diário. O `faturar` do grupo (T4.3) monta só isto. */
export type BillingDeps = Pick<Deps, 'billing'> & {
  readonly commands: Pick<Deps['commands'], 'recordJournalStep'>
}

const NO_BILLING: BillingResult = { failures: [], invoices: [] }

export function createSettleWhatsAppCommandUseCase(deps: Deps): SettleWhatsAppCommand {
  return (input) => settle(deps, input)
}

async function settle(
  deps: Deps,
  input: SettleWhatsAppCommandInput,
): Promise<SettleWhatsAppCommandOutcome> {
  const request = await deps.commands.findById({ companyId: input.companyId, id: input.requestId })
  if (request === undefined) return { kind: 'not_found' }
  const work = { correlationId: input.correlationId, request }
  switch (request.status) {
    case 'confirming':
    case 'dispatched': {
      const settling = { ...work, fromStatus: request.status }
      return withSettlementRetry(deps, settling, () =>
        request.status === 'confirming' ? resumeStuck(deps, work) : settleDispatched(deps, work),
      )
    }
    case 'settled':
    case 'settled_partial':
      return { kind: 'already_settled' }
    case 'expired':
    case 'previewed':
    case 'superseded':
      return { kind: 'not_found' }
  }
}

/**
 * A retomada da T013, e só daqui: o toque em ✅ Confirmar num `confirming` não retoma. Quem
 * serializa as execuções é a linha de `job_executions` da rotina — duas batidas não correm juntas.
 */
async function resumeStuck(
  deps: Deps,
  input: { readonly correlationId: string; readonly request: WhatsAppCommandRequest },
): Promise<SettleWhatsAppCommandOutcome> {
  const { request } = input
  const verdict = decideWhatsAppCommandSettlement({
    confirmedAt: request.confirmedAt,
    documents: [],
    now: deps.clock(),
    status: request.status,
  })
  if (verdict !== 'resume') return { kind: 'waiting' }

  const actor = await resolveHumanActor(deps, request)
  const metadata = logMetadata(input)
  if (actor === null) return closeDeniedResume(deps, input)
  // O pedido do grupo só abre com o mesmo grupo e telefone (spec 355): sai do próprio pedido, nunca de fora.
  const requester =
    request.channel === 'evolution_group' &&
    request.groupJid !== undefined &&
    request.requesterPhone !== undefined
      ? { groupJid: request.groupJid, phone: request.requesterPhone }
      : undefined
  const result = await deps.resume({
    actor,
    requestId: request.id,
    ...(requester === undefined ? {} : { requester }),
  })
  safeLogInfo({
    logger: deps.logger,
    message: 'whatsapp.command.resumed',
    metadata: { ...metadata, result: result.kind },
  })
  if (result.kind === 'forbidden') return closeDeniedResume(deps, input)
  return { kind: 'resumed', result: result.kind }
}

/**
 * T020 (B2): ator recusado na retomada é estado final, não espera. Em `confirming` para sempre, o
 * pedido voltava a cada batida no topo da varredura e, somando o teto, calava a fila inteira. Sem
 * resumo, pela mesma razão da liquidação (T014b M2).
 */
async function closeDeniedResume(
  deps: Deps,
  input: { readonly correlationId: string; readonly request: WhatsAppCommandRequest },
): Promise<SettleWhatsAppCommandOutcome> {
  const settlementOutcome = 'actor_not_authorized'
  const status = 'settled_partial'
  const marked = await deps.commands.markSettled({
    companyId: input.request.companyId,
    fromStatus: 'confirming',
    id: input.request.id,
    now: deps.clock(),
    outcome: status,
    settlementOutcome,
  })
  if (!marked) return { kind: 'already_settled' }
  safeLogInfo({
    logger: deps.logger,
    message: 'whatsapp.command.resume_denied',
    metadata: logMetadata(input),
  })
  return { kind: 'settled', message: undefined, settlementOutcome, status }
}

/**
 * T020 (B2): erro fora do domínio não sobe para o worker, que o chamaria de novo a cada batida. A
 * tentativa é contada, o pedido recua e, esgotado o limite, encerra com trilha — nunca é apagado.
 * É o "retry com limite" que o catch local admite (`code-standart.md` §7).
 */
type SettlingWork = Readonly<{
  correlationId: string
  fromStatus: WhatsAppCommandSettlingStatus
  request: WhatsAppCommandRequest
}>

async function withSettlementRetry(
  deps: Deps,
  input: SettlingWork,
  work: () => Promise<SettleWhatsAppCommandOutcome>,
): Promise<SettleWhatsAppCommandOutcome> {
  try {
    return await work()
  } catch (error) {
    return recordSettlementFailure(deps, { ...input, error })
  }
}

async function recordSettlementFailure(
  deps: Deps,
  input: SettlingWork & Readonly<{ error: unknown }>,
): Promise<SettleWhatsAppCommandOutcome> {
  const { fromStatus, request } = input
  const attempts = request.settlementAttempts + 1
  const errorCode = toSettlementErrorCode(input.error)
  const now = deps.clock()
  const reference = { companyId: request.companyId, id: request.id }
  safeLogError({
    logger: deps.logger,
    message: 'whatsapp.command.settlement_failed',
    metadata: { ...logMetadata(input), attempts: String(attempts), errorCode },
  })
  if (!hasExhaustedSettlementAttempts(attempts)) {
    const nextSettlementAt = computeNextSettlementAttemptAt({ attempts, now })
    await deps.commands.deferSettlement({
      ...reference,
      attempts,
      errorCode,
      fromStatus,
      nextSettlementAt,
      now,
    })
    return { kind: 'deferred' }
  }
  const abandoned = await deps.commands.abandonSettlement({
    ...reference,
    actorUserId: request.actorUserId,
    attempts,
    correlationId: input.correlationId,
    errorCode,
    fromStatus,
    now,
  })
  if (!abandoned) return { kind: 'already_settled' }
  // Pedido do grupo nunca cai no chat Meta pessoal do responsável: sem mensagem e sem entrega (spec 355).
  if (request.channel === 'evolution_group') {
    return {
      delivery: 'none',
      kind: 'settled',
      message: undefined,
      settlementOutcome: 'settlement_failed',
      status: 'settled_partial',
    }
  }
  return {
    kind: 'settled',
    message: SETTLEMENT_FAILED_MESSAGE(request.id),
    settlementOutcome: 'settlement_failed',
    status: 'settled_partial',
  }
}

async function settleDispatched(
  deps: Deps,
  input: { readonly correlationId: string; readonly request: WhatsAppCommandRequest },
): Promise<SettleWhatsAppCommandOutcome> {
  const { request } = input
  const snapshot = await readSnapshot(deps, request)
  const verdict = decideWhatsAppCommandSettlement({
    confirmedAt: request.confirmedAt,
    documents: snapshot.outcomes,
    now: deps.clock(),
    status: request.status,
  })
  if (verdict === 'wait') return { kind: 'waiting' }
  // Spec 355: o pedido do grupo nunca fatura aqui (sem vencimento congelado); quem fatura é o `faturar <código> <dias>`.
  if (request.channel === 'evolution_group') {
    return settleOfficeGroupRequest(deps, { ...input, snapshot, verdict })
  }

  const canBill = await revalidateActor(deps, request)
  const billing = canBill
    ? await billAuthorizedCtes(deps, { ...input, dueDate: request.dueDate, snapshot })
    : NO_BILLING
  const settlementOutcome = resolveSettlementCode({ billing, canBill, verdict })
  return finish(deps, { ...input, billing, settlementOutcome, snapshot })
}

export async function readSnapshot(
  deps: Pick<Deps, 'documents'> & { readonly commands: Pick<Deps['commands'], 'listJournal'> },
  request: WhatsAppCommandRequest,
): Promise<SettlementSnapshot> {
  const { companyId } = request
  const journal = await deps.commands.listJournal({ companyId, requestId: request.id })
  const issuing = journal.filter((step) => step.documentKind !== 'billing_invoice')
  const batchIds = documentIdsOf(issuing, 'cte_batch')
  const invoiceIds = documentIdsOf(issuing, 'nfse_invoice')
  const [ctes, nfse] = await Promise.all([
    batchIds.length === 0 ? [] : deps.documents.readCteDocuments({ batchIds, companyId }),
    invoiceIds.length === 0 ? [] : deps.documents.readNfseInvoices({ companyId, invoiceIds }),
  ])
  const failedSteps = issuing.filter((step) => step.status === 'failed')
  const unstartedSteps = issuing.filter((step) => step.status === 'pending')
  return {
    ctes,
    failedGroups: describeFailedSteps(request, failedSteps),
    nfse,
    outcomes: [
      ...ctes.map((cte) => classifyWhatsAppCommandDocument(cte.status)),
      ...nfse.map((invoice) => classifyWhatsAppCommandDocument(invoice.status)),
      ...failedSteps.map(() => 'failure' as const),
      ...unstartedSteps.map(() => 'pending' as const),
    ],
  }
}

function documentIdsOf(
  steps: readonly WhatsAppCommandJournalStep[],
  kind: WhatsAppCommandJournalStep['documentKind'],
): string[] {
  return steps.flatMap((step) =>
    step.documentKind === kind && step.status !== 'failed' && step.documentId !== undefined
      ? [step.documentId]
      : [],
  )
}

function describeFailedSteps(
  request: WhatsAppCommandRequest,
  steps: readonly WhatsAppCommandJournalStep[],
): SettlementFailedGroup[] {
  const groups = buildIssuanceGroups({
    classification: request.classification,
    requestId: request.id,
  })
  const labelByStep = new Map(
    (groups ?? []).map((group) => [
      `${group.kind}:${group.groupKey}`,
      describeIssuanceGroup(group),
    ]),
  )
  return steps.map((step) => ({
    label: labelByStep.get(`${step.documentKind}:${step.groupKey}`) ?? UNKNOWN_GROUP_LABEL,
    reason: step.lastErrorCode ?? 'WHATSAPP_COMMAND_STEP_FAILED',
  }))
}

/**
 * T014b (B2): o ator é sempre gente. Papel de serviço é recusa, como no canal
 * (`resolve-whatsapp-actor.use-case.ts`) — defesa para a linha que um dia nascer do serviço.
 */
async function resolveHumanActor(
  deps: Deps,
  request: WhatsAppCommandRequest,
): Promise<AuthenticatedContext<CompanyContext> | null> {
  return resolveHumanActorForUser(deps.resolveActor, {
    companyId: request.companyId,
    userId: request.actorUserId,
  })
}

/** O mesmo recorte para quem não tem pedido ainda: o responsável do grupo do escritório (spec 355). */
export async function resolveHumanActorForUser(
  resolveActor: SettleWhatsAppCommandDependencies['resolveActor'],
  input: { readonly companyId: string; readonly userId: string },
): Promise<AuthenticatedContext<CompanyContext> | null> {
  const actor = await resolveActor(input)
  if (actor === null) return null
  return actor.scope.roles.some((role) => SERVICE_COMPANY_ROLES.includes(role)) ? null : actor
}

/** Pelo mesmo `authorize` do router: ativa, na empresa do pedido, e ainda com `billing.create`. */
async function revalidateActor(deps: Deps, request: WhatsAppCommandRequest): Promise<boolean> {
  const actor = await resolveHumanActor(deps, request)
  return actor !== null && canBillAs(deps, actor)
}

export function canBillAs(
  deps: Pick<Deps, 'authorization'>,
  actor: AuthenticatedContext<CompanyContext>,
): boolean {
  try {
    deps.authorization.authorize(actor, BILLING_CREATE_POLICY)
    return true
  } catch {
    return false
  }
}

/** O vencimento é parâmetro: a Meta passa o do pedido; o `faturar` do grupo passa o que o responsável escolheu (T4.3). */
export async function billAuthorizedCtes(
  deps: BillingDeps,
  input: {
    readonly correlationId: string
    readonly dueDate: string | undefined
    readonly request: WhatsAppCommandRequest
    readonly snapshot: SettlementSnapshot
  },
): Promise<BillingResult> {
  const { request } = input
  const { groups, missingTaker } = groupAuthorizedByTaker(request, input.snapshot.ctes)
  const missing: SettlementBillingFailure[] =
    missingTaker > 0 ? [{ code: TAKER_MISSING, takerTaxId: undefined }] : []
  if (groups.size === 0) return { failures: missing, invoices: [] }

  const { dueDate } = input
  // A prévia não congela CT-e sem vencimento: pedido com CT-e e sem data não existe.
  if (dueDate === undefined) throw new Error('WHATSAPP_COMMAND_DUE_DATE_MISSING')
  const ordered = [...groups].toSorted(([left], [right]) => left.localeCompare(right))
  // Em série de propósito: o faturamento já se serializa pela trava consultiva da empresa, e em paralelo cada fatura segurava uma conexão esperando a trava — no pool pequeno do CI isso travou o AC6 até o timeout.
  const results: Awaited<ReturnType<typeof billTaker>>[] = []
  for (const [takerTaxId, cteDocumentIds] of ordered) {
    results.push(await billTaker(deps, { ...input, cteDocumentIds, dueDate, takerTaxId }))
  }
  return {
    failures: [...missing, ...results.flatMap((result) => ('code' in result ? [result] : []))],
    invoices: results.flatMap((result) => ('count' in result ? [result] : [])),
  }
}

/**
 * Só CT-e autorizado com documento fiscal. O que já está numa fatura ativa de **outra** chave fica
 * de fora (o painel faturou antes); o que está na fatura da própria chave entra, porque é o replay.
 */
function groupAuthorizedByTaker(
  request: WhatsAppCommandRequest,
  ctes: readonly SettlementCteDocument[],
): { readonly groups: Map<string, string[]>; readonly missingTaker: number } {
  const takerByDocument = new Map(
    request.classification.flatMap((entry) =>
      typeof entry.takerTaxId === 'string' && entry.takerTaxId.length > 0
        ? [[entry.documentId, normalizeTaxId(entry.takerTaxId)] as const]
        : [],
    ),
  )
  const groups = new Map<string, string[]>()
  let missingTaker = 0
  for (const cte of ctes) {
    if (classifyWhatsAppCommandDocument(cte.status) !== 'success') continue
    if (cte.cteDocumentId === undefined) continue
    const takerTaxId = takerByDocument.get(cte.nfeDocumentId)
    if (takerTaxId === undefined) {
      missingTaker += 1
      continue
    }
    const key = buildBillingInvoiceIdempotencyKey({ requestId: request.id, takerTaxId })
    if (cte.invoiceIdempotencyKey !== undefined && cte.invoiceIdempotencyKey !== key) continue
    groups.set(takerTaxId, [...(groups.get(takerTaxId) ?? []), cte.cteDocumentId])
  }
  return { groups, missingTaker }
}

/** Erro de domínio fica no diário com o código e não derruba o outro tomador; o resto sobe. */
async function billTaker(
  deps: BillingDeps,
  input: {
    readonly correlationId: string
    readonly cteDocumentIds: readonly string[]
    readonly dueDate: string
    readonly request: WhatsAppCommandRequest
    readonly takerTaxId: string
  },
): Promise<SettlementBillingFailure | SettlementInvoice> {
  const { request, takerTaxId } = input
  const idempotencyKey = buildBillingInvoiceIdempotencyKey({ requestId: request.id, takerTaxId })
  const step = {
    companyId: request.companyId,
    documentKind: 'billing_invoice' as const,
    groupKey: takerTaxId,
    idempotencyKey,
    requestId: request.id,
  }
  try {
    const invoice = await deps.billing.create({
      context: { companyId: request.companyId, userId: request.actorUserId },
      correlationId: input.correlationId,
      cteDocumentIds: input.cteDocumentIds,
      dueDate: input.dueDate,
      idempotencyKey,
    })
    await deps.commands.recordJournalStep({
      ...step,
      documentId: requireInvoiceId(invoice),
      status: 'created',
    })
    return { count: input.cteDocumentIds.length, takerTaxId }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error
    await deps.commands.recordJournalStep({ ...step, errorCode: error.code, status: 'failed' })
    return { code: error.code, takerTaxId }
  }
}

function requireInvoiceId(invoice: Readonly<Record<string, unknown>>): string {
  const { id } = invoice
  if (typeof id !== 'string' || id.length === 0) throw new Error('BILLING_INVOICE_ID_MISSING')
  return id
}

type OfficeGroupSettlementWork = Readonly<{
  correlationId: string
  request: WhatsAppCommandRequest
  snapshot: SettlementSnapshot
  verdict: WhatsAppCommandSettlementVerdict
}>

/**
 * Spec 355 (T3.1 item 4): liquida o pedido do grupo com o mesmo critério da 144 e nunca fatura. A oferta de 24 h é gravada no
 * MESMO UPDATE do `markSettled`, e só com CT-e autorizado, grupo existente e ativo e responsável (revalidado) com `billing.create`.
 * O resumo vai ao grupo, nunca ao chat Meta do responsável; sem grupo ativo o pedido fica liquidado e o resultado, no painel.
 */
async function settleOfficeGroupRequest(
  deps: Deps,
  input: OfficeGroupSettlementWork,
): Promise<SettleWhatsAppCommandOutcome> {
  const { request, snapshot } = input
  const { groupJid } = request
  const actor = await resolveHumanActor(deps, request)
  const group =
    groupJid === undefined
      ? null
      : ((await deps.officeGroups?.findOfficeGroup({ companyId: request.companyId, groupJid })) ??
        null)
  const groupOpen = group?.enabled === true && groupJid !== undefined
  const authorized = snapshot.ctes.filter(
    (document) =>
      classifyWhatsAppCommandDocument(document.status) === 'success' &&
      document.cteDocumentId !== undefined,
  ).length
  const now = deps.clock()
  const offerable =
    actor !== null &&
    canBillAs(deps, actor) &&
    groupOpen &&
    authorized > 0 &&
    request.shortCode !== undefined
  const billingOffer =
    offerable && request.shortCode !== undefined
      ? { count: authorized, shortCode: request.shortCode }
      : undefined
  const settlementOutcome: WhatsAppCommandSettlementCode =
    actor === null
      ? 'actor_not_authorized'
      : resolveSettlementCode({ billing: NO_BILLING, canBill: true, verdict: input.verdict })
  const status = settlementOutcome === 'completed' ? 'settled' : 'settled_partial'
  const marked = await deps.commands.markSettled({
    ...(billingOffer === undefined
      ? {}
      : {
          billingOffer: {
            expiresAt: new Date(now.getTime() + OFFICE_BILLING_OFFER_HOURS * HOUR_MS),
          },
        }),
    companyId: request.companyId,
    id: request.id,
    now,
    outcome: status,
    settlementOutcome,
  })
  if (!marked) return { kind: 'already_settled' }

  safeLogInfo({
    logger: deps.logger,
    message: 'whatsapp.command.settled',
    metadata: {
      ...logMetadata(input),
      ...countOutcomes(snapshot, NO_BILLING),
      channel: request.channel,
      offered: String(billingOffer !== undefined),
      settlementOutcome,
      status,
    },
  })
  // Quem perdeu o acesso não recebe o que o pedido produziu (T014b M2), nem no grupo.
  if (actor === null || !groupOpen) {
    return { delivery: 'none', kind: 'settled', message: undefined, settlementOutcome, status }
  }
  const speech = speakOfficeGroupSettlement({
    authorized,
    billingOffer: billingOffer === undefined ? undefined : { code: billingOffer.shortCode },
    pending: snapshot.outcomes.filter((outcome) => outcome === 'pending').length,
    rejected: describeRejected(snapshot),
  })
  return {
    billingOffer,
    delivery: { group: groupJid },
    groupMessage: speech,
    kind: 'settled',
    message: undefined,
    settlementOutcome,
    status,
  }
}

/** Número da nota e motivo da SEFAZ; passo que não saiu entra pelo rótulo do grupo e o código. */
function describeRejected(snapshot: SettlementSnapshot): { number: string; reason: string }[] {
  const failed = snapshot.ctes
    .filter((document) => classifyWhatsAppCommandDocument(document.status) === 'failure')
    .map((document) => ({
      number: document.nfeNumber,
      reason:
        document.status === 'cancelled'
          ? 'CT-e cancelado'
          : [document.errorCode, document.errorCause]
              .filter((part) => part !== undefined)
              .join(' — '),
    }))
  return [
    ...failed,
    ...snapshot.failedGroups.map((group) => ({ number: group.label, reason: group.reason })),
  ]
}

function resolveSettlementCode(input: {
  readonly billing: BillingResult
  readonly canBill: boolean
  readonly verdict: WhatsAppCommandSettlementVerdict
}): WhatsAppCommandSettlementCode {
  if (!input.canBill) return 'actor_not_authorized'
  if (input.billing.failures.length > 0) return 'billing_failed'
  return input.verdict === 'settle_partial' ? 'timed_out' : 'completed'
}

async function finish(
  deps: Deps,
  input: {
    readonly billing: BillingResult
    readonly correlationId: string
    readonly request: WhatsAppCommandRequest
    readonly settlementOutcome: WhatsAppCommandSettlementCode
    readonly snapshot: SettlementSnapshot
  },
): Promise<SettleWhatsAppCommandOutcome> {
  const { billing, request, settlementOutcome, snapshot } = input
  const status = settlementOutcome === 'completed' ? 'settled' : 'settled_partial'
  const marked = await deps.commands.markSettled({
    companyId: request.companyId,
    id: request.id,
    now: deps.clock(),
    outcome: status,
    settlementOutcome,
  })
  if (!marked) return { kind: 'already_settled' }

  safeLogInfo({
    logger: deps.logger,
    message: 'whatsapp.command.settled',
    metadata: {
      ...logMetadata(input),
      ...countOutcomes(snapshot, billing),
      settlementOutcome,
      status,
    },
  })
  /**
   * T014b (M2): quem perdeu o acesso não recebe o que o pedido produziu — nem lista de documentos,
   * nem número de nota, nem motivo da SEFAZ, nem final de tomador. O desfecho já está gravado.
   */
  if (settlementOutcome === 'actor_not_authorized') {
    return { kind: 'settled', message: undefined, settlementOutcome, status }
  }
  const message = buildWhatsAppCommandSettlementSummary({
    billingFailures: billing.failures,
    ctes: snapshot.ctes,
    dueDate: request.dueDate,
    failedGroups: snapshot.failedGroups,
    invoices: billing.invoices,
    nfse: snapshot.nfse,
    requestId: request.id,
    settlementOutcome,
  })
  return { kind: 'settled', message, settlementOutcome, status }
}

/** Só identificadores opacos: o resumo, o número da nota e o documento do tomador não entram. */
function logMetadata(input: {
  readonly correlationId: string
  readonly request: WhatsAppCommandRequest
}): Record<string, string> {
  return {
    companyId: input.request.companyId,
    correlationId: input.correlationId,
    requestId: input.request.id,
  }
}

function countOutcomes(snapshot: SettlementSnapshot, billing: BillingResult) {
  const count = (outcome: WhatsAppCommandDocumentOutcome) =>
    snapshot.outcomes.filter((candidate) => candidate === outcome).length
  return {
    billingFailures: billing.failures.length,
    failed: count('failure'),
    invoices: billing.invoices.length,
    pending: count('pending'),
    succeeded: count('success'),
  }
}
