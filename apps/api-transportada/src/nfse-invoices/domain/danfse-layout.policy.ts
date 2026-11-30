/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import {
  formatDacteAccessKey,
  formatDacteAmount,
  formatDacteDateTime,
  formatDacteDocumentNumber,
} from '../../cte-issuance/domain/dacte-format.policy.js'
import {
  FISCAL_SHEET_COLUMNS,
  type FiscalSheet,
  type FiscalSheetSection,
} from '../../shared/fiscal-sheet.types.js'

import type { DanfseDocument } from './danfse.types.js'

/** A produção restrita do Sistema Nacional não tem valor fiscal e o papel precisa dizer isso. */
export const DANFSE_HOMOLOGATION_LEGEND = 'AMBIENTE DE PRODUÇÃO RESTRITA - SEM VALOR FISCAL'

/**
 * Este PDF não é o DANFSe oficial do governo: é uma folha com os mesmos dados do XML autorizado, gerada
 * quando o ADN não entregou o oficial. O texto diz isso na própria folha, para ninguém tomá-la pelo original.
 */
export const DANFSE_GENERATED_NOTICE =
  'PDF gerado pelo sistema a partir do XML autorizado; não é o DANFSe oficial.'
const EMITTER_LINE_LIMIT = 24

const QUARTER = FISCAL_SHEET_COLUMNS / 4
const THIRD = FISCAL_SHEET_COLUMNS / 3

export function buildNfseSheet(document: DanfseDocument): FiscalSheet {
  const amount = (value: string): string => (value === '' ? '' : `R$ ${formatDacteAmount(value)}`)
  return {
    accessKeyGrouped: formatDacteAccessKey(document.accessKey),
    barcodeValue: document.accessKey,
    emitter: {
      lines: [
        ...wrapLine(document.emitter.name),
        document.emitter.address,
        `CNPJ ${formatDacteDocumentNumber(document.emitter.taxId)}${
          document.emitter.municipalRegistration === ''
            ? ''
            : `   IM ${document.emitter.municipalRegistration}`
        }`,
      ].filter((line) => line.trim() !== ''),
    },
    ...(document.environment === 'homologation' ? { legend: DANFSE_HOMOLOGATION_LEGEND } : {}),
    metaLine: `NFS-e Nº ${document.number}   COMPETÊNCIA ${formatDacteDateTime(document.competence)}   EMISSÃO ${formatDacteDateTime(document.issuedAt)}`,
    sections: [
      {
        rows: [
          {
            fields: [
              {
                label: 'TOMADOR',
                value: document.taker.name,
                width: FISCAL_SHEET_COLUMNS - QUARTER,
              },
              {
                label: 'CNPJ / CPF',
                value: formatDacteDocumentNumber(document.taker.taxId),
                width: QUARTER,
              },
            ],
          },
        ],
        title: 'TOMADOR DO SERVIÇO',
      },
      {
        rows: [
          {
            fields: [
              {
                label: 'CÓDIGO DE TRIBUTAÇÃO NACIONAL',
                value: document.service.nationalTaxationCode,
                width: THIRD,
              },
              { label: 'LOCAL DA PRESTAÇÃO', value: document.service.municipality, width: THIRD },
              {
                label: 'ISS RETIDO',
                value: document.service.withheld ? 'SIM' : 'NÃO',
                width: THIRD,
              },
            ],
          },
          {
            fields: [
              {
                label: 'DESCRIÇÃO',
                multiline: true,
                value: document.service.description,
                width: FISCAL_SHEET_COLUMNS,
              },
            ],
          },
        ],
        title: 'SERVIÇO PRESTADO',
      },
      {
        rows: buildAmountRows(document, amount),
        title: 'VALORES',
      },
      {
        rows: [
          {
            fields: [
              { label: 'OBSERVAÇÃO', value: DANFSE_GENERATED_NOTICE, width: FISCAL_SHEET_COLUMNS },
            ],
          },
        ],
        title: 'INFORMAÇÕES',
      },
    ],
    subtitle: 'Documento Auxiliar da Nota Fiscal de Serviço Eletrônica',
    title: 'DANFSe',
  }
}

/**
 * No Simples Nacional o XML autorizado não calcula ISS separado: traz só o valor líquido e a carga
 * aproximada. Imprimir base, alíquota e ISS em branco parece defeito; o papel diz o regime.
 */
function buildAmountRows(
  document: DanfseDocument,
  amount: (value: string) => string,
): FiscalSheetSection['rows'] {
  const net = {
    fields: [
      { label: 'VALOR LÍQUIDO', value: amount(document.amounts.net), width: FISCAL_SHEET_COLUMNS },
    ],
  }
  if (document.simplesNational && document.amounts.issqn === '') {
    return [
      {
        fields: [
          { label: 'VALOR DO SERVIÇO', value: amount(document.amounts.service), width: QUARTER },
          { label: 'REGIME', value: 'Simples Nacional', width: QUARTER },
          {
            label: 'CARGA TRIBUTÁRIA APROXIMADA (SIMPLES)',
            value:
              document.amounts.approximateTaxRate === ''
                ? ''
                : `${document.amounts.approximateTaxRate.replace('.', ',')}%`,
            width: QUARTER,
          },
        ],
      },
      net,
    ]
  }
  return [
    {
      fields: [
        { label: 'VALOR DO SERVIÇO', value: amount(document.amounts.service), width: QUARTER },
        {
          label: 'BASE DE CÁLCULO',
          value: amount(document.amounts.calculationBase),
          width: QUARTER,
        },
        {
          label: 'ALÍQUOTA ISS',
          value:
            document.amounts.issqnRate === ''
              ? ''
              : `${document.amounts.issqnRate.replace('.', ',')}%`,
          width: QUARTER,
        },
        { label: 'VALOR DO ISS', value: amount(document.amounts.issqn), width: QUARTER },
      ],
    },
    net,
  ]
}

/** O cabeçalho é estreito e corta com reticências: o nome do emitente quebra em palavras, nunca se perde. */
function wrapLine(value: string): readonly string[] {
  const lines: string[] = []
  let current = ''
  for (const word of value.split(/\s+/u).filter((part) => part !== '')) {
    if (current !== '' && `${current} ${word}`.length > EMITTER_LINE_LIMIT) {
      lines.push(current)
      current = word
    } else {
      current = current === '' ? word : `${current} ${word}`
    }
  }
  return current === '' ? lines : [...lines, current]
}
