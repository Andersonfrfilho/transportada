/* Copyright (c) 2026 Ada Technology. MIT License. */

import type { DriverReturnReason } from './tripReturnReason.types'
import type {
  CoverableSuggestionStop,
  LeftoverStop,
} from '@/modules/routing/shared/suggestionLeftover.service'

import type {
  DeclaredAmountScope,
  OccurrenceAttachmentMode,
  OccurrenceItemsMode,
} from './occurrence.constant'
import type {
  OccurrenceQuantityUnit,
  STOP_ORDER_ERROR_CODE,
  STOP_ORDER_SOURCE,
  TripCrewRole,
} from './trip.constant'
/**
 * ADR-0043 §1: `open`/`closed` migraram para os estados da viagem (`open → draft`,
 * `closed → completed`). ADR-0058 acrescentou `on_delivery_route`, a viagem na estrada.
 *
 * ⚠️ Cópia por valor de `TRIP_STATUSES` da API — o bundle não carrega código de lá.
 */
/**
 * Onde o dia termina. ⚠️ Só `resolveRouteEndAddressKey` interpreta isto — a tela **imprime** a
 * política, nunca decide por ela (spec 110 D4a).
 */
export const ROUTE_END_POLICIES = ['address', 'depot', 'last_stop'] as const
export type RouteEndPolicy = (typeof ROUTE_END_POLICIES)[number]

export const TRIP_STATUS = [
  /** Spec 217 (D1): a viagem que ainda não tem motorista **e** veículo — o primeiro da máquina. */
  'awaiting_crew',
  'cancelled',
  'completed',
  'dispatched',
  'draft',
  'in_transit',
  'loading',
  'on_delivery_route',
  'route_planned',
  'separating',
] as const
export type TripStatus = (typeof TRIP_STATUS)[number]

/** ADR-0043 §1: estado da nota dentro da viagem — coluna `separation_status`. */
export const TRIP_DOCUMENT_SEPARATION_STATUS = [
  'delivered',
  'loaded',
  'pending',
  'returned',
  'separated',
] as const
export type TripDocumentSeparationStatus = (typeof TRIP_DOCUMENT_SEPARATION_STATUS)[number]

export type TripDriverLine = Readonly<{
  /**
   * Contato **corrente** do motorista, da ficha da frota — vazio quando ela não tem. Nome e CPF
   * continuam sendo o retrato de quando a viagem foi montada.
   */
  driverEmail?: string | null
  driverId: string
  driverName: string
  /** Spec 156 D11: `null` para quem lê a viagem sem `fleet.read` (e-mail e telefone também). */
  driverTaxId: string | null
  /**
   * Spec 327: o valor combinado com esta pessoa nesta viagem. Só vem com `trip.financials`;
   * ausente ou `null` é "não informado" (a viagem usa a diária estimada).
   */
  paidAmount?: string | null
  position: number
  driverPhone?: string | null
  /**
   * Spec 149 / ADR-0065: motorista ou ajudante — só `driver` entra no MDF-e. Campo novo, nasce
   * opcional (spec 078 D2): API antiga não manda; frente nova precisa aceitar a ausência.
   */
  role?: TripCrewRole
}>

/** A origem do número de receita: realizado, previsto pela parametrização, ou sem regra cadastrada. */
export type TripRevenueSource = 'estimated' | 'measured' | 'missing' | 'period'

export type TripAmounts = Readonly<{
  /**
   * `null` quando nenhuma nota tem valor conhecido — e **nunca zero**, que diria carga sem valor.
   * Ausente (spec 153 T710) quando a API redige por falta de `trip.financials`: chave que some do
   * corpo, distinta de `null` calculado.
   */
  documentsTotal?: null | string
  revenueSource: TripRevenueSource
  /** Ausente pelo mesmo motivo de `documentsTotal` (spec 153 T710) — nunca vira zero. */
  revenueTotal?: string
  /**
   * Spec 259: gasto, lucro e margem da mesma conta do detalhe. Nascem opcionais (spec 078 D2: o
   * painel publica antes da API) e somem sem `trip.financials`, como a receita.
   */
  costTotal?: null | string
  /** `true` quando a valoração tem lacuna (custo ou receita incompleta): o lucro sai marcado "parcial". */
  hasGaps?: boolean
  marginPercentage?: null | string
  marginTotal?: null | string
}>

/** Spec 259: a fatia de volume da ocupação na linha da lista — `null` quando não há capacidade em m³. */
export type TripListVolumeOccupancy = Readonly<{
  documentsWithoutVolume: number
  occupancyRatio: string
  source: TripOccupancy['source']
}>

/** Spec 259: a fatia de peso da ocupação na linha da lista — `null` quando a ficha não tem teto. */
export type TripListWeightOccupancy = Readonly<{
  documentsWithoutWeight: number
  payloadRatio: string | null
  source: TripCargoWeight['source']
}>

/** Spec 259: o resumo de ocupação do item de `GET /trips`. Não é o `TripOccupancy` do detalhe. */
export type TripOccupancySummary = Readonly<{
  capacityUnknownReason: CapacityUnknownReason | null
  volume: TripListVolumeOccupancy | null
  weight: TripListWeightOccupancy | null
}>

export type Trip = Readonly<{
  /**
   * Quanto a carga vale e quanto ela rende. Opcional porque campo novo nasce assim (spec 078 D2), e
   * `null` porque a API só a calcula na listagem — nas outras leituras a viagem vem sem conta.
   */
  amounts?: TripAmounts | null
  companyId: string
  /**
   * Quem dirige, na ordem em que a viagem os pareou. Lista vazia é viagem sem motorista — que
   * existe, e a tela diz isso em vez de deixar a linha muda.
   */
  driverNames: readonly string[]
  createdAt: string
  /**
   * Spec 107 D3: quando o ETA das paradas foi calculado. ⚠️ Anda **em par** com `estimatedFinishAt`
   * — hora sem carimbo é previsão sem idade, e a tela imprimiria uma estimativa de ontem como se
   * fosse de agora.
   */
  estimatedArrivalFrozenAt?: null | string
  /** Spec 107 D3: o ETA mais tardio das paradas — quando este caminhão fica livre. */
  estimatedFinishAt?: null | string
  id: string
  /**
   * Spec 259: a ocupação da linha da lista (o campo `occupancy` do item, renomeado porque o detalhe
   * usa o mesmo nome com outra forma). Ausente é API anterior, viagem sem veículo ou resposta malformada.
   */
  occupancySummary?: TripOccupancySummary | null
  /** Spec 065 D4c: `null` é "derive da classificação das notas", não "não precisa". */
  requiresMdfe: boolean | null
  requiresMdfeReason: null | string
  status: TripStatus
  updatedAt: string
  /**
   * Spec 217 (RF1/D1): `null` é a viagem `awaiting_crew` que ainda não tem veículo — nunca uma
   * string vazia inventada. A tela mostra "a definir", nunca o vazio cru.
   */
  vehicleId: null | string
}>

/**
 * Spec 073 RF4/CA10: de onde saiu o endereço para o qual o motorista foi. `delivery` é o
 * `<entrega>` da nota; `recipient`, o cadastro do destinatário. Nulo é vínculo anterior à spec,
 * ou nota que não resolve a destino algum — a tela cala, em vez de afirmar a origem errada.
 */
export const TRIP_DESTINATION_ORIGINS = ['delivery', 'recipient'] as const

export type TripDestinationOrigin = (typeof TRIP_DESTINATION_ORIGINS)[number]

export type TripDocument = Readonly<{
  createdAt: string
  deliveredAt: null | string
  destinationOrigin: null | TripDestinationOrigin
  freightCalculationId: null | string
  id: string
  loadedAt: null | string
  nfeDocumentId: null | string
  releasedAt: null | string
  returnedAt: null | string
  returnReason: null | string
  separatedAt: null | string
  separationStatus: TripDocumentSeparationStatus
  stopId: null | string
  tripId: string
  updatedAt: string
}>

/**
 * ⚠️ Cópia por valor de `TRIP_FIELD_CHANNELS` da API (ADR-0067 §2, ADR-0068 §3) — o bundle não
 * carrega código de lá. `backoffice` (spec 158 D2): ação da tela do escritório que **não** é em
 * nome do motorista — não exige `onBehalfOfDriverName`.
 */
export const TRIP_FIELD_CHANNELS = ['driver_app', 'office', 'whatsapp', 'backoffice'] as const
export type TripFieldChannel = (typeof TRIP_FIELD_CHANNELS)[number]

/**
 * Spec 161 T24 (RF8): o anexo de foto lido pelas três telas — painel da nota, feed e detalhe.
 * `downloadUrl` é o original, `thumbnailUrl` a miniatura — os dois presigned de 5 min, e a lista
 * usa a miniatura, nunca o original, até o usuário abrir a foto (CA6b). `thumbnailUrl` ausente
 * (foto de WhatsApp, D14) cai para o original (RF32b). `expired: true` vem **sem** nenhuma das
 * duas URLs (D11) — a tela mostra o selo de foto expirada, nunca `<img>`.
 */
export type OccurrenceAttachment = Readonly<{
  downloadUrl?: string
  expired: boolean
  expiresAt?: string
  id: string
  mimeType: string
  position: number
  thumbnailUrl?: string
}>

