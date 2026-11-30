/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { XMLParser, XMLValidator } from 'fast-xml-parser'

import type { DanfseDocument } from '../domain/danfse.types.js'
import { NfseDanfseXmlInvalidError } from '../domain/nfse-export.error.js'

const ACCESS_KEY_PATTERN = /^\d{50}$/u
const ID_PREFIX = 'NFS'

/** `parseTagValue: false` é obrigatório: `1524.07` convertido para float binário perde centavo. */
const xmlParser = new XMLParser({
  attributeNamePrefix: '@',
  ignoreAttributes: false,
  parseAttributeValue: false,
  parseTagValue: false,
  removeNSPrefix: true,
  trimValues: true,
})

type XmlNode = Record<string, unknown>

/**
 * O DANFSe nasce do **XML autorizado** que o Sistema Nacional devolveu, nunca do payload que enviamos.
 * A leitura é tolerante à posição: o leiaute aninha o DPS dentro da NFS-e e os campos podem aparecer
 * na NFS-e ou no DPS, então cada um é procurado pelo nome dentro do bloco certo.
 */
export function parseNfseXmlForDanfse(xml: string): DanfseDocument {
  if (XMLValidator.validate(xml) !== true) throw new NfseDanfseXmlInvalidError('malformed XML')
  const root = asNode(xmlParser.parse(xml))
  const nfse = asNode(root?.['NFSe'])
  const info = asNode(nfse?.['infNFSe'])
  if (info === undefined) throw new NfseDanfseXmlInvalidError('missing infNFSe')

  const id = text(info['@Id'])
  const accessKey = id.startsWith(ID_PREFIX) ? id.slice(ID_PREFIX.length) : id
  if (!ACCESS_KEY_PATTERN.test(accessKey)) throw new NfseDanfseXmlInvalidError('invalid access key')

  const emit = asNode(info['emit']) ?? {}
  const address = asNode(emit['enderNac']) ?? {}
  const values = asNode(info['valores']) ?? {}
  const dps = asNode(asNode(info['DPS'])?.['infDPS']) ?? {}
  const taker = asNode(dps['toma']) ?? {}
  const serv = asNode(dps['serv']) ?? {}
  const cServ = asNode(serv['cServ']) ?? {}
  const dpsValues = asNode(dps['valores']) ?? {}
  const tribMun = asNode(asNode(dpsValues['trib'])?.['tribMun']) ?? {}
  const regime = asNode(asNode(dps['prest'])?.['regTrib']) ?? {}
  const totTrib = asNode(asNode(dpsValues['trib'])?.['totTrib']) ?? {}
  const ibsGroup = asNode(info['IBSCBS'])
  const ibsValues = asNode(ibsGroup?.['valores']) ?? {}
  const ibsState = asNode(ibsValues['uf']) ?? {}
  const ibsMunicipal = asNode(ibsValues['mun']) ?? {}
  const cbsRates = asNode(ibsValues['fed']) ?? {}
  const ibsTotals = asNode(ibsGroup?.['totCIBS']) ?? {}
  const ibsTotalGroup = asNode(ibsTotals['gIBS']) ?? {}
  const dpsIbs = asNode(dps['IBSCBS']) ?? {}
  const dpsIbsTrib = asNode(asNode(dpsIbs['valores'])?.['trib']) ?? {}
  // `ambGer` NÃO é o ambiente: é o sistema gerador (1 prefeitura, 2 Sefin Nacional) e vale 2 em produção real. O ambiente é o `tpAmb` do DPS.
  const environment = text(dps['tpAmb']) === '2'

  return {
    accessKey,
    amounts: {
      approximateTaxRate: text(totTrib['pTotTribSN']),
      calculationBase: text(values['vBC']),
      issqn: text(values['vISSQN']),
      issqnRate: text(values['pAliqAplic']) || text(tribMun['pAliq']),
      net: text(values['vLiq']),
      service: text(asNode(dpsValues['vServPrest'])?.['vServ']),
    },
    competence: text(dps['dCompet']),
    dps: { issuedAt: text(dps['dhEmi']), number: text(dps['nDPS']), series: text(dps['serie']) },
    ...(ibsGroup === undefined
      ? {}
      : {
          ibscbs: {
            calculationBase: text(ibsValues['vBC']),
            cbs: {
              amount: text(asNode(ibsTotals['gCBS'])?.['vCBS']),
              effectiveRate: text(cbsRates['pAliqEfetCBS']),
              rate: text(cbsRates['pCBS']),
            },
            classification: text(dpsIbsTrib['cClassTrib']),
            cst: text(dpsIbsTrib['CST']),
            ibs: { total: text(ibsTotalGroup['vIBSTot']) },
            ibsMunicipal: {
              amount: text(asNode(ibsTotalGroup['gIBSMunTot'])?.['vIBSMun']),
              effectiveRate: text(ibsMunicipal['pAliqEfetMun']),
              rate: text(ibsMunicipal['pIBSMun']),
            },
            ibsState: {
              amount: text(asNode(ibsTotalGroup['gIBSUFTot'])?.['vIBSUF']),
              effectiveRate: text(ibsState['pAliqEfetUF']),
              rate: text(ibsState['pIBSUF']),
            },
            operationIndicator: text(dpsIbs['cIndOp']),
          },
        }),
    emitter: {
      address: formatAddress(address),
      contact: [text(emit['email']), formatPhone(text(emit['fone']))]
        .filter((p) => p !== '')
        .join(' - '),
      regime: describeSimplesRegime(text(regime['opSimpNac']), text(regime['regApTribSN'])),
      municipalRegistration: text(emit['IM']),
      name: text(emit['xNome']),
      taxId: text(emit['CNPJ']) || text(emit['CPF']),
    },
    environment: environment ? 'homologation' : 'production',
    issuedAt: text(info['dhProc']) || text(dps['dhEmi']),
    municipality: text(info['xLocEmi']),
    nationalNumber: text(info['nDFSe']),
    number: text(info['nNFSe']),
    service: {
      description: text(cServ['xDescServ']),
      incidenceMunicipality: text(info['xLocIncid']),
      municipality: text(info['xLocPrestacao']) || text(info['xLocEmi']),
      nationalTaxationCode: text(cServ['cTribNac']),
      nationalTaxationName: text(info['xTribNac']),
      nbs: [text(cServ['cNBS']), text(info['xNBS'])].filter((p) => p !== '').join(' - '),
      specialRegime:
        text(regime['regEspTrib']) === '0' || text(regime['regEspTrib']) === ''
          ? 'Nenhum'
          : text(regime['regEspTrib']),
      taxationType:
        text(tribMun['tribISSQN']) === '1' ? 'Operação tributável' : text(tribMun['tribISSQN']),
      withheld: text(tribMun['tpRetISSQN']) === '2',
    },
    simplesNational: ['2', '3'].includes(text(regime['opSimpNac'])),
    taker: { name: text(taker['xNome']), taxId: text(taker['CNPJ']) || text(taker['CPF']) },
  }
}

