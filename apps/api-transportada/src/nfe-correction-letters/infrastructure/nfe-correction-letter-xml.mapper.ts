/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { XMLParser, XMLValidator } from 'fast-xml-parser'

import { NfeCorrectionLetterXmlInvalidError } from '../domain/nfe-correction-letter.error.js'
import type { CorrectionLetterDocument } from '../domain/nfe-correction-letter.types.js'

const ACCESS_KEY_LENGTH = 44
const SERIES_START = 22
const NUMBER_START = 25
const NUMBER_END = 34

/** `parseTagValue: false` mantém texto como texto; `removeNSPrefix` cobre o XML com prefixo de namespace. */
const xmlParser = new XMLParser({
  attributeNamePrefix: '@',
  ignoreAttributes: false,
  parseAttributeValue: false,
  parseTagValue: false,
  removeNSPrefix: true,
  trimValues: true,
})

type XmlNode = Record<string, unknown>

/** Aceita `procEventoNFe` (evento + retorno) e o `evento` avulso, com ou sem namespace. */
export function parseCorrectionLetterXml(xml: string): CorrectionLetterDocument {
  if (XMLValidator.validate(xml) !== true) {
    throw new NfeCorrectionLetterXmlInvalidError('XML is not well formed')
  }
  const root = asNode(xmlParser.parse(xml))
  if (root === undefined) throw new NfeCorrectionLetterXmlInvalidError('empty document')

  const envelope = child(root, 'procEventoNFe')
  const event = child(envelope ?? root, 'evento')
  if (event === undefined) throw new NfeCorrectionLetterXmlInvalidError('missing evento element')

  const info = child(event, 'infEvento')
  if (info === undefined) throw new NfeCorrectionLetterXmlInvalidError('missing infEvento element')
  const detail = child(info, 'detEvento')
  const returned = child(child(envelope, 'retEvento'), 'infEvento')

  const accessKey = requiredText(info, 'chNFe')
  if (accessKey.length !== ACCESS_KEY_LENGTH) {
    throw new NfeCorrectionLetterXmlInvalidError('malformed access key')
  }

  return {
    accessKey,
    authorTaxId: text(info, 'CNPJ') ?? text(info, 'CPF') ?? '',
    conditionsOfUse: text(detail, 'xCondUso') ?? '',
    correctionText: requiredText(detail ?? {}, 'xCorrecao'),
    environment: resolveEnvironment(text(info, 'tpAmb')),
    number: accessKey.slice(NUMBER_START, NUMBER_END).replace(/^0+(?=\d)/u, ''),
    occurredAt: requiredText(info, 'dhEvento'),
    protocol: text(returned, 'nProt') ?? '',
    registeredAt: text(returned, 'dhRegEvento') ?? '',
    sequence: requiredText(info, 'nSeqEvento'),
    series: accessKey.slice(SERIES_START, NUMBER_START).replace(/^0+(?=\d)/u, ''),
  }
}

function resolveEnvironment(value: string | undefined): CorrectionLetterDocument['environment'] {
  if (value === '2') return 'homologation'
  if (value === '1') return 'production'
  return 'unknown'
}

function asNode(value: unknown): XmlNode | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  return value as XmlNode
}

function child(node: XmlNode | undefined, tag: string): XmlNode | undefined {
  return node === undefined ? undefined : asNode(node[tag])
}

function text(node: XmlNode | undefined, tag: string): string | undefined {
  if (node === undefined) return undefined
  const value = node[tag]
  if (typeof value !== 'string' || value.length === 0) return undefined
  return value
}

function requiredText(node: XmlNode, tag: string): string {
  const value = text(node, tag)
  if (value === undefined) throw new NfeCorrectionLetterXmlInvalidError(`missing element ${tag}`)
  return value
}
