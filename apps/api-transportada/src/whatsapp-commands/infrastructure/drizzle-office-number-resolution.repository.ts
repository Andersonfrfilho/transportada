/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.4 — número digitado no grupo do escritório → nota da empresa, em **uma** consulta. "Pendente" é o mesmo
 * recorte da 144 (`buildPendingDocumentFilters`): autorizada, sem lote de CT-e não cancelado e sem NFS-e ativa.
 * Toda linha vem filtrada pela empresa do contexto; o documento do emitente fica aqui dentro.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, asc, eq, sql } from 'drizzle-orm'

import { nfeDocuments, nfeParticipants } from '../../database/nfe.schema.js'
import { normalizeTaxId } from '../../shared/tax-id.service.js'
import type {
  OfficeEmitterOption,
  OfficeNumberCandidate,
  OfficeNumberResolution,
  OfficeNumberResolutionInput,
  OfficeNumberResolutionRepositoryPort,
} from '../application/office-number-resolution.port.js'
import { buildEmitterKey } from '../domain/document-selection.policy.js'
import { OfficeEmitterIndexOutOfRangeError } from '../domain/office-number-resolution.error.js'
import {
  buildEmitterParticipantFilters,
  buildPendingDocumentFilters,
  NUMERIC_DOCUMENT_NUMBER,
} from './drizzle-document-selection.repository.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const AUTHORIZED_STATUS = 'authorized'
const UNNAMED_EMITTER = 'Emitente sem nome'

type NoteRow = Readonly<{
  documentId: string
  emitterName: string
  emitterTaxId: string
  number: number
  pending: boolean
  series: string
}>

export class DrizzleOfficeNumberResolutionRepository
  implements OfficeNumberResolutionRepositoryPort
{
  public constructor(private readonly database: Database) {}

  public async resolveNumbers(input: OfficeNumberResolutionInput): Promise<OfficeNumberResolution> {
    const rows = await this.listNotes(input)
    const emitters = buildEmitters(rows)
    const target = pickEmitter(emitters, input.emitterIndex)
    const indexByKey = new Map(emitters.map((emitter) => [emitter.emitterKey, emitter.index]))
    const byNumber = Map.groupBy(
      rows.filter(
        (row) =>
          (input.series === undefined || row.series === input.series) &&
          (target === undefined || buildEmitterKey(row.emitterTaxId) === target.emitterKey),
      ),
      (row) => row.number,
    )

    const resolved: OfficeNumberResolution['resolved'][number][] = []
    const ambiguous: OfficeNumberResolution['ambiguous'][number][] = []
    const alreadyIssued: number[] = []
    const notFound: number[] = []
    for (const number of input.numbers) {
      const notes = byNumber.get(number) ?? []
      if (notes.length === 0) {
        notFound.push(number)
        continue
      }
      const candidates = notes
        .filter((note) => note.pending)
        .map((note): OfficeNumberCandidate => {
          const emitterKey = buildEmitterKey(note.emitterTaxId)
          return {
            documentId: note.documentId,
            emitterIndex: indexByKey.get(emitterKey) ?? 0,
            emitterKey,
            emitterName: note.emitterName,
            series: note.series,
            taxIdLast4: last4(note.emitterTaxId),
          }
        })
        .toSorted(
          (left, right) =>
            left.emitterIndex - right.emitterIndex || left.series.localeCompare(right.series),
        )
      const [only] = candidates
      if (only === undefined) alreadyIssued.push(number)
      else if (candidates.length === 1) resolved.push({ candidate: only, number })
      else ambiguous.push({ candidates, number })
    }
    return { alreadyIssued, ambiguous, emitters, notFound, resolved }
  }

  /** Todas as notas autorizadas com os números pedidos: série e emitente filtram depois, em memória. */
  private async listNotes(input: OfficeNumberResolutionInput): Promise<readonly NoteRow[]> {
    if (input.numbers.length === 0) return []
    const pending = and(...buildPendingDocumentFilters(input.companyId))
    const rows = await this.database
      .select({
        documentId: nfeDocuments.id,
        emitterName: nfeParticipants.legalName,
        emitterTaxId: nfeParticipants.taxId,
        number: sql<string>`${NUMERIC_DOCUMENT_NUMBER}::text`,
        pending: sql<boolean>`coalesce(${pending}, false)`,
        series: nfeDocuments.series,
      })
      .from(nfeDocuments)
      .innerJoin(
        nfeParticipants,
        and(
          eq(nfeParticipants.companyId, nfeDocuments.companyId),
          eq(nfeParticipants.documentId, nfeDocuments.id),
        ),
      )
      .where(
        and(
          eq(nfeDocuments.companyId, input.companyId),
          eq(nfeDocuments.status, AUTHORIZED_STATUS),
          ...buildEmitterParticipantFilters(input.companyId),
          sql`${NUMERIC_DOCUMENT_NUMBER} in (${sql.join(
            input.numbers.map((number) => sql`${number}`),
            sql`, `,
          )})`,
        ),
      )
      .orderBy(asc(nfeDocuments.issuedAt), asc(nfeDocuments.id))
    return rows.flatMap((row) =>
      row.emitterTaxId === null
        ? []
        : [
            {
              documentId: row.documentId,
              emitterName: row.emitterName ?? UNNAMED_EMITTER,
              emitterTaxId: row.emitterTaxId,
              number: Number(row.number),
              pending: row.pending,
              series: row.series,
            },
          ],
    )
  }
}

function last4(taxId: string): string {
  return normalizeTaxId(taxId).slice(-4)
}

/** Ordem por documento normalizado (comparação de código, não de idioma): o mesmo comando dá sempre a mesma lista. */
function buildEmitters(rows: readonly NoteRow[]): readonly OfficeEmitterOption[] {
  const byTaxId = new Map<string, string>()
  for (const row of rows) byTaxId.set(normalizeTaxId(row.emitterTaxId), row.emitterName)
  return [...byTaxId]
    .toSorted(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([taxId, name], position) => ({
      emitterKey: buildEmitterKey(taxId),
      index: position + 1,
      name,
      taxIdLast4: last4(taxId),
    }))
}

function pickEmitter(
  emitters: readonly OfficeEmitterOption[],
  emitterIndex: number | undefined,
): OfficeEmitterOption | undefined {
  if (emitterIndex === undefined) return undefined
  const picked = emitters[emitterIndex - 1]
  if (picked === undefined || !Number.isInteger(emitterIndex)) {
    throw new OfficeEmitterIndexOutOfRangeError(emitters.length)
  }
  return picked
}
