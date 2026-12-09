/* Copyright (c) 2026 Ada Technology. MIT License. */
import type {
  ProofExport,
  ProofExportBatch,
  ProofExportPreview,
  ProofExportStatus,
} from '@/modules/shared/portal.types'

export const PROOF_EXPORT_POLL_MS = 3_000

export const PROOF_EXPORT_STATUS_LABELS: Readonly<Record<ProofExportStatus, string>> = {
  expired: 'Expirado',
  failed: 'Falhou',
  generating: 'Gerando',
  pending: 'Na fila',
  ready: 'Pronto',
}

const FAILURE_MESSAGES: Readonly<Record<string, string>> = {
  GENERATION_ABANDONED: 'A geração foi interrompida. Gere de novo.',
  GENERATION_FAILED: 'Não foi possível gerar o PDF. Gere de novo.',
  NO_PROOFS: 'Nenhum comprovante de entrega neste período.',
  PDF_TOO_LARGE: 'O PDF ficou grande demais. Escolha um período menor.',
}

const FAILURE_FALLBACK = 'Não foi possível gerar o PDF. Gere de novo.'

/** Enquanto há pedido na fila ou sendo gerado, a lista se atualiza sozinha. */
export function hasProofExportInProgress(exports: readonly ProofExport[]): boolean {
  return exports.some((item) => item.status === 'pending' || item.status === 'generating')
}

export function proofExportFailureMessage(failureCode: string | null): string {
  return (failureCode !== null ? FAILURE_MESSAGES[failureCode] : undefined) ?? FAILURE_FALLBACK
}

export function canDownloadProofExport(item: ProofExport): boolean {
  return item.status === 'ready'
}

export function canRetryProofExport(item: ProofExport): boolean {
  return item.status === 'failed' || item.status === 'expired'
}

function formatDay(value: string): string {
  const [year, month, day] = value.slice(0, 10).split('-')
  return year === undefined || month === undefined || day === undefined
    ? value
    : `${day}/${month}/${year}`
}

/** Ordem de "Meus PDFs": lote do menor para o maior (pedido sem lote por último); no mesmo lote, o mais novo primeiro. */
export function sortProofExportsByBatch(items: readonly ProofExport[]): readonly ProofExport[] {
  return [...items].sort((a, b) => {
    const left = a.filter.batch ?? Number.POSITIVE_INFINITY
    const right = b.filter.batch ?? Number.POSITIVE_INFINITY
    if (left !== right) return left < right ? -1 : 1
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
  })
}

/** "01/11/2026 a 30/11/2026"; sem datas, o pedido cobriu todo o período. */
export function proofExportRangeLabel(from: string | null, until: string | null): string {
  if (from === null && until === null) return 'Todo o período'
  if (from !== null && until !== null) return `${formatDay(from)} a ${formatDay(until)}`
  return from !== null ? `A partir de ${formatDay(from)}` : `Até ${formatDay(until ?? '')}`
}

export function proofExportPeriodLabel(item: ProofExport): string {
  return proofExportRangeLabel(item.filter.from, item.filter.until)
}

export function proofExportRequestedMessage(): string {
  return 'Pedido recebido. Acompanhe em "Meus PDFs".'
}

export function proofExportErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null
  if (code === 'CONTRACTOR_DELIVERY_PROOFS_EMPTY') {
    return 'Nenhum comprovante de entrega neste período.'
  }
  if (code === 'CONTRACTOR_PROOF_EXPORT_TOO_LARGE') {
    return 'Há comprovantes demais neste filtro. Escolha um período menor.'
  }
  if (code === 'CONTRACTOR_PROOF_EXPORT_TOO_MANY_IN_FLIGHT') {
    return 'Você já tem 3 PDFs sendo gerados. Aguarde um terminar em "Meus PDFs".'
  }
  const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : 0
  if (status === 429) return 'Muitos pedidos seguidos. Tente de novo em alguns minutos.'

  return 'Não foi possível pedir o PDF agora. Tente de novo.'
}