/** Spec 079 T020: o que houve com um item da carga. Só anota — não muda o estado da nota. */
export type TripOccurrence = Readonly<{
  /** Spec 156 T9 (D3, M1): nasce opcional — API na frente do bundle não pode servir sem ele. */
  actorName?: null | string
  /** Spec 161 T6/T22/T24: fotos gravadas, ordenadas por `position` (RF9) — a grade de miniaturas
   * consome o conteúdo; ausente vira `[]` sem derrubar a tela. */
  attachments?: readonly OccurrenceAttachment[]
  channel?: TripFieldChannel
  createdAt: string
  id: string
  note: string
  occurrenceTypeId: string
  onBehalfOfDriverName?: null | string
  /** Vazio é a nota inteira: recusa total não tem item a apontar. Legado — ver `productCodes`. */
  productCode: string
  /**
   * Os itens apontados pela ocorrência; lista vazia é a nota inteira. Ausente é resposta de uma
   * API anterior ao campo, e aí quem responde é `productCode`.
   */
  productCodes?: readonly string[]
  /**
   * Spec 166: o mesmo item com a contagem. `quantity` é string decimal — a quantidade é `numeric`
   * no banco e nunca vira float binário no caminho. Nulo é item sem contagem, que continua válido.
   */
  products?: readonly OccurrenceProduct[]
  /** Spec 167: uma entrada por correção, com o conjunto de itens que valia antes dela. */
  corrections?: readonly OccurrenceCorrection[]
  /** Spec 167: `null` é "não foi cancelada" — ausente é "esta API ainda não publica o campo". */
  cancellation?: null | OccurrenceCancellation
  stage: 'delivery' | 'separation'
  /** Spec 241 RF5: ausente é API anterior ao campo e lê `true`. */
  typeAllowsMultipleItems?: boolean | null
  /** Spec 241 RF5: o tipo **atual** carrega itens? Ausente é API anterior ao campo e lê `optional`. */
  typeItemsMode?: OccurrenceItemsMode | null
  /** Spec 255 RF6: o ícone do tipo; nulo ou ausente é sem ícone. Ausente é API anterior. */
  typeIconName?: null | string
  /** O nome que a empresa deu ao tipo — a tela imprime isto, nunca um id. */
  typeName: string
}>

/**
 * Spec 156 T9: `GET /trips/occurrence-types/field` — o catálogo de ocorrência de nota do escritório.
 *
 * Spec 179 T304: `attachmentMode` passou a sair junto (o mesmo campo que a rota `/me` do motorista
 * ganhou) — ausente é API anterior ao campo, e esta tela ainda não usa o valor.
 */
export type FieldOccurrenceType = Readonly<{
  attachmentMode?: OccurrenceAttachmentMode
  /** Spec 247 TP.1: os requisitos efetivos da devolução; ausentes são API anterior. */
  declaredAmountLabel?: string
  declaredAmountMode?: OccurrenceAttachmentMode
  declaredAmountScope?: DeclaredAmountScope
  id: string
  /** Spec 255 RF3: o ícone do tipo; nulo ou ausente é sem ícone. Ausente é API anterior. */
  iconName?: null | string
  /** Spec 246: a quantidade mínima de produtos (nulo = todos os itens); ausente é API anterior. */
  itemsMinimumCount?: null | number
  itemsMode?: OccurrenceAttachmentMode
  name: string
  noteMode?: OccurrenceAttachmentMode
  photoMinimumCount?: number
  photoMode?: OccurrenceAttachmentMode
  referenceNumberLabel?: string
  referenceNumberMode?: OccurrenceAttachmentMode
  signatureMode?: OccurrenceAttachmentMode
}>

/**
 * O que o registro devolve: a ocorrência mais o e-mail pronto.
 *
 * ⚠️ O texto volta **para o operador conferir e enviar**, não para o sistema enviar — o
 * destinatário é externo. `null` quando o tipo não tem modelo.
 */
/**
 * Spec 166 RF1/RF5: o item da nota apontado pela ocorrência, com a contagem. Os dois campos andam
 * juntos — quantidade sem unidade é número sem significado, e o banco recusa o par quebrado.
 */
export type OccurrenceProduct = Readonly<{
  code: string
  /** Spec 247 (ADR-0081 §9): o valor pago da linha antes da correção — a API ainda não o publica. */
  declaredAmount?: null | string
  quantity: null | string
  unit: null | OccurrenceQuantityUnit
  /** Spec 247 (ADR-0081 §9): o valor unitário copiado no registro — a API ainda não o publica. */
  unitValue?: null | string
}>

/** Spec 167 RF1: o que a ocorrência dizia antes de uma correção, com quem corrigiu e quando. */
export type OccurrenceCorrection = Readonly<{
  correctedAt: string
  /** `null` quando o vínculo de quem corrigiu já não está ativo — a API publica o que lê. */
  correctedByName: null | string
  previousItems: readonly OccurrenceProduct[]
}>

/** Spec 167 RF6: a ocorrência cancelada continua visível — com motivo e autor, nunca apagada. */
export type OccurrenceCancellation = Readonly<{
  cancelledAt: string
  /** `null` quando o vínculo de quem cancelou já não está ativo — a API publica o que lê. */
  cancelledByName: null | string
  reason: string
}>

export type RegisteredOccurrence = Omit<TripOccurrence, 'attachments'> &
  Readonly<{
    /** ⚠️ O registro devolve o formato **estreito** do anexo (`{ id, position }`, sem URL — RF6/D5),
     * diferente do `attachments` completo da leitura. */
    attachments: readonly Readonly<{ id: string; position: number }>[]
    /** Spec 185 T6.1 (RF2/RF3): a ocorrência de separação também tenta o despacho automático. */
    autoDispatch?: AutoDispatchOutcome
  }>

/**
 * Spec 240: o que as duas escritas da 167 devolvem — a ocorrência com `corrections` e
 * `cancellation` já aplicados, o anexo no formato estreito e **sem** `email`/`autoDispatch`.
 */
export type OccurrenceWriteResult = Omit<TripOccurrence, 'attachments'> &
  Readonly<{ attachments: readonly Readonly<{ id: string; position: number }>[] }>

/** Spec 240 RF2: `quantity` e `unit` andam juntos; ausentes, o item vai sem contagem. */
export type CorrectOccurrenceItemInput = Readonly<{
  code: string
  /** Spec 247 RF13: o valor pago da linha — ausente mantém, `null` limpa, texto vale. */
  declaredAmount?: null | string
  quantity?: string
  unit?: OccurrenceQuantityUnit
}>

export type CorrectTripOccurrenceItemsInput = TripDocumentActionInput &
  Readonly<{
    /** Spec 247 RF13: o valor pago da ocorrência — ausente mantém, `null` limpa, texto vale (nunca junto do de linha). */
    declaredAmount?: null | string
    idempotencyKey: string
    /** Substitui o conjunto inteiro — não é edição item a item. */
    items: readonly CorrectOccurrenceItemInput[]
    occurrenceId: string
    /** Spec 247 RF13: o número do documento do cliente — os mesmos três estados. */
    referenceNumber?: null | string
  }>

export type CancelTripOccurrenceInput = TripDocumentActionInput &
  Readonly<{ idempotencyKey: string; occurrenceId: string; reason: string }>

/**
 * Spec 185 (D4, ADR-0074 §1/§2): cópia por valor de `TryAutoDispatchTripResult`
 * (`apps/api-transportada/src/trips/application/try-auto-dispatch-trip.use-case.ts`) — o gatilho
 * automático nunca usa `force`; um gate recusado não desfaz a escrita da nota, só deixa a viagem
 * esperando o botão "Despachar".
 */
export const TRIP_DISPATCH_BLOCKED_CODES = [
  'TRIP_HAS_NO_ROUTE',
  'TRIP_HAS_UNSCHEDULED_STOPS',
  /** Spec 185 revisão (achado 2 da API): o gatilho falhou por outro motivo — sem `details`. */
  'TRIP_AUTO_DISPATCH_FAILED',
] as const
export type TripDispatchBlockedCode = (typeof TRIP_DISPATCH_BLOCKED_CODES)[number]

export type AutoDispatchOutcome = Readonly<
  | {
      code: TripDispatchBlockedCode
      details?: Readonly<{ stopIds: readonly string[] }>
      outcome: 'blocked'
    }
  | { outcome: 'dispatched' }
>

/**
 * Spec 158 D5: ⚠️ Cópia por valor de `TRIP_TIMELINE_KINDS` da API
 * (`trip-timeline.types.ts`) — o bundle não carrega código de lá. `TRIP_STOP_EVENT_KINDS.occurrence`
 * nunca aparece aqui — não é escrito hoje.
 */
