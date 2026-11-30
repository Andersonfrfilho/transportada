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
/** Consulta pública do Sistema Nacional: o QR do documento aponta para ela, pela chave de acesso. */
const DANFSE_PUBLIC_CONSULT_URL = 'https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave='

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
    protocol: document.nationalNumber,
    protocolLabel: 'NÚMERO NACIONAL DA NFS-e',
    qrCodeValue: `${DANFSE_PUBLIC_CONSULT_URL}${document.accessKey}`,
    sections: [
      {
        rows: [
          {
            fields: [
              { label: 'MUNICÍPIO EMITENTE', value: document.municipality, width: THIRD },
              {
                label: 'SÉRIE / NÚMERO DA DPS',
                value: [document.dps.series, document.dps.number]
                  .filter((p) => p !== '')
                  .join(' / '),
                width: THIRD,
              },
              {
                label: 'EMISSÃO DA DPS',
                value: formatDacteDateTime(document.dps.issuedAt),
                width: THIRD,
              },
            ],
          },
        ],
        title: 'IDENTIFICAÇÃO',
      },
      {
        rows: [
          {
            fields: [
              { label: 'RAZÃO SOCIAL', value: document.emitter.name, width: 8 },
              { label: 'CNPJ', value: formatDacteDocumentNumber(document.emitter.taxId), width: 4 },
            ],
          },
          {
            fields: [
              { label: 'ENDEREÇO', value: document.emitter.address, width: 8 },
              { label: 'CONTATO', value: document.emitter.contact, width: 4 },
            ],
          },
          ...(document.emitter.regime === ''
            ? []
            : [
                {
                  fields: [
                    {
                      label: 'SIMPLES NACIONAL NA COMPETÊNCIA',
                      multiline: true,
                      value: document.emitter.regime,
                      width: FISCAL_SHEET_COLUMNS,
                    },
                  ],
                },
              ]),
        ],
        title: 'PRESTADOR / FORNECEDOR',
      },
      {
        rows: [
          {
            fields: [
              { label: 'RAZÃO SOCIAL', value: document.taker.name, width: 8 },
              {
                label: 'CNPJ / CPF',
                value: formatDacteDocumentNumber(document.taker.taxId),
                width: 4,
              },
            ],
          },
        ],
        title: 'TOMADOR / ADQUIRENTE',
      },
      {
        rows: [
          {
            fields: [
              {
                label: 'CÓDIGO DE TRIBUTAÇÃO NACIONAL',
                multiline: true,
                value: [
                  document.service.nationalTaxationCode,
                  document.service.nationalTaxationName,
                ]
                  .filter((p) => p !== '')
                  .join(' - '),
                width: 6,
              },
              { label: 'CÓDIGO NBS', multiline: true, value: document.service.nbs, width: 6 },
            ],
          },
          {
            fields: [
              {
                label: 'LOCAL DA PRESTAÇÃO',
                value: document.service.municipality,
                width: FISCAL_SHEET_COLUMNS,
              },
            ],
          },
          {
            fields: [
              {
                label: 'DESCRIÇÃO DO SERVIÇO',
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
        rows: [
          {
            fields: [
              {
                label: 'TIPO DE TRIBUTAÇÃO DO ISSQN',
                value: document.service.taxationType,
                width: THIRD,
              },
              {
                label: 'MUNICÍPIO DE INCIDÊNCIA',
                value: document.service.incidenceMunicipality || document.service.municipality,
                width: THIRD,
              },
              {
                label: 'REGIME ESPECIAL DE TRIBUTAÇÃO',
                value: document.service.specialRegime,
                width: THIRD,
              },
            ],
          },
          ...buildIssqnRows(document, amount),
        ],
        title: 'TRIBUTAÇÃO MUNICIPAL (ISSQN)',
      },
      ...buildIbsCbsSections(document, amount),
      {
        rows: [
          {
            fields: [
              {
                label: 'VALOR DO SERVIÇO',
                value: amount(document.amounts.service),
                width: QUARTER,
              },
              {
                label: 'RETENÇÃO DO ISSQN',
                value: document.service.withheld ? 'Retido' : 'Não retido',
                width: QUARTER,
              },
              {
                label: 'VALOR LÍQUIDO DA NFS-e',
                value: amount(document.amounts.net),
                width: QUARTER,
              },
            ],
          },
          ...(document.amounts.approximateTaxRate === ''
            ? []
            : [
                {
                  fields: [
                    {
                      label:
                        'TOTAIS APROXIMADOS DOS TRIBUTOS (LEI Nº 12.741/2012) - SIMPLES NACIONAL',
                      value: `${document.amounts.approximateTaxRate.replace('.', ',')}%`,
                      width: FISCAL_SHEET_COLUMNS,
                    },
                  ],
                },
              ]),
        ],
        title: 'VALOR TOTAL DA NFS-e',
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

/** O XML do Simples Nacional não traz base, alíquota nem ISS: nesse caso a folha só informa o regime. */
function buildIssqnRows(
  document: DanfseDocument,
  amount: (value: string) => string,
): FiscalSheetSection['rows'] {
  if (document.simplesNational && document.amounts.issqn === '') return []
  return [
    {
      fields: [
        { label: 'BC ISSQN', value: amount(document.amounts.calculationBase), width: QUARTER },
        {
          label: 'ALÍQUOTA APLICADA',
          value:
            document.amounts.issqnRate === ''
              ? ''
              : `${document.amounts.issqnRate.replace('.', ',')}%`,
          width: QUARTER,
        },
        { label: 'ISSQN APURADO', value: amount(document.amounts.issqn), width: QUARTER },
      ],
    },
  ]
}

const CST_TEXT: Readonly<Record<string, string>> = { '000': '000 - Tributação integral' }
const CLASS_TEXT: Readonly<Record<string, string>> = {
  '000001': '000001 - Situações tributadas integralmente pelo IBS e CBS.',
}
const OPERATION_TEXT: Readonly<Record<string, string>> = {
  '070101': '070101 - Serviço de transporte de carga',
}

function rate(value: { readonly effectiveRate: string; readonly rate: string }): string {
  const pct = (v: string): string => `${v.replace('.', ',')}%`
  return value.rate === ''
    ? ''
    : `${pct(value.rate)} (efet. ${pct(value.effectiveRate === '' ? value.rate : value.effectiveRate)})`
}

function buildIbsCbsSections(
  document: DanfseDocument,
  amount: (value: string) => string,
): FiscalSheetSection[] {
  const ibs = document.ibscbs
  if (ibs === undefined) return []
  return [
    {
      rows: [
        {
          fields: [
            { label: 'CST', value: CST_TEXT[ibs.cst] ?? ibs.cst, width: 6 },
            {
              label: 'CLASSIFICAÇÃO TRIBUTÁRIA (cClassTrib)',
              multiline: true,
              value: CLASS_TEXT[ibs.classification] ?? ibs.classification,
              width: 6,
            },
          ],
        },
        {
          fields: [
            {
              label: 'INDICADOR DE OPERAÇÃO',
              value: OPERATION_TEXT[ibs.operationIndicator] ?? ibs.operationIndicator,
              width: 6,
            },
            { label: 'BASE DE CÁLCULO IBS/CBS', value: amount(ibs.calculationBase), width: 6 },
          ],
        },
        {
          fields: [
            { label: 'ALÍQUOTA IBS ESTADUAL', value: rate(ibs.ibsState), width: THIRD },
            { label: 'ALÍQUOTA IBS MUNICIPAL', value: rate(ibs.ibsMunicipal), width: THIRD },
            { label: 'ALÍQUOTA CBS', value: rate(ibs.cbs), width: THIRD },
          ],
        },
        {
          fields: [
            { label: 'IBS ESTADUAL APURADO', value: amount(ibs.ibsState.amount), width: THIRD },
            {
              label: 'IBS MUNICIPAL APURADO',
              value: amount(ibs.ibsMunicipal.amount),
              width: THIRD,
            },
            { label: 'CBS APURADO', value: amount(ibs.cbs.amount), width: THIRD },
          ],
        },
      ],
      title: 'TRIBUTAÇÃO IBS / CBS',
    },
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
