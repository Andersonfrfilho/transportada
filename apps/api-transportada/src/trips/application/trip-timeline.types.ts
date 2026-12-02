/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 158 D5/D6: o formato do item da linha do tempo e os tipos de leitura. Oito fontes viram uma
 * lista só, no mesmo molde de `trip-occurrence-feed.use-case.ts` — a diferença é que aqui a página é
 * decidida por três chaves (`occurredAt`, prioridade do `kind`, `id`), não duas, porque duas fontes
 * podem compartilhar o mesmo `occurredAt` (D8: a chegada e a troca de status que ela causa usam o
 * mesmo `now` do caso de uso).
 */
import type { EventLocationState } from '../../database/event-location.schema.js'
import type { TripCrewEventMember } from '../../database/trip.schema.js'
import type { TripFieldChannel } from '../domain/trip-field-channel.constant.js'
import type { OccurrenceCancellationView } from './occurrence-correction.port.js'
import type {
  NfeXmlDeliveryReason,
  NfeXmlDeliveryStatus,
} from '../../shared/nfe-xml-delivery.constant.js'

/**
 * Spec 158 D5. `TRIP_STOP_EVENT_KINDS.occurrence` nunca aparece aqui — não é escrito hoje.
 *
 * Spec 171: `trip.created` é o nono. Mesma fonte de `trip.status_changed` (`trip_status_events`,
 * `listCreatedRows`) — a leitura separa pelas duas linhas que `fromStatus = toStatus` nunca produz
 * numa transição real (`recordTripStatusChange` é no-op nesse caso; só `recordTripCreation` grava).
 */
export const TRIP_TIMELINE_KINDS = [
  'trip.dispatched',
  'trip.status_changed',
  'stop.arrived',
  /**
   * Spec 206 D12: a saída para a parada e o cancelamento dela. Entram no vocabulário **antes** de
   * `listStopEventRows` os mapear (Fase 2), porque o painel é cópia por valor desta lista e publica
   * primeiro (ADR-0081 §9) — a paridade é guardada por
   * `apps/frontend-transportada/test/trip/timeline.contract.ts`.
   */
  'stop.departed',
  'stop.departure_cancelled',
  'document.delivered',
  'document.returned',
  'stop.occurrence',
  'document.occurrence',
  'document.status_changed',
  'trip.created',
  /**
   * Spec 228 D6: a foto do canhoto (lida de trip_delivery_proofs) e a correção do endereço da parada
   * (lida das trilhas de correção humana). Entram no fim da lista e, como os demais, antes de a fonte
   * emitir, porque o painel é cópia por valor e publica primeiro (ADR-0081 §9).
   */
  'document.canhoto_photo',
  'stop.address_corrected',
  /**
   * Spec 249 D6: a tripulação trocada com a viagem na rua. Entra no fim da lista e **antes** de o painel
   * o conhecer (ADR-0081 §9: o painel publica primeiro; até lá ele descarta o item de `kind` que não
   * conhece em vez de reprovar a página — spec 206 D12).
   */
  'crew_transfer',
  /** Spec 257 D9: notas acrescentadas a uma viagem que já saiu — mesma regra: a API publica antes do painel. */
  'documents_added',
  /** A nota (ou a parada inteira) retirada de uma viagem ainda no barracão — mesma regra: a API publica antes do painel. */
  'document.released',
  /**
   * Spec 349 T2 (D8): o XML da NF-e mandado ao cliente, uma linha por destinatário de cada pedido. Entra no fim e junto
   * da frase do painel (o contrato de paridade cobra as duas listas iguais).
   */
  'document.nfe_xml_sent',
] as const
export type TripTimelineKind = (typeof TRIP_TIMELINE_KINDS)[number]

/**
 * Spec 158 D8: desempate de `occurredAt` igual — quanto **maior** a prioridade, mais acima o item
 * aparece. Tudo é decrescente, como a tupla `(occurred_at, prioridade, id) < cursor` do SQL exige.
 * A troca de status usa o mesmo `now` da chegada ou da entrega que a provocou; lida de cima para
 * baixo, a lista mostra o efeito acima da causa, como em qualquer instante mais recente.
 *
 * Spec 171 RF2: `trip.created` leva a prioridade **menor que qualquer outra** — nascer é sempre o
 * mais antigo de um empate, nunca o efeito de nada.
 */