export const TRIP_TIMELINE_KINDS = [
  'trip.dispatched',
  'trip.status_changed',
  'stop.arrived',
  /** Spec 206 D12: a saída para a parada e o cancelamento dela. Prioridade 0 na API, como `stop.arrived`. */
  'stop.departed',
  'stop.departure_cancelled',
  'document.delivered',
  'document.returned',
  'stop.occurrence',
  'document.occurrence',
  'document.status_changed',
  'trip.created',
  /** Spec 228 D6: a foto do canhoto e a correção do endereço da parada. Prioridades 3 e 2 na API. */
  'document.canhoto_photo',
  'stop.address_corrected',
  /** Spec 249 D6: a troca de motorista/ajudante com a viagem na rua. Prioridade 8 na API. */
  'crew_transfer',
  /** Spec 257 D9: notas acrescentadas a uma viagem que já saiu. Prioridade 8 na API. */
  'documents_added',
  /** A nota retirada do rascunho. Prioridade 8 na API: sem causa nem efeito entre os eventos. */
  'document.released',
  /** Spec 349 T2 (D8): o XML da nota enviado (ou não) ao cliente, por destinatário. Prioridade 8 na API. */
  'document.nfe_xml_sent',
] as const
export type TripTimelineKind = (typeof TRIP_TIMELINE_KINDS)[number]

/** Spec 196 RF10: por que o item tem ou não ponto — o vocabulário fechado de `locationState`. */
export const TRIP_TIMELINE_LOCATION_STATES = ['captured', 'unavailable', 'expired'] as const
export type TripTimelineLocationState = (typeof TRIP_TIMELINE_LOCATION_STATES)[number]

/** ADR-0081 §6: a distância até a parada vem derivada do servidor — nunca calculada aqui. */
export type TripTimelineLocation = Readonly<{
  accuracyMeters: null | number
  capturedAt: string
  distanceMeters: null | number
  latitude: number
  longitude: number
}>

export type TripTimelineStopReference = Readonly<{ id: string; sequence: number }>

/** `number`/`series` anuláveis, no molde de `TripOccurrenceFeedItem.invoiceNumber/invoiceSeries`. */
export type TripTimelineDocumentReference = Readonly<{
  id: string
  number: null | string
  series: null | string
}>

/** Spec 161 T24 (RF12): a contagem de fotos, sem URL nenhuma — quem quer ver abre a ocorrência. */
export type TripTimelineOccurrenceReference = Readonly<{
  attachmentCount?: number
  /** Spec 240 RF9: `null` é ativa; ausente é API anterior ao campo e o adaptador a lê como `null`. */
  cancellation?: null | OccurrenceCancellation
  note: string
  typeName: string
}>

/** Spec 158 D6: o formato do item da linha do tempo. Nunca id de usuário nem imagem; a coordenada entrou pela ADR-0081 §6 e §6.1. */
/** Spec 228 D8: a origem da correção do endereço; `refinement` é o refino de precisão pedido por pessoa. */
export const TRIP_TIMELINE_ADDRESS_CHANGE_ORIGINS = [
  'contractor',
  'driver',
  'operator',
  'refinement',
] as const
export type TripTimelineAddressChangeOrigin = (typeof TRIP_TIMELINE_ADDRESS_CHANGE_ORIGINS)[number]

/** `displacementMeters` é `null` sem ponto anterior e no refino. */
export type TripTimelineAddressChange = Readonly<{
  displacementMeters: null | number
  /** Spec 294: texto livre na leitura — origem que este painel não conhece cai num rótulo neutro. */
  origin: string
}>

export const TRIP_TIMELINE_CREW_ROLES = ['driver', 'helper'] as const
export type TripTimelineCrewRole = (typeof TRIP_TIMELINE_CREW_ROLES)[number]

/** Spec 249 D6: o retrato de quem estava na viagem — id, nome, papel e posição, nunca o CPF. */
export type TripTimelineCrewMember = Readonly<{
  driverId: string
  name: string
  position: number
  role: TripTimelineCrewRole
}>

/** `costDifference` é dinheiro: a chave sai sem `trip.financials`, nunca vira `null`. */
export type TripTimelineCrewTransfer = Readonly<{
  costDifference?: string
  mdfeDriverDivergence: boolean
  nextCrew: readonly TripTimelineCrewMember[]
  previousCrew: readonly TripTimelineCrewMember[]
  reason: string
}>

/** Spec 257 D9: sem lista de notas — só a contagem, a sinalização fiscal e o motivo. */
export type TripTimelineDocumentsAdded = Readonly<{
  documentCount: number
  documentsWithoutCte: number
  mdfeDocumentDivergence: boolean
  reason: string
}>

/** A retirada da nota: de qual parada saiu, se foi a parada inteira e o motivo digitado. */
export type TripTimelineDocumentRelease = Readonly<{
  note: null | string
  scope: 'document' | 'stop'
  stopLabel: null | string
}>

/** Spec 349: cópia por valor de `NFE_XML_DELIVERY_STATUSES` da API (paridade em `test/trip/timeline-nfe-xml.contract.ts`). */
export const TRIP_TIMELINE_NFE_XML_DELIVERY_STATUSES = [
  'queued',
  'sent',
  'failed',
  'skipped',
] as const
export type TripTimelineNfeXmlDeliveryStatus =
  (typeof TRIP_TIMELINE_NFE_XML_DELIVERY_STATUSES)[number]

/** Spec 349: cópia por valor de `NFE_XML_DELIVERY_REASONS` da API (mesma paridade). */
export const TRIP_TIMELINE_NFE_XML_DELIVERY_REASONS = [
  'no_recipient',
  'xml_unavailable',
  'attachment_too_large',
  'mail_not_ready',
  'recipient_not_allowed',
  'document_not_authorized',
  'send_failed',
  'bounced',
] as const
export type TripTimelineNfeXmlDeliveryReason =
  (typeof TRIP_TIMELINE_NFE_XML_DELIVERY_REASONS)[number]

/** Spec 349 T2: um destinatário do XML da nota — o endereço só sai mascarado. Listas em `trip.constant.ts`. */
export type TripTimelineNfeXmlDelivery = Readonly<{
  addressMasked: null | string
  reason: null | TripTimelineNfeXmlDeliveryReason
  status: TripTimelineNfeXmlDeliveryStatus
}>

export type TripTimelineItem = Readonly<{
  /** Spec 228 D8: só em `stop.address_corrected`. Ausente em qualquer outro kind. */
  addressChange?: TripTimelineAddressChange
  actorName: null | string
  /** `null` = canal não registrado (D3/D6) — nunca um valor inventado. */
  channel: null | TripFieldChannel
  /** Spec 158 T12: só em `trip.status_changed` para `completed` manual (encerramento pelo botão). */
  closeReason: null | string
  /** Spec 249 D6: só em `crew_transfer`, e nele é obrigatória. */
  crewTransfer?: TripTimelineCrewTransfer
  document: null | TripTimelineDocumentReference
  /** Spec 257 D9: só em `documents_added`, e nele é obrigatório. */
  documentsAdded?: TripTimelineDocumentsAdded
  /** Só em `document.released`, e nele é obrigatório. */
  documentRelease?: TripTimelineDocumentRelease
  /** Spec 349 T2: só em `document.nfe_xml_sent`, e nele é obrigatório. */
  nfeXmlDelivery?: TripTimelineNfeXmlDelivery
  /** Só em `*.status_changed`. */
  fromStatus: null | string
  id: string
  /** `true` quando o autor é uma integração, não uma pessoa. Ausente na API anterior ao campo. */
  isSystemActor?: boolean
  kind: TripTimelineKind
  /** Spec 205 RF8: baixa registrada depois ("registrar entrega depois"). Ausente na API anterior. */
  lateRegistration?: boolean
  /** Spec 294 RF2: etapa que o motorista pulou, registrada junto do evento seguinte. Ausente na API anterior. */
  recordedTogether?: boolean
  /** Spec 196 RF9/RF10: sempre presente — `null` quando o toque não carimbou (T6.4). */
  location: null | TripTimelineLocation
  locationState: null | TripTimelineLocationState
  occurrence: null | TripTimelineOccurrenceReference
  occurredAt: string
  onBehalfOfDriverName: null | string
  /** D6: só quando `channel = 'office'` e a diferença para `occurredAt` passa de 60 s. */
  recordedAt: null | string
  /** Só em `document.returned`. */
  returnReason: null | string
  stop: null | TripTimelineStopReference
  toStatus: null | string
}>

export type TripTimelinePage = Readonly<{
  items: readonly TripTimelineItem[]
  nextCursor: null | string
}>

/** Spec 079 T019: o que vai dentro da nota. Sem NCM e CFOP — ver o caso de uso na API. */
export type TripDocumentProduct = Readonly<{
  code: string
  commercialUnit: string
  description: string
  ordinal: number
  quantity: string
  totalValue: string
  unitValue: string
}>

/** Spec 236: o prazo de entrega da nota. `not_applicable` da API chega como `null`, nunca como estado. */
export type TripDocumentDeliveryDeadline =
  | Readonly<{ businessDaysRemaining: number; dueOn: string; state: 'on_time' }>
  | Readonly<{ dueOn: string; state: 'due_today' }>
  | Readonly<{ businessDaysLate: number; dueOn: string; state: 'overdue' }>
  | Readonly<{ deliveredOn: string; dueOn: string; state: 'delivered_on_time' }>
  | Readonly<{
      businessDaysLate: number
      deliveredOn: string
      dueOn: string
      state: 'delivered_late'
    }>