/** Tamanhos de lote que o cliente escolhe; o teto do PDF (100 fotos) vem da prévia e limita a lista. */
export const PROOF_EXPORT_BATCH_SIZE_OPTIONS: readonly number[] = [25, 50, 100]

/** Espera antes de tentar de novo um lote que o servidor recusou por excesso de pedidos seguidos. */
export const PROOF_EXPORT_RETRY_WAIT_MS = 5_000
export const PROOF_EXPORT_RATE_LIMIT_WAIT_MS = 30_000

export function proofExportBatchSizeOptions(maxBatchSize: number): readonly number[] {
  return PROOF_EXPORT_BATCH_SIZE_OPTIONS.filter((size) => size <= maxBatchSize)
}

/** "Comprovantes 201 a 300" do lote 3 de 100; o último lote vai até o total. */
export function proofExportBatchRange(
  batch: ProofExportBatch,
  proofCount: number,
): Readonly<{ from: number; until: number }> {
  const from = (batch.index - 1) * batch.size + 1
  return { from, until: Math.min(proofCount, batch.index * batch.size) }
}

export function proofExportBatchLabel(
  batch: ProofExportBatch,
  preview: Pick<ProofExportPreview, 'batchCount' | 'proofCount'>,
): string {
  const range = proofExportBatchRange(batch, preview.proofCount)
  return `Lote ${batch.index} de ${preview.batchCount} · comprovantes ${range.from} a ${range.until}`
}

/** Os lotes que o cliente quer: todos, ou só o escolhido. */
export function proofExportBatchesToRequest(
  preview: Pick<ProofExportPreview, 'batchCount' | 'batchSize'>,
  chosen: number | 'all',
): readonly ProofExportBatch[] {
  const size = preview.batchSize
  if (chosen !== 'all')
    return chosen >= 1 && chosen <= preview.batchCount ? [{ index: chosen, size }] : []
  return Array.from({ length: preview.batchCount }, (_, offset) => ({ index: offset + 1, size }))
}

/**
 * Diz o que o botão vai gerar. Só devolve texto quando um lote avulso foi escolhido num total maior que um:
 * foi assim que um cliente pediu só o último lote e achou que faltavam os outros.
 */
export function proofExportSingleBatchNotice(
  preview: Pick<ProofExportPreview, 'batchCount'>,
  chosen: number | 'all',
): string | null {
  if (chosen === 'all' || preview.batchCount <= 1) return null
  return `Vai gerar 1 de ${preview.batchCount} PDFs (só o lote ${chosen}). Para os outros, escolha "Todos os lotes" em "O que gerar".`
}

/** O que fazer quando o servidor recusa o pedido de um lote: esperar e tentar de novo, ou parar. */
export type ProofExportBatchFailure = Readonly<
  { kind: 'retry'; reason: 'rate' | 'slots'; waitMs: number } | { kind: 'stop' }
>

export function classifyProofExportBatchFailure(error: unknown): ProofExportBatchFailure {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null
  if (code === 'CONTRACTOR_PROOF_EXPORT_TOO_MANY_IN_FLIGHT') {
    return { kind: 'retry', reason: 'slots', waitMs: PROOF_EXPORT_RETRY_WAIT_MS }
  }
  const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : 0
  if (status === 429)
    return { kind: 'retry', reason: 'rate', waitMs: PROOF_EXPORT_RATE_LIMIT_WAIT_MS }
  return { kind: 'stop' }
}

export function proofExportBatchProgressText(requested: number, total: number): string {
  return `Pedindo o lote ${Math.min(requested + 1, total)} de ${total}`
}

export function proofExportReadyProgressText(ready: number, total: number): string {
  return `${ready} de ${total} ${total === 1 ? 'PDF pronto' : 'PDFs prontos'}`
}