export const TRIP_TIMELINE_KIND_PRIORITY: Readonly<Record<TripTimelineKind, number>> = {
  'trip.created': -1,
  'stop.arrived': 0,
  /**
   * Spec 206 D12 + spec 294: **-1**, abaixo de `stop.arrived` (0). Etapas marcadas junto nascem na mesma
   * transação e empatam em instante; lida de cima para baixo (decrescente), a lista mostra baixa,
   * chegada, saída — então a saída é a mais baixa (só `trip.created` empata com ela, e nascer e sair no
   * mesmo microssegundo não ocorre). Continua abaixo da troca de status que ela provoca (7).
   */
  'stop.departed': -1,
  'stop.departure_cancelled': 0,
  'stop.occurrence': 1,
  'document.occurrence': 2,
  'document.returned': 3,
  'document.delivered': 4,
  'document.status_changed': 5,
  'trip.dispatched': 6,
  'trip.status_changed': 7,
  /** Spec 228 D6: logo abaixo de `document.delivered` (4) — foto e baixa saem da mesma transação e empatam. */
  'document.canhoto_photo': 3,
  /** Spec 228 D6: acima de `stop.occurrence` (1) — a correção é efeito do relato de endereço errado. */
  'stop.address_corrected': 2,
  /** Spec 249: não é causa nem efeito de outro evento; no empate de instante fica acima de todos. */
  crew_transfer: 8,
  /** Spec 257: como a transferência, não é causa nem efeito de outro evento. */
  documents_added: 8,
  /** Retirar não é causa nem efeito de outro evento da viagem. */
  'document.released': 8,
  /** Spec 349: o envio do XML não é causa nem efeito de outro evento da viagem. */
  'document.nfe_xml_sent': 8,
}

export type TripTimelineStopReference = {
  readonly id: string
  readonly sequence: number
}

/**
 * `number`/`series` seguem `TripOccurrenceFeedItem.invoiceNumber/invoiceSeries` (anuláveis): o
 * vínculo pode ser de um `freightCalculationId` sem NF-e importada ainda.
 */
export type TripTimelineDocumentReference = {
  readonly id: string
  readonly number: string | null
  readonly series: string | null
}

/**
 * Spec 161 T11 (RF12/CA7): a contagem de fotos, **nunca** URL assinada — nem de original, nem de
 * miniatura. Quem quer ver a foto abre a ocorrência (painel ou feed), que é onde RF8/RF9/RF10 já
 * assinam.
 */
export type TripTimelineOccurrenceReference = {
  readonly attachmentCount: number
  /** Spec 240 RF9: `null` na ocorrência ativa (e sempre na de parada); a cancelada continua listada. */
  readonly cancellation: OccurrenceCancellationView | null
  readonly note: string
  readonly typeName: string
}

/**
 * ADR-0081 §6: as cinco chaves exatas que o painel valida. `distanceMeters` é derivada no servidor
 * (haversine contra o ponto vivo da parada em `geocoded_addresses`) e é `null` sem ponto de referência.
 */
export type TripTimelineLocation = {
  readonly accuracyMeters: number | null
  readonly capturedAt: string
  readonly distanceMeters: number | null
  readonly latitude: number
  readonly longitude: number
}

/** As fontes que não carimbam posição (status, ocorrências, documentos) — "não se aplica". */
export const NO_EVENT_LOCATION = { location: null, locationState: null } as const

/** Spec 228 D8: quem mudou a coordenada do endereço; `refinement` é o refino de precisão pedido por pessoa. */
export const TRIP_TIMELINE_ADDRESS_CHANGE_ORIGINS = [
  'contractor',
  'driver',
  'operator',
  'refinement',
] as const
export type TripTimelineAddressChangeOrigin = (typeof TRIP_TIMELINE_ADDRESS_CHANGE_ORIGINS)[number]

/** `displacementMeters` é `null` sem ponto anterior e no refino (que não guarda o anterior); metros não revelam onde. */
export type TripTimelineAddressChange = {
  readonly displacementMeters: number | null
  readonly origin: TripTimelineAddressChangeOrigin
}

/**
 * Spec 249 RF4: o que a transferência mostra. `costDifference` é dinheiro (`trip.financials`) e a rota
 * o tira sem a permissão — a chave sai, nunca vira `null` (spec 153 D10).
 */
export type TripTimelineCrewTransfer = {
  readonly costDifference: string
  readonly mdfeDriverDivergence: boolean
  readonly nextCrew: readonly TripCrewEventMember[]
  readonly previousCrew: readonly TripCrewEventMember[]
  readonly reason: string
}

/** Spec 257 RF: o que o acréscimo mostra — quantas notas, por quê e os dois avisos fiscais. Sem dinheiro. */
export type TripTimelineDocumentsAdded = {
  readonly documentCount: number
  readonly documentsWithoutCte: number
  readonly mdfeDocumentDivergence: boolean
  readonly reason: string
}

/** O que a retirada mostra: de qual parada saiu, se foi a parada inteira e o motivo digitado. */
export type TripTimelineDocumentRelease = {
  readonly note: string | null
  readonly scope: 'document' | 'stop'
  readonly stopLabel: string | null
}

/**
 * Spec 349 T2 (D8): o que o envio do XML mostra. O endereço só mascarado (`null` no "não enviado" sem destinatário);
 * `status` é o estado de agora do registro e `reason` o motivo da lista fechada, só em `failed`/`skipped`.
 */