export type TripDocumentDetail = TripDocument &
  Readonly<{
    cteAuthorized: boolean
    fiscalStatus: string
    /** Spec 164 T15 (RF21): esta nota tem tratativa de ocorrência aberta. Ausente é API anterior. */
    openOccurrenceCase?: boolean
    /** Spec 223 RF4: baixada sem canhoto que a configuração exige. Ausente é API anterior. */
    proofPending?: boolean
    /** Spec 321 D4d: o cliente reteve o canhoto desta nota (coleta aberta). Ausente é API anterior. */
    canhotoRetained?: boolean
    /**
     * Spec 185 T6.1 (D1, ADR-0074 §4): esta nota sairia da viagem se despachasse agora — ocorrência
     * de separação, de tipo "segue sem a nota", sobre a nota inteira, e ainda não carregada. Ausente
     * é API anterior ao campo (spec 078 D2); `dispatchReadiness.service.ts` trata isso como `false`.
     */
    leavesBehindOnDispatch?: boolean
    /**
     * Spec 079 P2: quem recebe e como falar com ele. O telefone vem do `<enderDest><fone>` que a
     * nota já traz — nada é coletado.
     */
    contact?: Readonly<{
      contractorName: null | string
      name: string
      phone: null | string
      taxId: string
    }> | null
    /** Spec 079 T017: como a nota se chama na tela. `null` no vínculo que é só cálculo de frete. */
    nfeIssuedAt?: null | string
    nfeNumber?: null | string
    nfeSeries?: null | string
    nfeTotalValue?: null | string
    /** Spec 233 D5: quantos volumes a nota declara. Ausente é API anterior; `null`, nota sem a informação. */
    volumeCount?: null | number
    /** Peso bruto da nota em kg (decimal em texto). Ausente é API anterior; `null`, nota sem peso — nunca `0`. */
    cargoGrossWeight?: null | string
    cargoWeightSource?: 'estimated' | 'xml' | null
    /**
     * Spec 176: quanto esta nota rende de frete — nunca a mercadoria. `null`/ausente é "não há como
     * dizer" (`freightSource: 'missing'`/ausente), nunca `R$ 0,00`. Opcional: API anterior não manda.
     */
    freightAmount?: null | string
    /**
     * O nome da regra que produziu `freightAmount`. `null` com `freightAmount` preenchido é lacuna
     * real do caminho `measured` — o cálculo guardado não congela o nome da regra.
     */
    freightRuleName?: null | string
    freightSource?: TripDocumentFreightSource
    /** Spec 236: ausente é API anterior; `null`, nota sem prazo (sem chegada, sem perfil, devolvida…). */
    deliveryDeadline?: null | TripDocumentDeliveryDeadline
  }>

/** O mesmo vocabulário de `TripAmounts.revenueSource` (spec 065 D7). */
export type TripDocumentFreightSource = 'estimated' | 'measured' | 'missing'

/** Spec 252 (ADR-0100 §6): aviso de feriado numa parada. */
export type HolidayWarning = Readonly<{
  date: string
  cityIbgeCode: number
  cityName?: string
  reasons: readonly HolidayReason[]
}>

export type HolidayReason = Readonly<{
  scope: string
  origin: string
  name: string
}>

/** ADR-0043 §3, T014: as mesmas notas de `TripDetail.documents`, aninhadas sob a parada que as
 * agrupa — nunca uma cópia divergente. Nota sem parada não aparece em nenhum `TripStopDetail`. */
export type TripStopDetail = Readonly<{
  /** Spec 164 T15 (RF21): alguma nota desta parada tem tratativa aberta. Ausente é API anterior. */
  hasOpenOccurrence?: boolean
  /**
   * Onde a parada fica, no vocabulário do IBGE — a UF diz qual malha o mapa busca, o código do
   * município diz qual polígono desenhar. Opcionais: campo novo nasce assim (spec 078 D2).
   */
  cityCode?: string
  state?: string
  /** Spec 252 (ADR-0100 §6): avisos de feriado para a parada. Ausente é API anterior (spec 078 D2). */
  holidayWarnings?: readonly HolidayWarning[]
  addressKey: string
  /** Spec 079 T012: de `geocoded_addresses`; `null` é endereço ainda não geocodificado. */
  latitude?: null | string
  longitude?: null | string
  arrivedAt: null | string
  completedAt: null | string
  deliveryWindowEnd: null | string
  deliveryWindowStart: null | string
  documents: readonly TripDocumentDetail[]
  id: string
  label: string
  sequence: number
}>

/**
 * Spec 075: quanto do baú já foi ocupado. ⚠️ `source: 'estimated'` obriga a tela a imprimir a marca
 * de estimativa junto do número — há contrato guardando isso.
 */
/**
 * Spec 079: o peso da carga da viagem, com a origem. Uma nota estimada torna o total estimado, e a
 * tela é obrigada a imprimir a marca junto do número — há contrato guardando isso.
 */
export type TripCargoWeight = Readonly<{
  documentsWithoutWeight: number
  grossWeightKilograms: string
  /** Spec 093: o teto da ficha (`capacity_kg`) e quanto dele a carga ocupa. `null` sem teto. */
  maxPayloadKg: string | null
  payloadRatio: string | null
  source: 'declared' | 'estimated'
}>

/**
 * Spec 147 D2/RF4: por que `occupancy`/`capacityM3` estão nulos — nunca "capacidade desconhecida"
 * sem dizer o que falta. `null` quando a capacidade é conhecida.
 */
export type CapacityUnknownReason = 'bodyTypeMissing' | 'referenceMissing' | 'trailerMissing'

export type TripOccupancy = Readonly<{
  /** As medidas de onde o m³ saiu; `null` no degrau em que alguém digitou o volume. */
  capacityDimensions: Readonly<{ heightM: string; lengthM: string; widthM: string }> | null
  capacityM3: string
  capacitySource: 'measured' | 'declared' | 'reference'
  documentsWithoutVolume: number
  loadedM3: string
  occupancyRatio: string
  /**
   * Spec 085 G006: `measured` quando toda nota somou caixa medida pelo conferente, `partial` quando
   * alguma linha caiu na mediana da empresa. A pior origem manda, e a tela imprime a marca.
   */
  source: 'declared' | 'estimated' | 'measured' | 'partial'
}>

/**
 * Spec 076: a fatia do baú de cada parada. ⚠️ Representação proporcional, **não plano de estiva** —
 * a NF-e não traz dimensão de volume, e não há como dizer onde cada caixa vai.
 */
export type TripPlacedBox = Readonly<{
  /**
   * Spec 148 D5: as entregas anteriores que a caixa cobre (`overEarlierDelivery`). Opcional: planta
   * anterior à 148 não traz, e a caixa sem ele segue desenhada.
   */
  coversStops?: readonly number[] | undefined
  depthM: number
  /**
   * Spec 119: a nota de origem e o número impresso dela. Opcionais: API anterior à 119 não os serve,
   * e aí toda caixa sai no tom da parada, sem a lista de notas.
   */
  documentId?: string | null | undefined
  documentNumber?: string | null | undefined
  heightM: number
  isFragile: boolean
  label: string
  layer: number
  /**
   * O porquê daquela posição, em vocabulário fechado — é o que permite discordar do algoritmo.
   *
   * Spec 120: `outOfReach` (funda demais para a mão de quem descarrega de pé no piso) e
   * `needsRehandling` (fura a ordem de descarga) marcam a caixa como "do complemento" — entrou fora
   * do mapa recomendado. `resolveCargoComplement` (`cargoComplement.service.ts`) é quem lê os dois.
   */
  reasons: readonly string[]
  source: 'estimated' | 'measured'
  stopSequence: number
  widthM: number
  xM: number
  yM: number
  /**
   * Altura do piso até a base da caixa, servida pela política.
   *
   * ⚠️ A tela reconstruía isto somando a altura das camadas, e a altura de uma camada é o máximo do
   * baú inteiro naquele índice: uma fatia de caixas baixas ao lado de outra de caixas altas desenhava
   * a segunda camada com meio metro de ar embaixo, num desenho que promete escala.
   */
  zM: number
}>

export type TripCargoPlacement = Readonly<{
  layers: readonly Readonly<{
    boxes: readonly TripPlacedBox[]
    heightM: number
    index: number
  }>[]
  /** A pior origem manda: uma caixa presumida torna presumido o arranjo inteiro. */
  source: 'estimated' | 'measured'
  /**
   * Spec 120: as notas que o desenho dividiu em mais de um pedaço — pedaço é componente conexo de
   * caixas da nota por contato de face. Nota inteira não aparece nesta lista.
   *
   * ⚠️ Opcional pela razão de sempre: a API sobe antes do frontend, e ausência é lista vazia, nunca
   * "ninguém dividiu nada" virando exceção. `resolveSplitPieces` (`noteTone.service.ts`) lê o campo
   * de forma tolerante — item malformado é ignorado, nunca derruba a planta inteira.
   */
  splitNotes?: readonly Readonly<{ documentId: string; pieces: number }>[]
  /** Spec 148 (T7): uma linha por nota, com `documentId`; ausente em planta antiga. */
  unplaced: readonly Readonly<{
    count: number
    documentId?: string | null | undefined
    label: string
    reason: string
  }>[]
}>