/** Filtro vazio: o pedido não tem nada a dizer sobre o lote. */
export function proofExportItemBatchLabel(item: ProofExport): string | null {
  const { batch, batchSize } = item.filter
  if (batch === null || batchSize === null) return null
  const from = (batch - 1) * batchSize + 1
  const until = from + (item.proofCount ?? batchSize) - 1
  return `Lote ${batch} · comprovantes ${from} a ${until}`
}

/**
 * O servidor ainda não diz quanto do PDF já foi gerado, então o andamento de cada item é por etapa: na fila 10%,
 * gerando 60%, pronto 100%. Falhou ou expirou não tem barra.
 */
const STAGE_PROGRESS: Readonly<Partial<Record<ProofExportStatus, number>>> = {
  generating: 60,
  pending: 10,
  ready: 100,
}

export function proofExportStageProgress(item: ProofExport): number | null {
  return STAGE_PROGRESS[item.status] ?? null
}

export type NoteNumberRange = Readonly<{
  /** Mensagem para o cliente; `null` quando a faixa vale (ou está vazia). */
  error: string | null
  range: Readonly<{ numberFrom?: number; numberTo?: number }>
}>

/**
 * "Nota de" / "Nota até": só número inteiro positivo de até 9 dígitos (o mesmo que a API aceita), campo vazio é
 * "sem limite" e a faixa invertida é erro. Nunca manda ao servidor o que ele recusaria.
 */
export function parseNoteNumberRange(from: string, to: string): NoteNumberRange {
  const read = (text: string): number | null | undefined => {
    const value = text.trim()
    if (value === '') return undefined
    return /^[1-9][0-9]{0,8}$/u.test(value) ? Number(value) : null
  }
  const numberFrom = read(from)
  const numberTo = read(to)
  if (numberFrom === null || numberTo === null) {
    return { error: 'Use só números, de 1 a 9 dígitos.', range: {} }
  }
  if (numberFrom !== undefined && numberTo !== undefined && numberFrom > numberTo) {
    return { error: 'A nota inicial não pode ser maior que a final.', range: {} }
  }
  return {
    error: null,
    range: {
      ...(numberFrom === undefined ? {} : { numberFrom }),
      ...(numberTo === undefined ? {} : { numberTo }),
    },
  }
}

/** "notas de 48000 a 48500", "notas a partir de 48000" ou "notas até 48500"; vazio sem faixa. */
export function noteNumberRangeSummary(range: NoteNumberRange['range']): string | null {
  const { numberFrom, numberTo } = range
  if (numberFrom !== undefined && numberTo !== undefined)
    return `notas de ${numberFrom} a ${numberTo}`
  if (numberFrom !== undefined) return `notas a partir de ${numberFrom}`
  if (numberTo !== undefined) return `notas até ${numberTo}`
  return null
}

export type ProofExportRunRow = Readonly<{
  batchIndex: number
  /** Título igual ao da linha de um pedido real ("período · Lote N de M · comprovantes a a b"); vazio se não houver. */
  title?: string
  /** Texto do estado: o do servidor para o que já foi pedido; "Aguardando vaga"/"Ainda não pedido" para o resto. */
  label: string
  tone: 'info' | 'secondary' | 'success' | 'warning'
}>

const RUN_ROW_TONES: Readonly<Record<ProofExportStatus, ProofExportRunRow['tone']>> = {
  expired: 'secondary',
  failed: 'warning',
  generating: 'info',
  pending: 'info',
  ready: 'success',
}

/**
 * Uma linha por lote do pedido, em ordem de lote, para o usuário ver todos de uma vez: os já pedidos mostram o estado
 * do servidor; o próximo mostra por que espera (vaga ou limite por minuto); os demais, "Ainda não pedido".
 */
