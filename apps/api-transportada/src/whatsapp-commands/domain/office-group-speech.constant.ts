/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.7 (D4–D6) — as frases do bot no grupo do escritório, no padrão da spec 300 (`ícone *título*`, corpo,
 * `➡️ _Próximo passo:_`). Variáveis entram como `{{nome}}`, pelo `interpolateBotSpeech`. Ficam fora do grafo editável
 * (`BOT_SPEECH_DEFAULTS`) de propósito: o texto é contrato com o comando fechado do grupo (`sim CÓDIGO`, `faturar ...`).
 */
import { formatNextStep } from './whatsapp-message-format.policy.js'

/** Limite seguro de uma mensagem de WhatsApp texto simples; passou disso, a lista corta e diz "e mais K". */
export const OFFICE_SPEECH_MAX_CHARS = 1500
/** A prévia mostra até 10 números por motivo (igual ao `ISSUANCE_BLOCKED_NUMBERS_PER_REASON` da 144); o corte escalona. */
export const OFFICE_SPEECH_LIMIT_STEPS = [10, 5, 3, 1, 0] as const
export const OFFICE_SPEECH_EMITTERS_SHOWN = 20
export const OFFICE_SPEECH_ITEMS_SHOWN = 10
export const OFFICE_SPEECH_NAME_MAX = 32
export const OFFICE_SPEECH_REASON_MAX = 80
export const OFFICE_SPEECH_DETAIL_MAX = 24
/** Validade da oferta de fatura (D6). */
export const OFFICE_BILLING_OFFER_HOURS = 24

const next = (text: string): string => formatNextStep(text)
const REDO = next('mande o comando `emitir` de novo.')