/**
 * Spec 144 (D4): uma linha da lista do que falta medir — um produto sem ficha, numa parada.
 * `label`/`productCode` vêm da caixa; `stopLabel`/`sequence` são da parada, para o conferente
 * saber **onde** procurar antes de abrir a fila da 085.
 *
 * Spec 168: `packageBoxId` diz qual caixa do catálogo medir direto na linha — `null` sem par único
 * (produto sem código, ou mais de uma caixa possível). `unitsPerBox`/`grossWeightGrams` vêm junto
 * porque a gravação reusa o corpo da fila de medição, que os exige.
 */
export type TripPendingMeasurement = Readonly<{
  boxCount: number
  documentNumber: null | string
  estimateSource: 'median' | 'none' | 'note'
  grossWeightGrams: null | number
  label: null | string
  packageBoxId: null | string
  productCode: null | string
  sequence: number
  stopLabel: string
  unitsPerBox: null | number
}>

export type TripCargoLayout = Readonly<{
  /**
   * As fileiras do baú, do fundo para a porta. A parada dona aparece em fileiras **seguidas**, e a
   * quebra da carga em blocos da mesma cor é consequência da quantização (spec 085 G001).
   */
  rows: readonly Readonly<{
    /**
     * Quem recebe e quais notas. **"Parada 3" não identifica nada**: o separador procura o número
     * que ele bipou e o nome do cliente na etiqueta, e a ordem é só a posição na fila.
     */
    clientName: string
    label: string
    loadOrder: number
    noteNumbers: readonly string[]
    sequence: number
    /** Se dá para chegar nesta carga sem descarregar o que está na frente (spec 085 G003). */
    sideReachable: boolean
  }>[]
  /** `true` quando a ordem é obrigação, não conveniência — veículo que abre só atrás. */
  orderIsBinding: boolean
  /**
   * Spec 100: em que eixo as paradas se dividem. `depth` é a fatia de sempre — uma parada atrás da
   * outra a partir da porta; `lanes` põe cada parada numa faixa ao longo da largura, e aí todas
   * encostam na porta.
   *
   * ⚠️ Opcional de propósito: a API sobe antes do frontend, e recusar o corpo por falta do campo
   * apagaria o painel de carga inteiro na janela entre os dois deploys. Ausente é `depth`, que é o
   * comportamento de sempre.
   */
  stopArrangement?: 'depth' | 'grid' | 'lanes'
  /**
   * Por que este arranjo, e não o outro. ⚠️ Ele vem da API porque a tela **não pode deduzi-lo**:
   * concluir "foi o peso" de `depth` mais carga pesada afirmava isso também na viagem de uma parada
   * só, na carroceria aberta e quando as faixas não caberiam de todo jeito — e nesses três o operador
   * conclui que aliviar a carga devolveria as faixas, e não devolve.
   */
  /**
   * Spec 100: por que o desenho ficou assim — as decisões que moldaram esta planta.
   *
   * ⚠️ Opcional pela razão de sempre: a API sobe antes do frontend, e recusar o corpo por falta do
   * campo apagaria o painel de carga inteiro na janela entre os dois deploys.
   */
  layoutNotes?: readonly string[]
  stopArrangementReason?:
    | 'fits'
    | 'noBed'
    | 'openBody'
    | 'singleStop'
    | 'tooWide'
    | 'volumeDoesNotFit'
    | 'weight'
  /** Fileiras vazias entre a carga e a porta. Zero quando a capacidade não é conhecida. */
  freeRows: number
  /**
   * ⚠️ `false` sem capacidade: o desenho divide a carga e **cala sobre o espaço livre**. A divisão
   * entre paradas não precisa de capacidade — ela é invariante ao fator de cubagem.
   */
  occupancyKnown: boolean
  overflowM3: string
  /**
   * Spec 144 (D4): produtos sem caixa cadastrada, ainda sem medida. Opcional pela razão de sempre —
   * API antiga não o serve, e recusar o corpo por falta do campo apagaria o painel de carga inteiro
   * na janela entre os dois deploys.
   */
  pendingMeasurements?: readonly TripPendingMeasurement[]
  /**
   * Spec 088: o comprimento e a largura internos do baú, da ficha do veículo. `null` sem as três
   * medidas — e aí a tela mantém as fileiras da 085 e não promete metro nenhum.
   */
  /** A altura interna do baú, da ficha — é ela que diz se cabe mais uma camada. */
  bedHeightM: null | string
  bedLengthM: null | string
  /**
   * De onde saiu a escala. ⚠️ `reference` é o catálogo do tipo, e a tela **diz isso**: o desenho
   * promete metro, e metro de catálogo não é metro de fita (a dispersão dentro de um tipo chega a
   * 2×). Sem a marca, o palpite se apresentaria como medida.
   */
  bedSource: 'measured' | 'reference' | null
  /** Por onde a carga entra — a planta marca a porta lateral na borda do lado direito. */
  loadingAccess: 'open' | 'rear' | 'rear_and_side'
  /**
   * Spec 094: o arranjo camada por camada. `null` sem baú medido — a mesma regra da 088, e pelo
   * mesmo motivo: sem escala o desenho não pode prometer metro.
   */
  placement: TripCargoPlacement | null
  bedWidthM: null | string
  /** Metros de baú vazios entre a carga e a porta. Espelha `freeRows`, agora em metro. */
  freeDepthM: null | string
  /** Metros de carga que atravessam a porta, desenhados **fora** dela. */
  overflowDepthM: null | string
  slices: readonly Readonly<{
    /** Quanto de baú esta faixa ocupa, em metros. `null` sem a medida do baú. */
    depthM: null | string
    /** ⚠️ Negativa é a carga que não coube e atravessou a porta — não é erro, é o excedente. */
    distanceFromDoorM: null | string
    /**
     * Spec 088 R4: caixas por camada e camadas. `null` com uma caixa por medir — e também quando a
     * caixa não cabe na faixa, e é por isso que `boxesToMeasure` existe ao lado.
     */
    layers: null | Readonly<{ boxCount: number; boxesPerLayer: number; layers: number }>
    boxesToMeasure: number
    label: string
    /** `1` é o fundo, e o fundo é da última entrega. */
    loadOrder: number
    sequence: number
    share: string
    volumeM3: string
  }>[]
  stopsWithoutVolume: readonly Readonly<{ documentCount: number; label: string }>[]
}>

/**
 * A carga desenhada **antes de a viagem existir** — os mesmos três blocos do detalhe, servidos por
 * `POST /trips/cargo-preview` a partir das notas e do veículo que o operador acabou de escolher.
 */
/** A parada que carrega mais que a própria fatia do peso (spec 085 G006). */
/**
 * ⚠️ `label` é o que a tela imprime; `stopId` é a chave que agrupa. O aviso saía com a chave crua
 * (`3534302|14620000|50` — IBGE, CEP e número), e quem lê não descobre de qual parada se trata
 * justamente no aviso que pede uma ação.
 */
export type TripWeightConcentration = Readonly<{ label: string; share: number; stopId: string }>

/** Spec 145 D10: o estado da planta que o worker calcula. `truncated` é derivado na leitura (D13). */
export const CARGO_LAYOUT_STATUSES = ['failed', 'pending', 'ready', 'unavailable'] as const

export type CargoLayoutStatus = (typeof CARGO_LAYOUT_STATUSES)[number]

export type TripCargoLayoutState = Readonly<{
  computedAt: null | string
  /** A coluna é `text not null default ''`: sem erro pode chegar `''`, não só `null`. */
  errorCode: null | string
  stale: boolean
  status: CargoLayoutStatus
  truncated: boolean
}>

/**
 * ⚠️ Spec 145 D17: `layoutId` e `state` são opcionais porque o bundle vai ao ar antes da API que os
 * serve (T11). Ausente é API anterior; ainda não há tela que os leia (T12/T13).
 */
export type TripCargoPreview = Readonly<{
  cargoLayout: TripCargoLayout | null
  /** Spec 147 D2/RF4: por que `occupancy` está nulo — o painel nomeia o que falta. */
  capacityUnknownReason: CapacityUnknownReason | null
  /**
   * T18 (revisão, item 10): o veículo cuja ficha resolve `capacityUnknownReason` — a carreta em
   * `bodyTypeMissing`, o veículo da viagem nos demais motivos. Opcional porque a API pode subir
   * antes do frontend; ausente, o link cai de volta no `vehicleId` da viagem/prévia.
   */
  capacityUnknownVehicleId?: string | null
  cargoWeight: TripCargoWeight | null
  layoutId?: string
  occupancy: TripOccupancy | null
  state?: TripCargoLayoutState
  weightConcentration: TripWeightConcentration | null
}>

/** Spec 145 T11: a resposta do polling da planta pelo `layoutId`. */
export type TripCargoLayoutPoll = Readonly<{
  cargoLayout: TripCargoLayout | null
  layoutId: string
  state: TripCargoLayoutState
}>

/** Spec 147 D3/RF5: o mínimo para identificar a carreta atrelada — não é a ficha do veículo. */
export type TripTrailer = Readonly<{
  bodyType: string
  id: string
  plate: string
}>