export type TripTimelineNfeXmlDelivery = {
  readonly addressMasked: string | null
  readonly reason: NfeXmlDeliveryReason | null
  readonly status: NfeXmlDeliveryStatus
}

export type TripTimelineItem = {
  /** Spec 228 D8: a chave só existe em `stop.address_corrected` — em outro kind nem `null` aparece. */
  readonly addressChange?: TripTimelineAddressChange
  readonly actorName: string | null
  /** `null` = canal não registrado (D3/D6) — nunca um valor inventado. */
  readonly channel: TripFieldChannel | null
  /**
   * Spec 158 T12 (spec 156 T8c): `trips.close_reason`, só em `trip.status_changed` para
   * `completed`. O `completed` derivado (`deriveTripStatus`, quando a última nota fecha) nunca tem
   * motivo: `close_reason` só é escrito por `POST /trips/:id/close`.
   */
  readonly closeReason: string | null
  /** Spec 249: a chave só existe em `crew_transfer` — em outro kind nem `null` aparece. */
  readonly crewTransfer?: TripTimelineCrewTransfer
  /** Spec 257: a chave só existe em `documents_added` — em outro kind nem `null` aparece. */
  readonly documentsAdded?: TripTimelineDocumentsAdded
  /** A chave só existe em `document.released` — em outro kind nem `null` aparece. */
  readonly documentRelease?: TripTimelineDocumentRelease
  readonly document: TripTimelineDocumentReference | null
  /** Só em `*.status_changed`; os dois vocabulários (viagem, nota) cabem na mesma string. */
  readonly fromStatus: string | null
  readonly id: string
  /**
   * `true` quando o autor é uma integração (conta de serviço, cron, futuras integrações), não uma
   * pessoa. O painel não adivinha pelo nome vazio: nome ausente é "autor não identificado".
   */
  readonly isSystemActor: boolean
  readonly kind: TripTimelineKind
  /**
   * Spec 205 RF6: a baixa veio pelo "Registrar entrega depois" da app do motorista — só pode ser
   * `true` em `document.delivered`/`document.returned`. Dado, não rótulo: a tela não o interpreta.
   */
  readonly lateRegistration: boolean
  /** ADR-0081 §6: `null` sem `trip.event-location` (a rota recorta) ou sem ponto capturado. */
  readonly location: TripTimelineLocation | null
  /** Por que há ou não ponto; `null` = não se aplica. Nunca recortado: não revela onde. */
  readonly locationState: EventLocationState | null
  /** Spec 349: a chave só existe em `document.nfe_xml_sent` — em outro kind nem `null` aparece. */
  readonly nfeXmlDelivery?: TripTimelineNfeXmlDelivery
  readonly occurrence: TripTimelineOccurrenceReference | null
  readonly occurredAt: string
  readonly onBehalfOfDriverName: string | null
  /** D6: só quando `channel = 'office'` e a diferença para `occurredAt` passa de 60 s. */
  readonly recordedAt: string | null
  /** Só em `document.returned`. */
  readonly returnReason: string | null
  readonly stop: TripTimelineStopReference | null
  readonly toStatus: string | null
}

/**
 * Cursor tipado, nunca serializado cru: `parseTripTimelineCursor`/`encodeTripTimelineCursor`
 * (`trip-timeline-cursor.service.ts`) fazem base64url de JSON. A validação Zod do valor que chega
 * pela querystring é da T6 (rota) — aqui o parse já assume um cursor bem formado, porque quem o
 * produziu foi esta mesma leitura, na página anterior.
 *
 * `occurredAt` é **texto com microssegundos** (`YYYY-MM-DDTHH:mm:ss.SSSSSSZ`, UTC), nunca `Date` —
 * `Date` só guarda milissegundos, e `occurred_at` é `timestamptz` com microssegundos. Um cursor em
 * `Date` arredonda o instante para baixo e a comparação `(occurred_at, prioridade, id) < cursor`
 * passa a excluir, na página seguinte, linhas com o mesmo instante do cursor mas microssegundos
 * maiores — o caso de vários eventos gravados no mesmo `now()` de uma transação (T9).
 */
export type TripTimelineCursor = {
  readonly id: string
  readonly kindPriority: number
  readonly occurredAt: string
}

export type ReadTripTimelineParams = {
  readonly companyId: string
  readonly cursor: TripTimelineCursor | null
  /**
   * Spec 233 D7: só a nota pedida. O que não pertence a nota nenhuma (viagem, parada) passa; o de
   * outra nota não. Ausente = a viagem inteira.
   */
  readonly documentId?: string
  /** Parada da nota pedida; `null` = nota sem parada, logo nenhum evento de parada. Com `documentId`. */
  readonly documentStopId?: string | null
  readonly limit: number
  readonly tripId: string
}

export type ReadTripTimelineResult = {
  readonly items: readonly TripTimelineItem[]
  readonly nextCursor: string | null
}
