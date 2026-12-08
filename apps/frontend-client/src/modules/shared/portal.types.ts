/* Copyright (c) 2026 Ada Technology. MIT License. */
import type { AdvancedFilterRequest } from '@/modules/deliveries/shared/proofExportAdvancedFilter.service'

/** O payload mínimo da API (ADR-0050 §4). O portal não conhece id de nota, de viagem nem de parada. */
export type GeoPoint = Readonly<{ latitude: string; longitude: string }>

/** Último evento da viagem com coordenada: onde a carga foi vista pela última vez. */
export type DeliveryLastEvent = GeoPoint &
  Readonly<{
    kind: string
    occurredAt: string | null
  }>

/** Só a categoria do veículo da viagem (ícone do mapa); nunca placa. Servidor antigo não manda. */
export type DeliveryVehicleCategory =
  | 'motorcycle'
  | 'semitrailer'
  | 'truck'
  | 'unknown'
  | 'utility'
  | 'van'

/**
 * Spec 354 RF-B4: parada do próprio contratante numa viagem em rota. `order` é a ordem RELATIVA entre as paradas
 * dele (1..n); a API nunca manda a posição real, id de parada nem a geometria da rota.
 */
export type DeliveryRouteStop = Readonly<{
  accessKeys: readonly string[]
  isNext: boolean
  latitude: string
  longitude: string
  order: number
  state: 'delivered' | 'open' | 'returned'
}>

export type DeliveryRoute = Readonly<{
  stops: readonly DeliveryRouteStop[]
  vehicleCategory: DeliveryVehicleCategory
}>

export type Delivery = Readonly<{
  accessKey: string
  /** Minutos de cheguei → entreguei pelos eventos do motorista (a base do Resumo); ausente com servidor antigo. */
  arrivalToDeliveryMinutes?: number | null
  /** Chegada do motorista à parada; ausente com servidor antigo. */
  arrivedAt?: string | null
  deliveredAt: string | null
  /** Spec 348 D17: cidade/UF do destino e nome do destinatário — sem endereço completo. */
  destinationCity: string | null
  destinationPoint: GeoPoint | null
  destinationState: string | null
  estimatedArrivalAt: string | null
  issuedAt: string
  lastEvent: DeliveryLastEvent | null
  loadedAt: string | null
  /** Valor total da NF-e, decimal em texto (`"1530.40"`); vazio quando o servidor não mandou. */
  totalValue: string
  number: string
  recipientName: string | null
  returnReason: string | null
  /** Quando a nota foi separada; ausente com servidor antigo. */
  separatedAt?: string | null
  separationStatus: string | null
  series: string
  tripStatus: string | null
  vehicleCategory?: DeliveryVehicleCategory | undefined
}>

/** Spec 353: página da lista; `nextCursor` nulo é a última. */
export type DeliveryPage = Readonly<{
  deliveries: readonly Delivery[]
  nextCursor: string | null
}>

/** Spec 353: contagens do período, feitas no servidor sobre todas as notas dele. */
export type DeliverySummaryCounts = Readonly<{
  delivered: number
  inTransit: number
  late: number
  openOccurrences: number
  returned: number
  /** Ocorrências do período por tipo; vazio com servidor antigo. */
  occurrencesByType: readonly Readonly<{
    averageResolutionHours: number | null
    resolved: number
    total: number
    /** Valor das notas das ocorrências do tipo (decimal em texto); `null` com servidor antigo. */
    totalValue: string | null
    typeName: string
  }>[]
  /** `null` com servidor antigo, que ainda não manda os tempos. */
  times: DeliveryTimes | null
  total: number
  waiting: number
}>

/** Média de uma etapa em horas; `null` quando nenhuma nota do período tem os dois carimbos. */
export type StageDuration = Readonly<{ hours: number | null; samples: number }>