export type TripDetail = Trip &
  Readonly<{
    /**
     * Spec 156 T8d: os três nascem juntos e só do encerramento manual pelo botão — viagem
     * concluída pela derivação automática traz os três `null`. Opcionais como todo campo novo
     * (spec 078 D2), até o deploy que os serve estar garantido.
     */
    closeReason?: string | null
    closedAt?: null | string
    closedByName?: null | string
    documents: readonly TripDocumentDetail[]
    drivers: readonly TripDriverLine[]
    cargoLayout: TripCargoLayout | null
    /** Spec 145 D17: opcional até a T10 servir a chave; ainda sem leitor na tela. */
    cargoLayoutState?: TripCargoLayoutState
    /** Spec 148 T7: a planta pronta do hash atual; `null` enquanto ela não está pronta. */
    cargoLayoutId?: null | string
    /** Spec 147 D2/RF4: por que `occupancy` está nulo — o painel nomeia o que falta. */
    capacityUnknownReason: CapacityUnknownReason | null
    /** T18 (revisão, item 10): o veículo cuja ficha resolve `capacityUnknownReason`. Opcional. */
    capacityUnknownVehicleId?: string | null
    cargoWeight: TripCargoWeight | null
    occupancy: TripOccupancy | null
    /** Spec 147 D3/RF5: `null` quando o cavalo não tem carreta atrelada. */
    trailer: TripTrailer | null
    /** Spec 323 D4: por que o ordenador não ordenou. Opcional como todo campo novo (spec 078 D2). */
    stopOrderErrorCode?: null | StopOrderErrorCode
    /** Spec 323 D4: quem decidiu a ordem das paradas. Ausente é tratado como `unordered`. */
    stopOrderSource?: StopOrderSource
    stops: readonly TripStopDetail[]
  }>

/**
 * ⚠️ Cópia por valor de `read-trip-fiscal-readiness.use-case.ts` — o bundle não carrega código da
 * API. Spec 059 D1: a prontidão responde **por nota**, com o motivo, porque "não está pronta" é a
 * resposta que manda o operador abrir outra tela.
 */
export const TRIP_DOCUMENT_READINESS_REASONS = [
  'ok',
  'no_cte',
  'cte_in_progress',
  'cte_rejected',
  'cte_cancelled',
  /** Entrega no município da transportadora: vira NFS-e, e **não** bloqueia o manifesto (065 D4). */
  'nfse_expected',
  /** Sem município de destino não se decide o documento — pendência explícita, nunca um chute. */
  'city_unknown',
  /** O perfil que rege a nota manda emitir, mas alguma condição da nota impede — informa, não age. */
  'blocked',
  /** Nenhum perfil de emissão rege a nota: escolher o documento por omissão seria inventar regra. */
  'no_profile',
] as const
export type TripDocumentReadinessReason = (typeof TRIP_DOCUMENT_READINESS_REASONS)[number]

export const TRIP_FISCAL_READINESS_STATES = [
  'incomplete',
  'ready',
  'manifested',
  'divergent',
  /** Viagem só de entrega urbana: não tem manifesto a emitir, e isso não é "incompleta". */
  'not_applicable',
] as const
export type TripFiscalReadinessState = (typeof TRIP_FISCAL_READINESS_STATES)[number]

export type TripDocumentReadiness = Readonly<{
  cteAccessKey: null | string
  cteFiscalDocumentId: null | string
  expectedDocument: 'blocked' | 'cte' | 'nfse' | 'no_profile' | null
  nfeDocumentId: null | string
  /** O perfil que a emissão de NFS-e vai usar; `null` fora do caminho da NFS-e. */
  nfseProfileId: null | string
  reason: TripDocumentReadinessReason
  rejectionCode: null | string
  rejectionMessage: null | string
  tripDocumentId: string
}>

export type TripFiscalReadiness = Readonly<{
  documents: readonly TripDocumentReadiness[]
  manifestableCount: number
  nfseCount: number
  readyCount: number
  state: TripFiscalReadinessState
  totalCount: number
}>

/** Spec 065 D4c: o que a viagem passou a exigir, já com a derivação aplicada pelo servidor. */
export type TripMdfeRequirement = Readonly<{
  effectiveRequiresMdfe: boolean
  manifestableCount: number
  reason: null | string
  requiresMdfe: boolean | null
}>

export type SetTripMdfeRequirementInput = Readonly<{
  reason: null | string
  requiresMdfe: boolean | null
  tripId: string
}>

/** Spec 065 D4bis: o lote urgente da viagem — quantas notas foram, e qual lote nasceu. */
export type TripCteBatchResult = Readonly<{
  batchId: string
  documentCount: number
}>

export type StopAddressComponents = Readonly<{
  cityCode: null | string
  number: null | string
  postalCode: null | string
}>

/** ADR-0043 §3 (D9): `requestedBy` (quem pediu) e `actorUserId` (quem executou) são identidades
 * distintas de propósito — a primeira quase nunca é usuária do sistema. */
export type DeliveryAddressOverride = Readonly<{
  actorUserId: string
  createdAt: string
  id: string
  newAddress: StopAddressComponents
  newLabel: string
  previousAddress: StopAddressComponents
  previousLabel: string
  reason: string
  requestedBy: string
  tripDocumentId: string
}>

export type OverrideDeliveryAddressInput = Readonly<{
  documentId: string
  newAddress: StopAddressComponents
  newLabel: string
  reason: string
  requestedBy: string
  tripId: string
}>

export type DeliveryAddressHistoryInput = Readonly<{ documentId: string; tripId: string }>

/** Sem `sortBy`/`sortDirection`: nenhuma rota real do backend implementa ordenação por servidor
 * (ver comentário de `TripFilters` em `trip.port.ts`) — ADR-0024 documenta a consequência no
 * frontend. */
export type TripFilters = Readonly<{
  createdFrom?: string
  createdUntil?: string
  driverIdIn?: readonly string[]
  /** Spec 223 RF9: `true` lista só viagens com ao menos uma nota com canhoto pendente. */
  proofPendingEq?: boolean
  statusIn?: readonly TripStatus[]
  vehicleIdIn?: readonly string[]
}>

export type TripPage = Readonly<{
  items: readonly Trip[]
  nextCursor: null | string
  /** Cursor para voltar uma página; `null` na primeira (ou quando a API ainda não o manda). */
  previousCursor: null | string
  /** Quantas viagens vêm antes desta página (para numerá-la); `null` com API antiga. */
  offset: null | number
  /** Quantas viagens o filtro alcança; `null` com API antiga — aí não há contagem de páginas. */
  total: null | number
}>

export type TripListInput = Readonly<{
  cursor: null | string
  /** `backward` sem cursor é a última página; com cursor, a página anterior a ele. */
  direction?: 'backward' | 'forward'
  filters?: TripFilters
  limit: number
  /** Salto para a página N: pula tantas viagens. Não anda junto com `cursor`. */
  offset?: number
}>

export type CreateTripBody = Readonly<{
  /** Spec 143 D4: ausente é "sugere pela duração estimada" — nunca `0`, nunca `null`. */
  dailyAllowanceDays?: number
  driverIds: readonly string[]
  /** Spec 149: ajudantes, depois dos motoristas — ausente ou vazio é viagem sem ajudante. */
  helperIds?: readonly string[]
  /** Spec 327: valor combinado por pessoa (`driverId` → decimal). Ausente é "não informado". */
  paidAmounts?: Readonly<Record<string, string>>
  /** Spec 217 (RF1/RF2): ausente é o rascunho sem veículo — a viagem nasce `awaiting_crew`. */
  vehicleId?: string
}>

/**
 * Spec 217 (RF4/RF6, D2/D3): `PATCH /trips/:id/crew`. Os dois campos são opcionais e cada um
 * substitui a tripulação/veículo inteiros — nunca soma. Ausente é "não mexe nisto".
 */
export type ChangeTripCrewInput = Readonly<{
  driverIds?: readonly string[]
  /** Spec 149: a lista inteira de ajudantes; ausente é "não mexe nisto" no cliente, mas a API apaga. */
  helperIds?: readonly string[]
  tripId: string
  vehicleId?: string
}>

/** Spec 147 D3/RF5: `null` desatrela — o portão de estado é o mesmo de vincular/desvincular nota. */
export type SetTripTrailerInput = Readonly<{ trailerVehicleId: null | string; tripId: string }>

export type LinkTripDocumentBody = Readonly<{
  freightCalculationId: null | string
  nfeDocumentId: null | string
}>

export type LinkTripDocumentInput = LinkTripDocumentBody & Readonly<{ tripId: string }>

export type TripDocumentActionInput = Readonly<{ documentId: string; tripId: string }>

/**
 * Spec 156 T5/T8: as rotas do escritório espelham as do motorista, com o `tripId` no caminho. O
 * `driverId` é o motorista escolhido entre os da tripulação — ausente cai no de `position = 1`
 * (`resolveDefaultOnBehalfDriverId`).
 */
export type TripFieldActionTarget = Readonly<{ driverId?: string; tripId: string }>

export type StartFieldTripInput = TripFieldActionTarget

/** O que `POST .../confirm-load` e `POST .../start-route` devolvem — nenhum recurso nasce ali. */
export type FieldTripStepResult = Readonly<{ changed: boolean; status: TripStatus }>

export type ReportStopArrivalInput = TripFieldActionTarget &
  Readonly<{
    /** Spec 156 T15 A1: opcional, mesma janela de "Entregue em" (não futuro, não antes do despacho). */
    arrivedAt?: string
    idempotencyKey: string
    stopId: string
  }>

