/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 349 T2 (D8): o envio do XML da nota ao cliente na linha do tempo — o kind, a chave
 * `nfeXmlDelivery` com chave exata, as listas fechadas presas à API e a frase. Dados sintéticos.
 */
import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import tripEn from '../../src/modules/trip/locales/trip.en.locale.json'
import tripPt from '../../src/modules/trip/locales/trip.locale.json'
import {
  TRIP_TIMELINE_KINDS,
  TRIP_TIMELINE_NFE_XML_DELIVERY_REASONS,
  TRIP_TIMELINE_NFE_XML_DELIVERY_STATUSES,
  type TripTimelineItem,
} from '../../src/modules/trip/shared/trip.types'
import { createTripResponseAdapters } from '../../src/modules/trip/shared/tripResponse.validation'
import {
  resolveTripTimelineTitle,
  resolveTripTimelineTone,
} from '../../src/modules/trip/shared/tripTimeline.service'
import { resolveTripTimelineIcon } from '../../src/modules/trip/shared/tripTimelineRow.service'
import { TIMELINE_MAP_CATEGORY_BY_KIND } from '../../src/modules/trip/shared/tripTimelineMap.constant'

const adapters = createTripResponseAdapters()

const API_CONSTANT = readFileSync(
  resolve(import.meta.dir, '../../../api-transportada/src/shared/nfe-xml-delivery.constant.ts'),
  'utf8',
)

function readApiList(name: string): readonly string[] {
  const match = new RegExp(`export const ${name} = \\[([^\\]]*)\\]`, 'u').exec(API_CONSTANT)
  if (match === null) throw new Error(`lista ${name} não encontrada na API`)
  return [...(match[1] ?? '').matchAll(/'([^']+)'/gu)].map((entry) => entry[1] ?? '')
}

const translate = (key: string, options?: Record<string, unknown>): string =>
  options === undefined
    ? key
    : `${key}(${Object.entries(options)
        .map(([name, value]) => `${name}=${String(value)}`)
        .join(',')})`

const BASE_ITEM = {
  actorName: 'Marina Alves',
  channel: 'backoffice' as const,
  closeReason: null,
  document: { id: 'document-1', number: '456', series: '1' },
  fromStatus: null,
  id: 'nfe-xml-1',
  isSystemActor: false,
  kind: 'document.nfe_xml_sent' as const,
  location: null,
  locationState: null,
  occurrence: null,
  occurredAt: '2026-12-01T12:00:00.000Z',
  onBehalfOfDriverName: null,
  recordedAt: null,
  returnReason: null,
  stop: null,
  toStatus: null,
}

const SENT = { addressMasked: 'c***@c***.com.br', reason: null, status: 'sent' }

function parse(item: unknown): readonly TripTimelineItem[] {
  return adapters.tripTimelineFromApi({ items: [item], nextCursor: null }).items
}

function lookup(dictionary: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        typeof node === 'object' && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      dictionary,
    )
}

describe('o XML da nota ao cliente na linha do tempo (spec 349 T2)', () => {
  it('o kind é o último do vocabulário, como na API', () => {
    expect(TRIP_TIMELINE_KINDS.at(-1)).toBe('document.nfe_xml_sent')
  })

  it('estados e motivos são cópia por valor das listas da API', () => {
    expect<readonly string[]>([...TRIP_TIMELINE_NFE_XML_DELIVERY_STATUSES]).toEqual(
      readApiList('NFE_XML_DELIVERY_STATUSES'),
    )
    expect<readonly string[]>([...TRIP_TIMELINE_NFE_XML_DELIVERY_REASONS]).toEqual(
      readApiList('NFE_XML_DELIVERY_REASONS'),
    )
  })

  it('aceita o item com nfeXmlDelivery e recusa sem ele', () => {
    expect(parse({ ...BASE_ITEM, nfeXmlDelivery: SENT })).toHaveLength(1)
    expect(() => parse(BASE_ITEM)).toThrow()
  })

  it('recusa chave a mais, estado ou motivo fora da lista', () => {
    expect(() => parse({ ...BASE_ITEM, nfeXmlDelivery: { ...SENT, address: 'x@y.z' } })).toThrow()
    expect(() =>
      parse({ ...BASE_ITEM, nfeXmlDelivery: { ...SENT, status: 'delivered' } }),
    ).toThrow()
    expect(() =>
      parse({ ...BASE_ITEM, nfeXmlDelivery: { ...SENT, reason: 'whatever', status: 'failed' } }),
    ).toThrow()
  })

  it('recusa nfeXmlDelivery em qualquer outro kind', () => {
    expect(() => parse({ ...BASE_ITEM, kind: 'trip.dispatched', nfeXmlDelivery: SENT })).toThrow()
  })

  it('a frase diz o estado, o endereço mascarado e, no não enviado, o motivo', () => {
    const [sent] = parse({ ...BASE_ITEM, nfeXmlDelivery: SENT })
    expect(resolveTripTimelineTitle(sent as TripTimelineItem, translate)).toContain(
      'eventTimeline.itemTitle.nfeXml.sent(address=c***@c***.com.br',
    )
    const [skipped] = parse({
      ...BASE_ITEM,
      nfeXmlDelivery: { addressMasked: null, reason: 'no_recipient', status: 'skipped' },
    })
    const title = resolveTripTimelineTitle(skipped as TripTimelineItem, translate)
    expect(title).toContain('eventTimeline.itemTitle.nfeXml.notSent(')
    expect(title).toContain('address=eventTimeline.itemTitle.nfeXml.unknownRecipient')
    expect(title).toContain('reason=eventTimeline.itemTitle.nfeXml.reason.no_recipient')
  })

  it('o tom: enviado é feito, na fila é andamento, falha e pulo são problema', () => {
    const tone = (status: string, reason: null | string = null): string =>
      resolveTripTimelineTone({
        ...BASE_ITEM,
        nfeXmlDelivery: { addressMasked: null, reason, status },
      } as TripTimelineItem)
    expect(tone('sent')).toBe('done')
    expect(tone('queued')).toBe('progress')
    expect(tone('failed', 'send_failed')).toBe('problem')
    expect(tone('skipped', 'mail_not_ready')).toBe('problem')
    expect(
      resolveTripTimelineIcon({ ...BASE_ITEM, nfeXmlDelivery: SENT } as TripTimelineItem).icon,
    ).toBe('send')
  })

  it('não entra no mapa: não tem ponto', () => {
    expect(TIMELINE_MAP_CATEGORY_BY_KIND['document.nfe_xml_sent']).toBeNull()
  })

  it('pt-BR e inglês têm todas as frases, com cada motivo da lista', () => {
    const keys = [
      'sent',
      'queued',
      'notSent',
      'unknownRecipient',
      'reason.unknown',
      ...TRIP_TIMELINE_NFE_XML_DELIVERY_REASONS.map((reason) => `reason.${reason}`),
    ]
    for (const dictionary of [tripPt, tripEn]) {
      for (const key of keys) {
        const value = lookup(dictionary, `eventTimeline.itemTitle.nfeXml.${key}`)
        expect(typeof value).toBe('string')
        expect(String(value).length).toBeGreaterThan(0)
      }
    }
  })
})