export type DeliveryTimes = Readonly<{
  daily: readonly Readonly<{ day: string; delivered: number }>[]
  forecast: Readonly<{
    completesBy: string | null
    open: number
    overdue: number
    remainingHours: number | null
    withForecast: number
  }>
  onTime: number
  stages: Readonly<{
    arrivedToDelivered: StageDuration
    issuedToDelivered: StageDuration
    issuedToSeparated: StageDuration
    loadedToArrived: StageDuration
    loadedToDelivered: StageDuration
    separatedToLoaded: StageDuration
  }>
  value: Readonly<{ delivered: string; inTransit: string; total: string }>
  withEstimate: number
}>

/** `from`/`to` no formato `AAAA-MM-DD`; ausentes valem o período padrão do servidor (30 dias). */
export type DeliveryPeriodQuery = Readonly<{ from?: string; to?: string }>

/** O tipo e o período escolhidos no resumo: a lista mostra as ocorrências que o bloco por tipo contou. */
export type OccurrenceListFilter = Readonly<{ period: DeliveryPeriodQuery; typeName: string }>

export type DeliveryLocation = Readonly<{
  latitude: string
  longitude: string
  recordedAt: string
}>

/** Spec 348 T5: o que o portal sabe da transportadora para o botão de WhatsApp. */
export type PortalSupport = Readonly<{
  /** Só dígitos, com DDI; `null` quando a empresa não configurou (o botão fica oculto). */
  whatsapp: string | null
}>

export type DeliveryEventKind =
  | 'arrived'
  | 'delivered'
  | 'en_route'
  | 'loaded'
  | 'received'
  | 'returned'
  | 'separated'

/** Comprovante de entrega da nota: tipo, hora e a posição na lista — nunca id interno nem quem recebeu. */
export type DeliveryProofKind = 'cargo' | 'photo' | 'signature'

export type DeliveryProof = Readonly<{
  createdAt: string
  hasThumbnail: boolean
  kind: DeliveryProofKind
  position: number
}>

export type DeliveryProofImageSize = 'full' | 'thumbnail'

export type ProofExportStatus = 'pending' | 'generating' | 'ready' | 'failed' | 'expired'

/** Spec 354: o PDF de comprovantes é um pedido que o servidor gera em segundo plano. */
export type ProofExport = Readonly<{
  createdAt: string
  expiresAt: string | null
  failureCode: string | null
  filter: Readonly<{
    /** Lote (1, 2, …) quando o pedido é uma fatia do filtro; `null` = o filtro inteiro. */
    batch: number | null
    batchSize: number | null
    from: string | null
    until: string | null
  }>
  id: string
  proofCount: number | null
  readyAt: string | null
  status: ProofExportStatus
}>

/** O que o cliente filtra no PDF de comprovantes; a faixa é do número da nota, inclusive nos dois lados. */
export type ProofExportFilter = Readonly<{
  /** Grupos de condições E/OU já normalizados (formato do servidor). */
  advanced?: AdvancedFilterRequest | undefined
  numberFrom?: number | undefined
  numberTo?: number | undefined
  search?: string | undefined
  status?: string | undefined
}>

/** Uma nota da amostra da prévia: o que o contratante reconhece, nunca id interno. */
export type ProofExportPreviewNote = Readonly<{
  number: string
  proofCount: number
  recipientName: string | null
  series: string
}>

/** A conta que o portal mostra antes de pedir qualquer PDF: o filtro atual, quantos comprovantes e em quantos lotes. */
export type ProofExportPreview = Readonly<{
  batchCount: number
  batchSize: number
  maxBatchSize: number
  noteCount: number
  proofCount: number
  sample: readonly ProofExportPreviewNote[]
  /** O filtro passou do que o servidor conta de uma vez: os totais são "pelo menos". */
  truncated: boolean
}>

export type ProofExportBatch = Readonly<{ index: number; size: number }>

export type ProofExportLink = Readonly<{ expiresAt: string; url: string }>

/** Spec 340 D4: marco da entrega (tipo e hora) e a coordenada da parada de destino — nunca de quem dirige. */
export type DeliveryCrew = Readonly<{ driverName: string | null; vehiclePlate: string | null }>