/** ⚠️ Cópia por valor de `TRIP_STOP_OCCURRENCE_KINDS` da API — o bundle não carrega código de lá. */
export const STOP_OCCURRENCE_KINDS = [
  'unexpected_charge',
  'long_wait',
  'dock_closed',
  'appointment_required',
  'other',
] as const
export type StopOccurrenceKind = (typeof STOP_OCCURRENCE_KINDS)[number]

export type ReportStopOccurrenceInput = TripFieldActionTarget &
  Readonly<{
    description: string
    distanceMeters: number | null
    documentId: string | null
    idempotencyKey: string
    kind: StopOccurrenceKind
    stopId: string
  }>

/**
 * Spec 156 T7.3/T7b/T9: `POST /trips/:id/documents/field-occurrences` — uma nota (linha) ou várias
 * (lote da seleção, até 50). A foto é única para o lote inteiro, não por nota (D7 §3.5).
 */
export type RegisterFieldOccurrencesInput = TripFieldActionTarget &
  Readonly<{
    documentIds: readonly string[]
    file?: File
    idempotencyKey: string
    note: string
    occurrenceTypeId: string
  }>

/** O que `POST .../arrive` e `POST .../occurrences` devolvem — o id do recurso criado. */
export type FieldReportIdResult = Readonly<{ id: string }>

/**
 * Spec 156 T12: `POST /trips/:id/documents/:documentId/field-delivery` — uma chamada por nota, com
 * a própria `Idempotency-Key` (T6/T11 evidence: multipart, mesmo `delivery-proof.schema.ts`).
 */
export type ReportFieldDeliveryInput = TripFieldActionTarget &
  Readonly<{
    deliveredAt: string
    documentId: string
    idempotencyKey: string
    imageBlob: Blob
    receiverDocument?: string
    receiverName?: string
    /** A4a (spec 156 T15): fechar o assistente durante o envio cancela o lote em andamento. */
    signal?: AbortSignal
    /** Spec 220 RF17: miniatura do canhoto; ausente é o caso normal (RF19). */
    thumbnailBlob?: Blob
  }>

/** O envelope de `field-delivery`: `alreadySettled` é 409 tratado como sucesso informativo (D3). */
export type ReportFieldDeliveryResult = Readonly<{
  alreadySettled: boolean
  id: string
  proofId: string
  stopCompleted: boolean
  tripCompleted: boolean
}>

/** Spec 184 RF3: `field-proof` aceita `photo` (canhoto avulso) ou `cargo` (foto da mercadoria). */
export const FIELD_PROOF_KINDS = ['photo', 'cargo'] as const
export type FieldProofKind = (typeof FIELD_PROOF_KINDS)[number]

/**
 * Spec 184 D5: `POST /trips/:id/documents/:documentId/field-proof` — anexa a uma entrega **já
 * feita**, fora do `field-delivery`. É por aqui que a foto da carga do assistente (RF7) sobe,
 * depois que a baixa da nota já foi confirmada — nunca antes, e nunca no mesmo corpo.
 */
/** Motivos da troca do comprovante do motorista — espelho da lista fechada da API (`OFFICE_PROOF_REPLACE_REASONS`). */
export const PROOF_REPLACE_REASONS = [
  'wrong_note',
  'wrong_document',
  'unreadable',
  'other',
] as const
export type ProofReplaceReason = (typeof PROOF_REPLACE_REASONS)[number]

export type AttachFieldProofInput = TripDocumentActionInput &
  Readonly<{
    driverId?: string
    idempotencyKey: string
    imageBlob: Blob
    kind: FieldProofKind
    /** Nome de quem recebeu; a troca grava de novo a linha, então o nome do comprovante anterior vai junto. */
    receiverName?: string
    /** Quem recebeu (família/portaria…) do comprovante atual: a troca regrava a linha e não pode apagá-lo. */
    receivedBy?: string
    receivedByDetail?: string
    /** Só no canhoto (`photo`): passa por cima da foto que o motorista enviou, com motivo. */
    replaceDriverProof?: Readonly<{ reason: ProofReplaceReason }>
    signal?: AbortSignal
    thumbnailBlob?: Blob
  }>

export type ReadTripAllowedActionsInput = Readonly<{
  documentIds: readonly string[]
  stopIds: readonly string[]
  tripId: string
}>

export type ReorderTripStopsResult = Readonly<{ tripStatus: TripStatus }>

/** Spec 323 D4: de onde veio a ordem das paradas. */
export type StopOrderSource = (typeof STOP_ORDER_SOURCE)[keyof typeof STOP_ORDER_SOURCE]
/** Spec 323: códigos estáveis da falha do ordenador; a tela os traduz. */
export type StopOrderErrorCode = (typeof STOP_ORDER_ERROR_CODE)[keyof typeof STOP_ORDER_ERROR_CODE]

export type AutoOrderTripStopsInput = Readonly<{ tripId: string }>
/** Spec 323 RF4: o resultado do botão "Ordenar paradas". */
export type AutoOrderTripStopsResult = Readonly<{
  errorCode: null | StopOrderErrorCode
  excludedStopCount: number
  status: 'ordered' | 'skipped' | 'unchanged' | 'unordered'
}>

export type ReorderTripStopsInput = Readonly<{ stopIds: readonly string[]; tripId: string }>

/**
 * Spec 156 T8b: só as duas transições de galpão — `separate`/`load`. `deliver`/`return` saíram
 * (ADR-0067): elas não gravavam autoria e o `separator` (`trip.manage`) as alcançava sem nunca
 * dever reportar entrega. O caminho com autoria é `fieldDeliverDocument`/`fieldReturnDocument`,
 * atrás de `trip.report-on-behalf`.
 */
export const TRIP_DOCUMENT_TRANSITION_ACTIONS = ['load', 'separate'] as const
export type TripDocumentTransitionAction = (typeof TRIP_DOCUMENT_TRANSITION_ACTIONS)[number]

export const TRIP_BATCH_ACTIONS = ['load', 'separate'] as const
export type TripBatchAction = (typeof TRIP_BATCH_ACTIONS)[number]

export type TransitionTripDocumentInput = Readonly<{
  action: TripDocumentTransitionAction
  documentId: string
  note?: null | string
  tripId: string
}>

export type TransitionTripDocumentResult = Readonly<{
  /** Spec 185 T6.1 (RF2/RF3): presente só quando a escrita fechou a carga (carregar a última nota). */
  autoDispatch?: AutoDispatchOutcome
  document: TripDocument
  tripStatus: TripStatus
}>

export const TRIP_BATCH_ITEM_OUTCOME = [
  'applied',
  'blocked',
  'not_found',
  'raced',
  'unchanged',
] as const
export type TripBatchItemOutcome = (typeof TRIP_BATCH_ITEM_OUTCOME)[number]

export type TripDocumentBatchItemResult = Readonly<{
  documentId: string
  outcome: TripBatchItemOutcome
  reason?: string
}>

export type BatchStatusInput = Readonly<{
  action: TripBatchAction
  documentIds: readonly string[]
  note?: null | string
  tripId: string
}>

export type BatchStatusResult = Readonly<{
  /** Spec 185 T6.1 (RF2/RF3): presente só quando o lote fechou a carga (carregar em lote). */
  autoDispatch?: AutoDispatchOutcome
  items: readonly TripDocumentBatchItemResult[]
  tripStatus: TripStatus
}>

/** Spec 156 T8b: `POST .../field-delivery`, multipart — a foto entra na T11 (`FieldDeliveryWizard`). */
export type FieldDeliverDocumentInput = Readonly<{
  deliveredAt: string
  documentId: string
  driverId?: string
  idempotencyKey: string
  tripId: string
}>

/** Spec 156 T8b: `POST .../field-return`, JSON. `returnedAt` ausente é "agora" no servidor. */
export type FieldReturnDocumentInput = Readonly<{
  documentId: string
  driverId?: string
  idempotencyKey: string
  reason: DriverReturnReason
  returnedAt?: string
  tripId: string
}>

export type FieldSettlementResult = Readonly<{
  alreadySettled: boolean
  id: string
  stopCompleted: boolean
  tripCompleted: boolean
}>

export type DispatchTripInput = Readonly<{
  force?: boolean
  forceReason?: null | string
  /** Spec 185 RF4/RF9: separa e carrega o que falta (exceto o deixado para trás) e despacha numa
   * transação — mutuamente exclusivo com `force` (400 do servidor com os dois). */
  loadRemaining?: boolean
  tripId: string
}>

export type DispatchTripResult = Readonly<{ tripStatus: TripStatus }>

export type CancelTripResult = Readonly<{ tripStatus: TripStatus }>

export type PlanTripRouteResult = Readonly<{ tripStatus: TripStatus }>

export const SCANNED_NFE_STATUS = ['authorized', 'cancelled', 'denied', 'unsigned'] as const
export type ScannedNfeStatus = (typeof SCANNED_NFE_STATUS)[number]

/**
 * O recorte que o separador lê da nota bipada. A linha servida por `/nfe-documents` pertence a
 * outro módulo e tem vinte e dois campos — guardar só estes é o que impede a tela da viagem de
 * quebrar quando a listagem de notas ganhar coluna.
 */