export const OFFICE_SPEECH = {
  alreadyBilled: [
    '👍 *Esses CT-e já foram faturados.*',
    next('confira as faturas no painel.'),
  ].join('\n'),
  alreadyConfirmed: '👍 *Esse pedido já foi enviado.*',
  billedHeader: '🧾 *Faturado.*',
  billedInvoice: '• Fatura `{{number}}` · {{taker}} · R$ {{amount}} · vence em {{dueDate}}',
  billedFailures: '⚠️ {{count}} {{noun}}. Confira no painel.',
  billedNext: next('confira as faturas no painel.'),
  billingFailed: [
    '🚫 *Nenhuma fatura saiu.*',
    next('confira no painel, ou mande `faturar` de novo.'),
  ].join('\n'),
  billingForbidden: [
    '🔒 *O responsável do grupo não tem permissão para faturar.*',
    next('fature pelo painel, ou avise o administrador.'),
  ].join('\n'),
  billingOfferExpired: ['⌛ *A oferta de fatura venceu.*', next('fature pelo painel.')].join('\n'),
  billInvalidDays: [
    '🤔 *Vencimento inválido.* Escolha 7, 15 ou 30 dias.',
    next('responda `faturar CÓDIGO 15`, por exemplo.'),
  ].join('\n'),
  cancelled: '🛑 *Pedido cancelado.*',
  codeNotFound: [
    '🤔 *Não achei esse código.*',
    next('confira o código da prévia, ou mande o comando `emitir` de novo.'),
  ].join('\n'),
  confirmed: '✅ *Enviado.* Aviso aqui quando a SEFAZ responder.',
  confirmedFailures: '⚠️ {{count}} {{noun}}. Confira no painel.',
  confirmedNothing: ['🚫 *Nenhum documento saiu.*', next('confira no painel.')].join('\n'),
  confirmWithoutCode: [
    '🤔 *Faltou o código do pedido.*',
    next('responda `sim CÓDIGO`, com o código que veio na prévia.'),
  ].join('\n'),
  emitterIndexNone: 'Não há emitente com nota pendente.',
  emitterIndexOne: 'Só existe 1 emitente: use `emitente 1`.',
  emitterIndexRange: 'Escolha de 1 a {{count}}.',
  emitterIndexTitle: '🤔 *Esse emitente não existe.*',
  emitterIndexNext: next('mande de novo o comando com um emitente da lista.'),
  emitterLine: '*{{index}}* - {{name}} · final {{last4}}',
  emitterNameFallback: 'Emitente sem nome',
  expired: ['⌛ *Esse pedido venceu.* A prévia vale {{minutes}} minutos.', REDO].join('\n'),
  groupDisabled: [
    '🔒 *A emissão por este grupo está desligada.*',
    next('fale com o administrador.'),
  ].join('\n'),
  help: [
    '🤖 *Comandos do escritório*',
    '• `emitir 1520-1540` — prévia dos CT-e dessas notas (aceita lista: `1520, 1525`)',
    '• `sim CÓDIGO` — confirma a prévia',
    '• `faturar CÓDIGO 7`, `15` ou `30` — fatura os CT-e autorizados',
    next('mande `emitir` e os números das notas.'),
  ].join('\n'),
  inProgress: '⏳ *Esse pedido já está sendo enviado.* Aviso aqui quando a SEFAZ responder.',
  invalidDuplicate: ['🤔 *`{{detail}}` apareceu duas vezes.*', REDO].join('\n'),
  invalidDuplicateNoDetail: ['🤔 *Uma palavra apareceu duas vezes.*', REDO].join('\n'),
  invalidEmitter: [
    '🤔 *Emitente inválido: `{{detail}}`.* Use o número da lista, como `emitente 2`.',
    REDO,
  ].join('\n'),
  invalidEmitterNoDetail: [
    '🤔 *Emitente inválido.* Use o número da lista, como `emitente 2`.',
    REDO,
  ].join('\n'),
  invalidEmpty: [
    '🤔 *Faltaram os números das notas.*',
    next('mande `emitir 1520-1540` ou `emitir 1520, 1525`.'),
  ].join('\n'),
  invalidInverted: [
    '🤔 *A faixa `{{detail}}` está invertida.* Escreva do menor para o maior.',
    REDO,
  ].join('\n'),
  invalidInvertedNoDetail: [
    '🤔 *Uma faixa está invertida.* Escreva do menor para o maior.',
    REDO,
  ].join('\n'),
  invalidRangeTooLarge: [
    '🤔 *A faixa `{{detail}}` passa de {{max}} notas.* Divida em comandos menores.',
    REDO,
  ].join('\n'),
  invalidRangeTooLargeNoDetail: [
    '🤔 *Uma faixa passa de {{max}} notas.* Divida em comandos menores.',
    REDO,
  ].join('\n'),
  invalidSeries: ['🤔 *Série inválida: `{{detail}}`.* Use só o número, como `serie 1`.', REDO].join(
    '\n',
  ),
  invalidSeriesNoDetail: ['🤔 *Série inválida.* Use só o número, como `serie 1`.', REDO].join('\n'),
  invalidToken: [
    '🤔 *Não entendi `{{detail}}`.* Use só números e faixas, como `1520-1540`.',
    REDO,
  ].join('\n'),
  invalidTokenNoDetail: [
    '🤔 *Não entendi um dos itens.* Use só números e faixas, como `1520-1540`.',
    REDO,
  ].join('\n'),
  invalidTooMany: [
    '🤔 *Mais de {{max}} notas num comando.* Divida em comandos menores.',
    REDO,
  ].join('\n'),
  moreItems: '• e mais {{rest}}',
  needsEmitterNext: next(
    'mande de novo com o emitente, por exemplo `emitir 1520-1540 emitente 2`.',
  ),
  needsEmitterNumbers: 'Números: {{numbers}}',
  needsEmitterPlural: '🤔 *Esses números existem em mais de um emitente.*',
  needsEmitterSingular: '🤔 *Esse número existe em mais de um emitente.*',
  nothingToCancel: '🤔 *Não há pedido aberto seu aqui.*',
  processingFailed: [
    '⚠️ *Não consegui processar agora.*',
    next('tente de novo em instantes ou use o painel.'),
  ].join('\n'),
  rateLimited: [
    '⏳ *Calma.* Muitos pedidos seguidos.',
    next('espere 1 minuto e mande `emitir` de novo.'),
  ].join('\n'),
  notRequester: [
    '🔒 *Só quem pediu a emissão pode confirmar.*',
    next('peça a quem mandou o `emitir`, ou mande o seu.'),
  ].join('\n'),
  nothingToIssueNext: next('confira os números e mande `emitir` de novo.'),
  nothingToIssueTitle: '🚫 *Nenhuma dessas notas pode ser emitida agora.*',
  outsideAlreadyIssued: '• Já emitidas: {{numbers}}',
  outsideAmbiguous: '• Em mais de um emitente: {{numbers}}',
  outsideHeader: 'Fora do pedido:',
  outsideNfse: '• NFS-e (emita pelo painel): {{numbers}}',
  outsideNotFound: '• Não encontradas: {{numbers}}',
  previewBlockedCollapsed: '• {{count}} {{noun}} — confira o motivo no painel',
  previewBlockedHeader: 'Bloqueadas:',
  previewCte: '{{count}} CT-e para emitir.',
  previewNext: next('responda `sim {{code}}` em até {{minutes}} minutos. Só quem pediu confirma.'),
  previewNoProfileHeader: 'Sem perfil de emissão:',
  previewOrder: 'Pedido *{{code}}*',
  previewTitle: '📋 *Prévia da emissão*',
  responsibleChanged: [
    '⚠️ *O responsável do grupo mudou desde a prévia.* Nada foi emitido.',
    REDO,
  ].join('\n'),
  responsibleInvalid: [
    '🔒 *Este grupo está sem responsável ativo.*',
    next('avise o administrador.'),
  ].join('\n'),
  settlementAuthorized: '✅ {{count}} {{noun}}',
  settlementNoneAuthorized: 'Nenhum CT-e autorizado.',
  settlementNextNoBilling: next('fature pelo painel.'),
  settlementNextNothing: next('confira pelo painel.'),
  settlementOffer: '💰 *Faturar os {{count}} CT-e autorizados?*',
  settlementOfferNext: next(
    'responda `faturar {{code}} <7|15|30>`, com o vencimento em dias. Vale {{hours}} horas.',
  ),
  settlementOfferOne: '💰 *Faturar o CT-e autorizado?*',
  settlementPending: '⏳ {{count}} {{noun}}: ainda sem resposta da SEFAZ',
  settlementRejected: '❌ {{count}} {{noun}}:',
  settlementRejectedLine: '• NF {{number}}: {{reason}}',
  settlementReasonFallback: 'sem motivo informado',
  settlementTitle: '📊 *Resumo da emissão*',
  superseded: ['⚠️ *As notas mudaram desde a prévia, e nada foi emitido.*', REDO].join('\n'),
} as const