const SIMPLES_OPTION: Readonly<Record<string, string>> = {
  '1': 'Não optante',
  '2': 'Optante - Microempreendedor Individual (MEI)',
  '3': 'Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)',
}
const SIMPLES_APPORTIONMENT: Readonly<Record<string, string>> = {
  '1': 'Regime de apuração dos tributos federais e municipal pelo SN',
  '2': 'Regime de apuração dos tributos federais pelo SN e ISSQN fora do SN',
  '3': 'Regime de apuração dos tributos federais e municipal fora do SN',
}

function describeSimplesRegime(option: string, apportionment: string): string {
  const optionText = SIMPLES_OPTION[option] ?? ''
  const apportionmentText = SIMPLES_APPORTIONMENT[apportionment] ?? ''
  return [optionText, apportionmentText].filter((p) => p !== '').join(' | ')
}

function formatPhone(digits: string): string {
  const only = digits.replace(/\D/gu, '')
  if (only.length === 11) return `(${only.slice(0, 2)}) ${only.slice(2, 7)}-${only.slice(7)}`
  if (only.length === 10) return `(${only.slice(0, 2)}) ${only.slice(2, 6)}-${only.slice(6)}`
  return only
}

function formatAddress(address: XmlNode): string {
  const street = [text(address['xLgr']), text(address['nro'])].filter((part) => part !== '')
  const place = [text(address['xBairro']), text(address['UF'])].filter((part) => part !== '')
  return [street.join(', '), place.join(' - '), text(address['CEP'])]
    .filter((part) => part !== '')
    .join(' - ')
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function asNode(value: unknown): XmlNode | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as XmlNode)
    : undefined
}