export type ScannedNfeDocument = Readonly<{
  accessKey: string
  emitterName: string
  id: string
  issuedAt: string
  number: string
  recipientName: string
  /**
   * Onde a carga vai parar. A rota sempre mandou os dois; o recorte passou a guardá-los porque a
   * fila da viagem lista destinatário sem dizer **onde** ele está — e dois supermercados da mesma
   * rede, com o mesmo nome, só se distinguem pela cidade.
   */
  /**
   * A rua com número e bairro, já composta pela API, e o CEP cru. Quem monta a viagem confere a
   * parada pelo endereço — duas ruas de mesmo nome em bairros diferentes são a mesma linha sem ele.
   */
  recipientAddress: null | string
  recipientPostalCode: null | string
  /**
   * O telefone do destinatário, **cru**, como o emitente escreveu o `<fone>` da nota. A máscara é
   * de quem imprime: metade dos emitentes manda sem DDD, e inventar um a partir dos dois primeiros
   * dígitos daria um número que disca errado.
   */
  recipientPhone: null | string
  /**
   * O peso da carga e a origem dele. Os dois andam juntos: `estimated` é palpite por quantidade de
   * volumes, e a tela é obrigada a marcá-lo ao lado do número.
   */
  cargoGrossWeight: null | string
  cargoWeightSource: 'estimated' | 'xml' | null
  /**
   * O frete previsto pela parametrização e a regra que o produziu — a listagem os calcula sem
   * veículo. Spec 153 D10: sem `trip.financials` a chave some do corpo — `null` continua sendo
   * "sem regra casada", ausente é "sem permissão para ver".
   */
  freightAmount?: null | string
  freightRuleName: null | string
  /** O número **do endereço**, não o da nota: é ele que entra na chave da parada. */
  recipientAddressNumber: null | string
  /**
   * Onde a nota para, resolvido pela cascata de geocodificação (ADR-0044 §3).
   *
   * ⚠️ `recipientLocationPrecision` **não é opcional na leitura**: `city` é centroide de município,
   * palpite de quilômetros, e a ADR-0044 §5 exige que ele apareça marcado. Desenhar a coordenada
   * sem a marca é o modo de falha da §1 — número plausível, sem aviso.
   */
  recipientLatitude: null | string
  recipientLongitude: null | string
  recipientLocationPrecision: null | string
  recipientCity: null | string
  /**
   * O código do IBGE, que é por onde o mapa da montagem casa a cidade com o polígono da malha.
   * A grafia não serve para isso: a listagem devolve `BARRINHA` e o IBGE devolve `Barrinha`.
   */
  recipientCityCode: null | string
  recipientState: null | string
  series: string
  status: ScannedNfeStatus
  /** Spec 321 (emenda): canhoto retido aberto — a nota pode sair da viagem de origem e entrar noutra. */
  canhotoRetained?: boolean
  /** Spec 153 D10: sem `trip.financials` a API não manda a chave — a tela some a linha, nunca zero. */
  totalAmount?: null | string
  /**
   * A viagem em que a nota já saiu. A rota sempre mandou este campo; era o adaptador que o
   * descartava — e sem ele a criação rápida não teria como recusar uma nota que já está em outra
   * viagem antes de tentar vincular.
   */
  tripId: null | string
}>

export type FindNfeDocumentByAccessKeyInput = Readonly<{
  accessKey: string
  signal?: AbortSignal
}>

/**
 * A recomendação de roteiro para vários veículos. O corpo servido pela API tem quinze campos; o que
 * a tela lê é o suficiente para esperar o solver e imprimir o resultado — o mesmo recorte que
 * `ScannedNfeDocument` faz com a linha da listagem de notas.
 */
/**
 * ⚠️ Cópia por valor de `ROUTE_SUGGESTION_STATUSES` (ADR-0044 §5): a sugestão nasce `queued`, o
 * worker a resolve, e o humano decide. Faltar um valor aqui não degrada — o validador **lança**, e
 * a criação morria no `202` sem nunca chegar a esperar o solver.
 */
export type MultiVehicleSuggestionStatus =
  | 'accepted'
  | 'failed'
  | 'queued'
  | 'ready'
  | 'rejected'
  | 'running'
  | 'stale'

export type MultiVehicleSuggestion = Readonly<{
  /**
   * Spec 110 D4a: a política de fim da rota, que decide se o caminhão volta e para onde.
   *
   * ⚠️ Ela sempre veio em `assumptions` e o adaptador a descartava — o mesmo defeito da parada: a
   * API manda, o cliente joga fora uma linha antes de virar tela.
   */
  endPolicy: RouteEndPolicy
  errorCode: null | string
  estimatedDistanceMeters: null | number
  estimatedDurationSeconds: null | number
  id: string
  status: MultiVehicleSuggestionStatus
  truncated: boolean
}>

export type AcceptedMultiVehicleTrip = Readonly<{
  documentCount: number
  /** Spec 107 D3: o ETA mais tardio das paradas desta viagem — quando o caminhão fica livre. */
  estimatedFinishAt: null | string
  stopCount: number
  tripId: string
  vehicleId: string
}>

/** Spec 107 D1: a nota que o aceite pulou por já estar viva em outra viagem. */
export type SkippedMultiVehicleDocument = Readonly<{
  nfeDocumentId: string
  reason: string
}>

/**
 * Spec 107: a parada que não entrou em viagem nenhuma. ⚠️ Sugestão que devolve quarenta paradas e
 * cala sobre doze **parece completa** — o operador aceita e descobre a carga esquecida depois.
 */
/**
 * ⚠️ A causa (`reason`) vem junto: a regra que a decide mora em
 * `routing/shared/suggestionLeftover.service.ts`, e reimplementá-la aqui produziria duas definições
 * de "sobra" que divergiriam na primeira causa nova.
 */
export type MultiVehicleLeftoverStop = LeftoverStop

/**
 * Spec 108: **a proposta que o operador revê antes de qualquer viagem existir.** É a sugestão com as
 * paradas dela — o que o solver distribuiu, o que sobrou e para qual caminhão cada parada foi.
 *
 * ⚠️ Neste ponto o banco tem a **sugestão**, nunca viagem: nem rascunho, nem vínculo de nota. Quem
 * cria é o aceite.
 */
/**
 * Spec 110: a parada proposta **como a API a manda** — `CoverableSuggestionStop` mais o que a linha
 * do tempo precisa para desenhar o dia.
 *
 * ⚠️ Ela **estende** a forma mínima em vez de substituí-la: `resolveLeftoverStops` pede só quatro
 * campos de propósito, e alargar a assinatura dele o obrigaria a construir campos que não usa.
 */
export type ProposalStop = CoverableSuggestionStop &
  Readonly<{
    distanceFromPreviousMeters: null | number
    durationFromPreviousSeconds: null | number
    estimatedArrivalAt: null | string
    /** ADR-0044 §5: `city` é centroide de município, e a marca acompanha a parada até a tela. */
    geocodingPrecision: null | string
    sequence: number
  }>

export type MultiVehicleProposal = Readonly<{
  stops: readonly ProposalStop[]
  suggestion: MultiVehicleSuggestion
}>

export type AcceptedMultiVehicleSuggestion = Readonly<{
  leftoverStops: readonly MultiVehicleLeftoverStop[]
  skippedDocuments: readonly SkippedMultiVehicleDocument[]
  suggestion: MultiVehicleSuggestion
  trips: readonly AcceptedMultiVehicleTrip[]
}>

/**
 * ⚠️ Spec 081 / ADR-0055: a distribuição é uma lista de **pares**, não de veículos. O motorista do
 * par é o que a viagem criada pelo aceite recebe — sem ele a viagem nasce sem ninguém, e não
 * aparece no aplicativo de quem dirige.
 */
export type CreateMultiVehicleSuggestionInput = Readonly<{
  nfeDocumentIds: readonly string[]
  vehicles: readonly Readonly<{ driverId?: string; vehicleId: string }>[]
}>

/**
 * A nota candidata a entrar num roteiro montado por faixa de numeração. É `ScannedNfeDocument` mais
 * `tripId`: sem ele a tela ofereceria de novo a nota que já saiu em outra viagem, e o vínculo
 * falharia só no clique.
 */
export type TripCandidateDocument = ScannedNfeDocument & Readonly<{ tripId: null | string }>

export type TripCandidateDocumentPage = Readonly<{
  items: readonly TripCandidateDocument[]
  nextCursor: null | string
}>

/**
 * O vínculo em lote: uma requisição para o maço inteiro. `skipped` traz a nota que já estava em
 * outra viagem — ela não derruba as demais, e o operador precisa saber quais ficaram de fora.
 */
export type LinkTripDocumentsBatchSkip = Readonly<{
  nfeDocumentId: string
  reason: 'already_linked' | 'not_found'
}>

export type LinkTripDocumentsBatchResult = Readonly<{
  linked: readonly TripDocument[]
  skipped: readonly LinkTripDocumentsBatchSkip[]
  tripStatus: TripStatus
}>

export type LinkTripDocumentsBatchInput = Readonly<{
  nfeDocumentIds: readonly string[]
  tripId: string
}>
