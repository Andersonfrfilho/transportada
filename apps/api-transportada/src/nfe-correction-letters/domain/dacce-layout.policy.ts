/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import {
  formatDacteAccessKey,
  formatDacteDateTime,
  formatDacteDocumentNumber,
} from '../../cte-issuance/domain/dacte-format.policy.js'
import {
  FISCAL_SHEET_COLUMNS,
  type FiscalSheet,
  type FiscalSheetSection,
} from '../../shared/fiscal-sheet.types.js'

import type { CorrectionLetterDocument } from './nfe-correction-letter.types.js'

/** O mesmo aviso do DAMDFE: documento de homologação não vale como fiscal. */
export const DACCE_HOMOLOGATION_LEGEND = 'AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL'

const FIELDS_PER_ROW = 4
const ROW_FIELD_WIDTH = FISCAL_SHEET_COLUMNS / FIELDS_PER_ROW

export function buildDacceSheet(document: CorrectionLetterDocument): FiscalSheet {
  return {
    accessKeyGrouped: formatDacteAccessKey(document.accessKey),
    barcodeValue: document.accessKey,
    emitter: { lines: [`CNPJ ${formatDacteDocumentNumber(document.authorTaxId)}`] },
    ...(document.environment === 'homologation' ? { legend: DACCE_HOMOLOGATION_LEGEND } : {}),
    metaLine: `NF-E NÚMERO ${document.number}   SÉRIE ${document.series}   SEQUÊNCIA ${document.sequence}   EVENTO ${formatDacteDateTime(document.occurredAt)}`,
    ...(document.protocol === ''
      ? {}
      : {
          protocolLabel: 'PROTOCOLO DE REGISTRO DO EVENTO',
          protocol:
            document.registeredAt === ''
              ? document.protocol
              : `${document.protocol} - ${formatDacteDateTime(document.registeredAt)}`,
        }),
    sections: buildSections(document),
    subtitle: 'CARTA DE CORREÇÃO ELETRÔNICA - Documento Auxiliar',
    title: 'DACCE',
  }
}

function buildSections(document: CorrectionLetterDocument): readonly FiscalSheetSection[] {
  return [
    {
      rows: [
        {
          fields: [
            { label: 'NÚMERO DA NF-E', value: document.number, width: ROW_FIELD_WIDTH },
            { label: 'SÉRIE', value: document.series, width: ROW_FIELD_WIDTH },
            { label: 'SEQUÊNCIA DO EVENTO', value: document.sequence, width: ROW_FIELD_WIDTH },
            {
              label: 'DATA DO EVENTO',
              value: formatDacteDateTime(document.occurredAt),
              width: ROW_FIELD_WIDTH,
            },
          ],
        },
      ],
      title: 'DADOS DA NF-E E DO EVENTO',
    },
    buildTextSection({ title: 'CORREÇÃO', value: document.correctionText }),
    ...(document.conditionsOfUse === ''
      ? []
      : [buildTextSection({ title: 'CONDIÇÕES DE USO', value: document.conditionsOfUse })]),
  ]
}

/** Texto livre do emitente: quebra em linhas e a caixa cresce, em vez de cortar. */
function buildTextSection(input: {
  readonly title: string
  readonly value: string
}): FiscalSheetSection {
  return {
    rows: [
      {
        fields: [
          { label: 'TEXTO', multiline: true, value: input.value, width: FISCAL_SHEET_COLUMNS },
        ],
      },
    ],
    title: input.title,
  }
}