export type DeliveryEvents = Readonly<{
  /** Quem entregou (ou está em rota); `null` quando a viagem ainda não tem motorista ou o servidor é antigo. */
  crew: DeliveryCrew | null
  destination: Readonly<{ latitude: string; longitude: string }> | null
  events: readonly Readonly<{ kind: DeliveryEventKind; occurredAt: string }>[]
}>

export type DeliverySchedule = Readonly<{
  divergedAt: string | null
  notes: string
  protocol: string
  scheduledAt: string | null
  status: string
}>

/** Spec 348 D23: por que a alteração de endereço não vale mais (lista fechada da API). */
export type AddressChangeBlockReason =
  | 'delivered'
  | 'in_transit'
  | 'loaded'
  | 'returned'
  | 'trip_closed'

export type AddressChangeStatus = 'confirmed' | 'pending' | 'refused'

export type AddressChangeAddress = Readonly<{
  city: string
  complement: string | null
  district: string | null
  number: string
  postalCode: string
  state: string
  street: string
}>

export type AddressChangeRequest = AddressChangeAddress &
  Readonly<{
    createdAt: string
    decidedAt: string | null
    decisionNote: string | null
    reason: string | null
    status: AddressChangeStatus
  }>

/** A janela de agora (decidida pelo servidor) e o último pedido da nota. */
export type AddressChangeState = Readonly<{
  blockReason: AddressChangeBlockReason | null
  request: AddressChangeRequest | null
}>

export type AddressChangeInput = Readonly<{
  accessKey: string
  city: string
  complement: string
  district: string
  number: string
  postalCode: string
  reason: string
  state: string
  street: string
}>

export type ScheduleInput = Readonly<{
  accessKey: string
  notes?: string
  protocol?: string
  scheduledAt: string | null
  status: 'confirmed' | 'refused'
}>

export type ChargeBatchItem = Readonly<{
  amount: string
  chargeType: string
  chargedOn: string
  clientName: string
  id: string
  notes: string
  rejectionReason: string
  status: string
}>

export type ChargeBatch = Readonly<{
  batch: Readonly<{
    closedAt: string
    id: string
    periodEnd: string
    periodStart: string
    status: string
    totalAmount: string
  }>
  items: readonly ChargeBatchItem[]
  itemsTotal: string
}>

export type ChargeDecision = Readonly<{
  chargeId: string
  decision: 'approved' | 'rejected'
  reason: string
}>

export type OccurrenceDecisionKind = 'goods_paid' | 'other' | 'redelivery_authorized'

/** A URL assinada (`thumbnailUrl`/`downloadUrl`) vence em 5 minutos — `expired` é outra coisa: a foto foi descartada por retenção e nunca mais tem URL nenhuma. */
export type OccurrenceAttachment = Readonly<{
  downloadUrl: string | null
  expired: boolean
  id: string
  position: number
  thumbnailUrl: string | null
}>

/** A API ainda não publica nota, itens da NF-e nem observação nesta lista — só o que está aqui. */
export type Occurrence = Readonly<{
  attachments: readonly OccurrenceAttachment[]
  caseStatus: string
  /**
   * Spec 183 T651/T653: a referência opaca da conversa com a transportadora — nunca o id dela.
   * `null` quando a conversa não é com a empresa desta conta (quem só recebe a nota, por exemplo).
   */
  conversationRef: string | null
  /** As mensagens da transportadora que esta conta ainda não leu — o botão da conversa mostra. */
  conversationUnreadCount: number
  decidedAt: string | null
  decisionKind: OccurrenceDecisionKind | null
  /** O retorno da contratante chegou ao motorista (o primeiro `resolved` causado por ele). */
  deliveredToDriverAt: string | null
  /** Spec 354 T6.7b: carimbos desta ocorrência; nulos enquanto a etapa não aconteceu. `firstResponseAt` = primeira resposta da contratante. */
  firstResponseAt: string | null
  occurrenceId: string
  occurrenceTypeName: string
  openedAt: string
  resolvedAt: string | null
  stage: string
}>

export type OccurrenceDecisionInput = Readonly<{
  kind: OccurrenceDecisionKind
  note?: string
  occurrenceId: string
}>

