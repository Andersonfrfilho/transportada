/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * "Baixar todos" em um arquivo só: um ZIP com os PDFs prontos escolhidos, montado em stream no servidor (modo `store`,
 * um PDF por vez, sem materializar a coleção em memória). Cada id passa pela mesma regra do link de um PDF; se um só
 * não puder ser baixado a resposta é 404 e nenhum arquivo sai.
 */
import type { CompanyContext } from '../../identity/domain/tenant-context.js'
import {
  createArchiveStream,
  type ArchiveEntry,
  type ArchiveObjectStreamGateway,
} from '../../shared/archive-stream.service.js'
import { readDownloadableProofExport } from './contractor-proof-export-downloadable.policy.js'
import type { ContractorProofExportRepositoryPort } from './contractor-proof-export.types.js'
import type { ContractorPortalRepositoryPort } from './contractor-portal.types.js'

export const CONTRACTOR_PROOF_EXPORT_ARCHIVE_MAX_FILES = 12
export const CONTRACTOR_PROOF_EXPORT_ARCHIVE_CONTENT_TYPE = 'application/zip'

const ISO_DATE_LENGTH = 10
const ID_SUFFIX_LENGTH = 8

export type ContractorProofExportArchive = {
  readonly fileName: string
  readonly stream: ReadableStream<Uint8Array>
}

export function createReadContractorProofExportArchiveUseCase(dependencies: {
  readonly bucket: string
  readonly clock: () => Date
  readonly portal: Pick<ContractorPortalRepositoryPort, 'resolveScope'>
  readonly repository: Pick<ContractorProofExportRepositoryPort, 'findForUser'>
  readonly storage: ArchiveObjectStreamGateway
}): (params: {
  readonly context: CompanyContext
  readonly exportIds: readonly string[]
}) => Promise<ContractorProofExportArchive> {
  const { bucket, clock, portal, repository, storage } = dependencies

  return async ({ context, exportIds }) => {
    const now = clock()
    const records = []
    for (const exportId of new Set(exportIds)) {
      records.push(
        await readDownloadableProofExport({ context, exportId, now, portal, repository }),
      )
    }
    // Lote 1, 2, 3… na ordem do arquivo; pedido sem lote (o filtro inteiro) por último.
    records.sort(
      (a, b) =>
        (a.filter.batch ?? Number.POSITIVE_INFINITY) -
          (b.filter.batch ?? Number.POSITIVE_INFINITY) ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    )
    const usedNames = new Set<string>()
    const entries: ArchiveEntry[] = records.map((record) => {
      const datePart = dayStamp(record.readyAt ?? now)
      const batchPart =
        record.filter.batch === undefined ? 'completo' : `lote-${record.filter.batch}`
      let name = `comprovantes-${batchPart}-${datePart}.pdf`
      if (usedNames.has(name)) {
        name = `comprovantes-${batchPart}-${datePart}-${record.id.slice(0, ID_SUFFIX_LENGTH)}.pdf`
      }
      usedNames.add(name)
      return { name, source: { bucket, kind: 'object', objectKey: record.objectKey } }
    })
    return {
      fileName: `comprovantes-${dayStamp(now)}.zip`,
      stream: createArchiveStream({ entries, storage }),
    }
  }
}

function dayStamp(date: Date): string {
  return date.toISOString().slice(0, ISO_DATE_LENGTH).replaceAll('-', '')
}