export function buildProofExportRunRows(input: {
  readonly batchIndexes: readonly number[]
  readonly batchTitles?: Readonly<Record<number, string>>
  readonly exports: readonly ProofExport[]
  readonly requestedBatches: readonly Readonly<{ batchIndex: number; id: string }>[]
  readonly status: 'done' | 'idle' | 'running' | 'stopped'
  readonly waiting: 'rate' | 'slots' | null
}): readonly ProofExportRunRow[] {
  const idByBatch = new Map(input.requestedBatches.map((entry) => [entry.batchIndex, entry.id]))
  const exportById = new Map(input.exports.map((item) => [item.id, item]))
  const pending = [...input.batchIndexes]
    .sort((a, b) => a - b)
    .filter((index) => !idByBatch.has(index))
  const nextIndex = input.batchIndexes.find((index) => !idByBatch.has(index))
  return [...input.batchIndexes]
    .sort((a, b) => a - b)
    .map((batchIndex): ProofExportRunRow => {
      const id = idByBatch.get(batchIndex)
      if (id !== undefined) {
        const item = exportById.get(id)
        return item === undefined
          ? { batchIndex, label: 'Pedido feito', tone: 'info' }
          : {
              batchIndex,
              label: PROOF_EXPORT_STATUS_LABELS[item.status],
              tone: RUN_ROW_TONES[item.status],
            }
      }
      if (input.status === 'stopped') return { batchIndex, label: 'Não pedido', tone: 'secondary' }
      if (batchIndex === nextIndex && input.waiting !== null && pending.length > 0) {
        return {
          batchIndex,
          label: input.waiting === 'rate' ? 'Aguardando (limite por minuto)' : 'Aguardando vaga',
          tone: 'warning',
        }
      }
      return { batchIndex, label: 'Ainda não pedido', tone: 'secondary' }
    })
    .map((row) => {
      const title = input.batchTitles?.[row.batchIndex]
      return title === undefined ? row : { ...row, title }
    })
}

/**
 * Junta, na ordem de lote, os pedidos do servidor com os lotes ainda não pedidos: cada placeholder entra antes do
 * primeiro pedido de lote maior (ou sem lote), depois dos que têm o mesmo número.
 */
export function mergeProofExportPlaceholders(
  items: readonly ProofExport[],
  placeholders: readonly ProofExportRunRow[],
): readonly (ProofExport | ProofExportRunRow)[] {
  const merged: (ProofExport | ProofExportRunRow)[] = [...items]
  for (const placeholder of [...placeholders].sort((a, b) => a.batchIndex - b.batchIndex)) {
    const position = merged.findIndex((entry) => {
      const batch =
        'batchIndex' in entry ? entry.batchIndex : (entry.filter.batch ?? Number.POSITIVE_INFINITY)
      return batch > placeholder.batchIndex
    })
    merged.splice(position === -1 ? merged.length : position, 0, placeholder)
  }
  return merged
}

/** O servidor aceita até 12 PDFs por ZIP; mais que isso sai em mais de um arquivo. */
export const PROOF_EXPORT_ARCHIVE_MAX_FILES = 12

/** Reparte os ids na ordem recebida em grupos de até `PROOF_EXPORT_ARCHIVE_MAX_FILES`. */
export function chunkProofExportIds(ids: readonly string[]): readonly (readonly string[])[] {
  const groups: string[][] = []
  for (let start = 0; start < ids.length; start += PROOF_EXPORT_ARCHIVE_MAX_FILES) {
    groups.push(ids.slice(start, start + PROOF_EXPORT_ARCHIVE_MAX_FILES))
  }
  return groups
}

/** "comprovantes-20261208.zip"; com mais de um arquivo, "comprovantes-20261208-parte-1-de-2.zip". */
export function proofExportArchiveFileName(input: {
  readonly day: Date
  readonly part: number
  readonly parts: number
}): string {
  const stamp = input.day.toISOString().slice(0, 10).replaceAll('-', '')
  return input.parts <= 1
    ? `comprovantes-${stamp}.zip`
    : `comprovantes-${stamp}-parte-${input.part}-de-${input.parts}.zip`
}