export type OccurrenceDecisionResult = Readonly<{
  kind: 'changed' | 'unchanged'
  status: string
}>

/** Spec 183 T653: o canal por onde a mensagem entrou na conversa (D9 — a conversa é uma só). */
export type PortalConversationChannel = 'email' | 'portal' | 'whatsapp'

/**
 * A mensagem como o portal a recebe: sem id, sem autor da transportadora e sem nada do motorista
 * (ADR-0073 §5). `mine` diz se foi esta conta que escreveu.
 */
/** Spec 183 T702b: o anexo como o portal o recebe — sem id; a URL vale cinco minutos. */
export type PortalConversationAttachment = Readonly<{
  contentType: string
  fileName: string
  sizeBytes: number
  url: string
}>

export type PortalConversationMessage = Readonly<{
  attachments: readonly PortalConversationAttachment[]
  body: string
  channel: PortalConversationChannel
  createdAt: string
  mine: boolean
  side: 'carrier' | 'contractor'
}>

export type PortalConversation = Readonly<{
  messages: readonly PortalConversationMessage[]
  unreadCount: number
}>

export type PortalConversationMessageInput = Readonly<{
  /** Spec 183 T702b: os pedidos de upload desta conta, na ordem da escolha. */
  attachmentIds?: readonly string[]
  body: string
  idempotencyKey: string
  ref: string
}>

/** Spec 339: o pedido de coleta/entrega como o portal o vê — sem id de contratante, sem documento. */
export type PickupRequestKind = 'delivery' | 'pickup'
export type PickupRequestStatus =
  | 'accepted'
  | 'canceled'
  | 'done'
  | 'expired'
  | 'refused'
  | 'requested'
  | 'scheduled'

export type PickupRequestAddress = Readonly<{
  city: string
  cityIbgeCode: string | null
  complement: string | null
  district: string
  number: string
  postalCode: string
  state: string
  street: string
}>

export type PickupRequest = Readonly<{
  accessNotes: string | null
  cargoValue: string | null
  destinationContactName: string | null
  destinationContactPhone: string | null
  originContactName: string | null
  originContactPhone: string | null
  acceptedWindowEnd: string | null
  acceptedWindowStart: string | null
  cargoDescription: string
  createdAt: string
  decisionNote: string | null
  destination: PickupRequestAddress
  expiresAt: string
  id: string
  kind: PickupRequestKind
  origin: PickupRequestAddress
  scheduled: boolean
  status: PickupRequestStatus
  volumes: number
  weightKg: string
  windowEnd: string
  windowStart: string
}>

export type PickupRequestInput = Readonly<{
  accessNotes: string | null
  cargoValue: string | null
  destinationContactName: string | null
  destinationContactPhone: string | null
  originContactName: string | null
  originContactPhone: string | null
  cargoDescription: string
  destination: PickupRequestAddress
  idempotencyKey: string
  kind: PickupRequestKind
  note: string | null
  origin: PickupRequestAddress
  requesterEmail: string | null
  requesterName: string
  requesterPhone: string | null
  volumes: number
  weightKg: string
  windowEnd: string
  windowStart: string
}>

/** Spec 348 T10 (D26): as empresas a que a conta está ligada — somente leitura. */
export type ProfileCompany = Readonly<{
  displayName: string
  taxId: string
}>

/** `chatAuthorized` é `null` enquanto o servidor não tem a autorização por cliente (T4b). */
export type PortalProfile = Readonly<{
  chatAuthorized: boolean | null
  companies: readonly ProfileCompany[]
}>

export type WhatsAppPhoneStatus = 'expired' | 'none' | 'pending' | 'verified'

/** Espelha `GET /me/whatsapp-phone`: o código nunca vem aqui, só no pedido de verificação. */
export type WhatsAppPhoneState = Readonly<{
  expiresAt: string | undefined
  phone: string | undefined
  registeredPhone: string | undefined
  status: WhatsAppPhoneStatus
  verifiedAt: string | undefined
}>

export type WhatsAppVerification = Readonly<{
  code: string
  companyNumber: string
  expiresAt: string
}>
