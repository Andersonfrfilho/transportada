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
    emitter: {
      address: formatAddress(address),
      municipalRegistration: text(emit['IM']),
      name: text(emit['xNome']),
      taxId: text(emit['CNPJ']) || text(emit['CPF']),
    },
    environment: environment ? 'homologation' : 'production',
    issuedAt: text(info['dhProc']) || text(dps['dhEmi']),
    number: text(info['nNFSe']),
    service: {
      description: text(cServ['xDescServ']),
      municipality: text(info['xLocPrestacao']) || text(info['xLocEmi']),
      nationalTaxationCode: text(cServ['cTribNac']),
      withheld: text(tribMun['tpRetISSQN']) === '2',
    },
    simplesNational: ['2', '3'].includes(text(regime['opSimpNac'])),
    taker: { name: text(taker['xNome']), taxId: text(taker['CNPJ']) || text(taker['CPF']) },
  }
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
