/* Cópia por valor de apps/frontend-transportada/src/modules/driver-trip/shared/driverTrip.types.ts (ADR-0075 §7). */
/* Copyright (c) 2026 Ada Technology. MIT License. */
import { CLIENT_CHANNEL_VALUES } from '@/modules/client-contacts/shared/clientContacts.types'
import { hasValidContractorReplyFields } from './driverOccurrenceContractorReply.validation'

/**
 * Spec 247 RF11: produto da NF-e para o registro de ocorrência com somas. Código, descrição,
 * unidade comercial, quantidade e valor unitário — tudo do lado do servidor.
 */
export type DriverNfeProduct = Readonly<{
  code: string
  description: string
  /** O valor unitário varia entre as linhas do código: o valor pago passa a ser exigido na linha. */
  hasVaryingUnitValue: boolean
  /** A soma das linhas do código, com as casas da NF-e: é o teto do que se devolve. */
  quantity: string
  unit: string
  unitValue: string
}>

/** Spec 252 (ADR-0100 §6): aviso de feriado numa parada. */
export type HolidayReason = Readonly<{
  scope: string
  origin: string
  name: string
}>

export type HolidayWarning = Readonly<{
  date: string
  cityIbgeCode: number
  cityName?: string
  reasons: readonly HolidayReason[]
}>

/**
 * ⚠️ Cópia por valor de `CONTRACTOR_REPLY_STATUSES` da API (spec 248): o vocabulário do estado do retorno da
 * contratante. O app só lê; um valor fora desta lista tira a ocorrência da tela, nunca derruba a nota.
 */
export const CONTRACTOR_REPLY_STATUSES = [
  'awaiting_contractor',
  'overdue',
  'reply_received',
  'awaiting_operator',
  'needs_operator',
  'delivered',
  'handled',
  'cancelled',
] as const
export type ContractorReplyStatus = (typeof CONTRACTOR_REPLY_STATUSES)[number]

/**
 * Spec 248 T5.4: uma ocorrência da nota que abriu o retorno da contratante — só o id e o estado, nunca dado
 * pessoal. Ausente na nota é API anterior ao campo (ADR-0081 §9: o app vai antes da API) ou nota sem retorno.
 */
export type DriverRegisteredOccurrence = Readonly<{
  contractorReply: Readonly<{ status: ContractorReplyStatus }> | null
  id: string
}>

/** Spec 350: o que o retrato da viagem diz da carta de correção de uma nota. */
export type DriverCorrectionLetterSummary = Readonly<{ occurredAt: string; sequence: number }>

/** Spec 350: o detalhe lido sob demanda; protocolo e texto podem faltar no XML do evento. */
export type DriverCorrectionLetterDetail = Readonly<{
  correctionText: string | null
  occurredAt: string
  protocol: string | null
  registeredAt: string | null
  sequence: number
}>

/** ⚠️ Cópia por valor do que a API devolve em `/me/trips/current` — o bundle não carrega código de lá. */
export type DriverTripDocument = Readonly<{
  accessKey: string
  /** Spec 350: a carta de correção vigente da nota. Ausente (API anterior ou consulta que falhou) = sem carta. */
  correctionLetter?: DriverCorrectionLetterSummary
  deliveredAt: string | null
  /**
   * Spec 082 (revisão): a configuração do comprovante é do **documento** — a exceção muda nota a
   * nota. `null` quando o snapshot ainda não traz o campo — o app cai no `deliveryProof` da parada
   * (o shape antigo, não uma camada de exceção) e, na ausência dos dois, no padrão.
   *
   * Spec 218 (RF-C3): chega **já resolvida** pelo servidor em três camadas (geral → contratante →
   * destinatário, a mais específica vencendo) a cada `GET /me/trips/current`. O app só lê: nenhuma
   * regra de precedência mora aqui.
   */
  deliveryProof: DriverDeliveryProofSettings | null
  grossWeight: string
  id: string
  number: string
  /**
   * Spec 218 RF-B2 (follow-up): os tipos de ocorrência de nota (`flow: 'document'`), já resolvidos
   * em 3 camadas para **este** documento — mesma regra de `deliveryProof` acima. `null` quando o
   * snapshot ainda não traz o campo (cache antigo) ou a resolução falhou no servidor: a tela cai na
   * lista geral da viagem (sem exceção), o mesmo espírito de `deliveryProof` acima.
   */
  occurrenceTypes: readonly DriverOccurrenceType[] | null
  /** Spec 159 RF1/RF2: foto obrigatória (`deliveryProof.photo === 'required'`) que ainda não chegou. */
  proofPending: boolean
  /**
   * Spec 193 D14: como o destinatário é chamado — nome fantasia, senão razão social. É o que "O
   * próprio cliente recebeu" preenche no nome. Ausente (API anterior) vira vazio.
   */
  recipientDisplayName: string
  /**
   * Spec 193 D14: PF ou PJ, pelo tamanho do documento — nunca o documento em si. Decide se "O
   * próprio cliente recebeu" seleciona o nome preenchido (PJ) ou só o deixa no campo (PF). Ausente
   * vira `false`.
   */
  recipientIsCompany: boolean
  recipientName: string
  /** Spec 248 T5.4: as ocorrências da nota com retorno da contratante e o estado dele. Ausente = nada na tela. */
  registeredOccurrences?: readonly DriverRegisteredOccurrence[]
  returnReason: string | null
  separationStatus: string
  series: string
  totalAmount: string
  volumeCount: string
  /**
   * Spec 247 T1.2: os produtos da nota para o registro de ocorrência com produtos. Ausente (snapshot
   * antigo) a tela não oferece seleção de itens — só "A nota inteira". Com a chave vazia, lista zero
   * produtos da NF-e (nota manual).
   */
  products?: readonly DriverNfeProduct[]
}>

/**
 * Spec 060 D3: a hora marcada e o protocolo. O porteiro pede o número, e um agendamento que o
 * sistema conhece e o motorista não é um agendamento que não existe.
 */
export type DriverStopSchedule = Readonly<{
  protocol: string
  scheduledAt: string | null
  status: string
}>

/** Spec 082 D4: o painel decide o que o comprovante colhe — por empresa, com exceção por CNPJ. */
export const PROOF_FIELD_REQUIREMENTS = ['off', 'optional', 'required'] as const
export type ProofFieldRequirement = (typeof PROOF_FIELD_REQUIREMENTS)[number]

export type DriverDeliveryProofSettings = Readonly<{
  /** Spec 220: a foto da mercadoria, distinta do canhoto (`photo`). Ausente (API anterior) vale `off`. */
  cargo: ProofFieldRequirement
  /** Spec 220 RF06: lido só quando `cargo` é `required`. */
  cargoMinimumCount: number
  photo: ProofFieldRequirement
  /** Spec 193 D6: quem recebeu, resolvido por nota. Ausente (API anterior) vale `optional`. */
  receivedBy: ProofFieldRequirement
  receiverDocument: ProofFieldRequirement
  receiverName: ProofFieldRequirement
  signature: ProofFieldRequirement
}>

/** Spec 317 T14a: a data da marca vem do servidor; o app só decide se mostra o aviso. */
export type DriverClientChargeSeal = Readonly<{ flaggedAt: string }>

/**
 * Spec 321 T6 (D4b): a coleta de canhoto encaixada na parada. O motorista da viagem nova a conclui fotografando o canhoto;
 * `photoSentAt` preenchido é a foto que espera a conferência do escritório.
 */
export type DriverCanhotoPickup = Readonly<{
  documentNumber: string
  documentSeries: string
  id: string
  photoSentAt: string | null
  recipientDisplayName: string
}>

export type DriverTripStop = Readonly<{
  arrivedAt: string | null
  /** Spec 321 T6: acessório — ausente (API anterior) ou malformado vira sem coleta. */
  canhotoPickups?: readonly DriverCanhotoPickup[]
  completedAt: string | null
  /** `null` quando o snapshot ainda não traz configuração — o app aplica o padrão. */
  deliveryProof: DriverDeliveryProofSettings | null
  deliveryWindowEnd: string | null
  deliveryWindowStart: string | null
  documents: readonly DriverTripDocument[]
  /**
   * Spec 206 D9: a hora em que o SERVIDOR processou o "Iniciar rota" desta parada — `null` enquanto
   * nenhuma está a caminho. A **ausência da chave** (API antiga, spec 206 D17) é outra coisa: o
   * validador marca isso em `isLegacyEnRouteTracking`, nunca aqui. Opcional para não quebrar toda
   * fixture de teste existente que monta `DriverTripStop` à mão — ausente equivale a `null`.
   */
  enRouteSince?: string | null
  /** Spec 206 D9: a hora do TOQUE no aparelho — a 207 usa como âncora, com `enRouteSince` de reserva. */
  enRouteTappedAt?: string | null
  /**
   * Spec 317 (E7, RF13): o escritório marcou o cliente como "possível cobrança na entrega" e o tipo liga o aviso ao
   * motorista. Acessório, somente leitura: ausente ou malformado = sem aviso.
   */
  clientChargeSeal?: DriverClientChargeSeal
  /** Spec 252 (ADR-0100 §6): avisos de feriado para a parada. Acessório: ausente ou malformado vira lista vazia. */
  holidayWarnings?: readonly HolidayWarning[]
  id: string
  /** Spec 294 RF12: `false` = sem localização certa no mapa; ausente (API antiga) não avisa. */
  isAddressReliable?: boolean
  label: string
  latitude: string | null
  longitude: string | null
  /** `null` quando a parada não exige agendamento — o caso da maioria. */
  schedule: DriverStopSchedule | null
  sequence: number
}>

/** `null` até o MDF-e autorizar — e nesse intervalo o que o motorista tem na mão é o romaneio. */
export type DriverTripManifest = Readonly<{
  accessKey: string
  authorizedAt: string | null
  id: string
  protocol: string
}>

/** Spec 243 D4: o papel de quem lê na viagem — `helper` acompanha, só `driver` reporta. */
export const TRIP_CREW_ROLES = ['driver', 'helper'] as const
export type TripCrewRole = (typeof TRIP_CREW_ROLES)[number]

export type DriverTrip = Readonly<{
  /**
   * Spec 243 D4: opcional porque o snapshot guardado no aparelho antes do campo existir não o traz —
   * ausente equivale a `driver` (`resolveTripCrewRole`).
   */
  crewRole?: TripCrewRole
  id: string
  /**
   * Spec 206 D17: `true` quando o snapshot não trouxe `enRouteSince`/`enRouteTappedAt` em NENHUMA
   * parada — API antiga. Nesse caso "Cheguei" segue como antes (sem a trava da D6), e "Iniciar
   * rota" não aparece: só o servidor sabe que a viagem está `on_delivery_route`. Opcional pelo mesmo
   * motivo do par acima — ausente equivale a `false` (API nova, sem nenhuma parada a caminho).
   */
  isLegacyEnRouteTracking?: boolean
  manifest: DriverTripManifest | null
  status: string
  stops: readonly DriverTripStop[]
  /** Quando a viagem foi aberta. Vazio em snapshot antigo: a tela omite a linha. */
  createdAt: string
  vehiclePlate: string
}>

/**
 * Spec 220 RF28: a lista fechada de motivos de recusa do canhoto, a mesma do banco. Motivo que não
 * está aqui é API mais nova do que este app — a pendência vale, a explicação não se inventa.
 */
export const CANHOTO_REJECTION_REASONS = [
  'illegible',
  'missing_signature',
  'other',
  'wrong_document',
] as const

export type CanhotoRejectionReason = (typeof CANHOTO_REJECTION_REASONS)[number]

/**
 * Spec 220 RF29: por que a nota voltou para a fila. `note` só vem em `other`, onde o motivo da lista
 * não basta — nos demais o texto da tela já diz tudo.
 */
export type CanhotoRejection = Readonly<{
  note: string | null
  reason: CanhotoRejectionReason
}>

/**
 * Spec 159 (T11, revisão): a foto pendente **na raiz** do snapshot — sai daqui mesmo sem viagem
 * ativa, porque a nota entregue pode ser de uma viagem já `completed`. É esta lista, não mais o
 * percurso por `trips`, que alimenta a tela "Fotos pendentes" e o contador do workspace.
 */
export type PendingProofDocument = Readonly<{
  /** Spec 220 RF29: `null` quando a nota nunca teve canhoto — só a recusa preenche. */
  canhotoRejection: CanhotoRejection | null
  deliveredAt: string | null
  deliveryProof: DriverDeliveryProofSettings | null
  documentId: string
  documentNumber: string
  documentSeries: string
  /** Spec 193 D14: a mesma de `DriverTripDocument.recipientDisplayName` ("Fotos pendentes"). */
  recipientDisplayName: string
  /** Spec 193 D14: a mesma de `DriverTripDocument.recipientIsCompany` ("Fotos pendentes"). */
  recipientIsCompany: boolean
  recipientName: string
  tripId: string
  tripStatus: string
}>

/** A chave PIX que o motorista (ou agregado) já tem no cadastro — pré-preenche a cobrança no recebimento. */
export type DriverRegisteredPix = Readonly<{ key: string; type: DriverPixKeyType }>

export type DriverTripSnapshot = Readonly<{
  isRegisteredDriver: boolean
  /** Ausente (API antiga) ou `null` (sem PIX no cadastro): o campo começa vazio, como sempre. */
  registeredPix?: DriverRegisteredPix | null
  /** Spec 159 (T11): toda nota entregue com foto obrigatória ainda sem foto, de qualquer viagem. */
  pendingProofs: readonly PendingProofDocument[]
  /** Spec 159 RF2/RF9, ADR-0070 §5: a nota do próprio motorista — `null` sem histórico em 90 dias. */
  score: number | null
  trips: readonly DriverTrip[]
}>

/**
 * ⚠️ Cópia por valor de `ProofPunctuality` (`delivery-proof-punctuality.policy.ts`, ADR-0070 §3-4).
 * `not_required` nunca aparece na resposta de `/proof` para foto obrigatória; ela existe do lado da
 * API para nota sem exigência — o app não recebe esse valor nesta rota.
 */
export const PROOF_PUNCTUALITY_VALUES = [
  'not_required',
  'on_time',
  'late',
  'away',
  'late_and_away',
] as const
export type ProofPunctuality = (typeof PROOF_PUNCTUALITY_VALUES)[number]

/** ⚠️ Cópia por valor de `driver-return-reason.policy.ts`; a paridade é assertada por contrato. */
export const DRIVER_RETURN_REASONS = [
  'recipient_absent',
  'recipient_refused',
  'address_not_found',
  'damaged_goods',
  'establishment_closed',
] as const
export type DriverReturnReason = (typeof DRIVER_RETURN_REASONS)[number]

/**
 * ⚠️ Cópia por valor de `TRIP_STOP_OCCURRENCE_KINDS`.
 *
 * **Só o que é da parada.** Três valores saíram em 2026-09-03 — `damaged_goods` e
 * `address_not_found` são da nota e já são motivo de devolução; `customer_closed` era
 * `establishment_closed` com outro nome. Eram duas portas para o mesmo fato na mesma tela.
 */
export const DRIVER_OCCURRENCE_KINDS = [
  'unexpected_charge',
  'long_wait',
  'dock_closed',
  'appointment_required',
  'other',
] as const
export type DriverOccurrenceKind = (typeof DRIVER_OCCURRENCE_KINDS)[number]

export type DriverReportedLocation = Readonly<{
  accuracyMeters?: number
  capturedAt: string
  latitude: number
  longitude: number
}>

/**
 * Spec 218 D2: a ocorrência de parada vai com o tipo do catálogo (`occurrenceTypeId`). O item
 * gravado na fila antes da troca guarda só o valor fixo (`occurrenceKind`) — e sai com ele.
 */
export type StopOccurrenceReportReference =
  | Readonly<{ occurrenceKind: DriverOccurrenceKind; occurrenceTypeId?: undefined }>
  | Readonly<{ occurrenceKind?: undefined; occurrenceTypeId: string }>

/**
 * O que o aparelho enfileira. Cada item carrega a **chave gerada no cliente**: é ela que o servidor
 * usa para não duplicar quando a fila drena (ADR-0045 §5).
 */
export type DriverFieldReport =
  | Readonly<{
      /** Spec 294 RF27: o motorista confirmou gravar fora da ordem da rota (o 409 já foi perguntado). */
      confirmOutOfOrder?: true
      idempotencyKey: string
      kind: 'arrive'
      location: DriverReportedLocation | null
      stopId: string
    }>
  /**
   * Spec 206 D1/D2: "Iniciar rota" da PARADA — substitui o antigo botão da viagem (D10). A hora do
   * toque (`tappedAt`) é o que o servidor usa para decidir quem chegou primeiro entre toques
   * concorrentes (D3); a data nasce no toque, nunca no envio.
   */
  | Readonly<{
      /** Spec 294 RF27: o motorista confirmou gravar fora da ordem da rota (o 409 já foi perguntado). */
      confirmOutOfOrder?: true
      idempotencyKey: string
      kind: 'depart'
      location: DriverReportedLocation | null
      stopId: string
      tappedAt: string
    }>
  /**
   * Spec 230: "Despachar viagem" vai pela fila como qualquer toque de campo — sem sinal fica como
   * pendência de envio e sobe sozinho (ou pelo envio manual). O servidor trata o despacho repetido
   * como `unchanged`, então reenviar é seguro. O ponto (spec 196) entra depois, pela chave.
   */
  | Readonly<{
      idempotencyKey: string
      kind: 'dispatch'
      location: DriverReportedLocation | null
      tripId: string
    }>
  /** Spec 206 D18: desfaz o "Iniciar rota" desta parada, a qualquer momento antes do "Cheguei". */
  | Readonly<{
      idempotencyKey: string
      kind: 'cancelDeparture'
      location: DriverReportedLocation | null
      stopId: string
      tappedAt: string
    }>
  | Readonly<{
      /** Spec 294 RF27: o motorista confirmou gravar fora da ordem da rota (o 409 já foi perguntado). */
      confirmOutOfOrder?: true
      documentId: string
      idempotencyKey: string
      kind: 'deliver'
      /** Pedido do usuário (25/09): "Registrar entrega depois" — parada sem "Cheguei" confirmado. */
      lateRegistration?: boolean
      location: DriverReportedLocation | null
    }>
  | Readonly<{
      /** Spec 294 RF27: o motorista confirmou gravar fora da ordem da rota (o 409 já foi perguntado). */
      confirmOutOfOrder?: true
      documentId: string
      idempotencyKey: string
      kind: 'return'
      /** Pedido do usuário (25/09): mesma marca do `deliver`, carregada pela devolução. */
      lateRegistration?: boolean
      location: DriverReportedLocation | null
      reason: DriverReturnReason
      /** Spec 260 NC1: solta a nota para outra viagem. Ausente é o "Não entreguei" de sempre. */
      returnToWarehouse?: boolean
    }>
  | (Readonly<{
      description: string
      documentId: string | null
      idempotencyKey: string
      kind: 'occurrence'
      location: DriverReportedLocation | null
      stopId: string
    }> &
      StopOccurrenceReportReference)
  /**
   * Spec 179 (T303): a ocorrência da nota com a foto junto. O `send` sobe a foto por URL assinada,
   * confirma e só então faz o `POST` com `attachmentObjectId` — a API recusa tipo `required` sem
   * anexo, e anexo que chegasse depois do evento daria `422`.
   */
  | Readonly<{
      documentId: string
      idempotencyKey: string
      kind: 'documentOccurrence'
      location: DriverReportedLocation | null
      note: string
      occurrenceTypeId: string
      /** Só para a tela de pendentes: quem decide pelo id é o servidor. */
      occurrenceTypeName: string
      photo: DriverOccurrencePhoto | null
      /**
       * Spec 246 (RF1c): as demais fotos, quando o tipo pede mais de uma — a primeira continua em
       * `photo`, então o item gravado antes da spec segue valendo. Ausente é "só a primeira".
       */
      extraPhotos?: readonly DriverOccurrencePhoto[]
      /** Vazio é a nota inteira. */
      productCode: string
      /**
       * Spec 247 (T5.3): o que o motorista marcou e digitou. Tudo `string` — dinheiro e quantidade nunca
       * viram `number` —, e nada de preço, unidade ou escopo: o servidor lê da nota. Ausente é o item
       * gravado antes da spec (ou o tipo sem produtos, número e valor).
       */
      declaredAmount?: string
      items?: readonly DriverOccurrenceItem[]
      /** A nova data de vencimento (`AAAA-MM-DD`), opcional; só o tipo que a pede a manda. */
      newDueDate?: string
      referenceNumber?: string
      /**
       * Spec 246 (RF9, 209 D1): a assinatura mora **no mesmo item** da foto — item novo multiplicaria
       * o aviso para um fato só. Sobe pelo mesmo par de upload e vira `signatureObjectId`; nunca
       * passa pelo comprovante da nota.
       */
      signature?: DriverOccurrenceSignature
    }>
  /**
   * Spec 209 (D2): a foto do "Deu problema", **atrás** da ocorrência de parada e nunca junto dela —
   * a ocorrência não espera a foto. O `send` sobe a foto pela rota da parada e reenvia a ocorrência
   * com a chave **dela** (`occurrenceKey`) e o `attachmentObjectId`: a API completa o anexo uma vez.
   * O corpo repete o da ocorrência porque o reenvio, se a ocorrência nunca chegou, a cria com a foto.
   */
  | (Readonly<{
      description: string
      documentId: string | null
      idempotencyKey: string
      kind: 'stopOccurrencePhoto'
      /** O ponto do toque, completado pela leitura do GPS (`completeLocations`); a foto reenvia a ocorrência, e o servidor cobra a localização nela. */
      location?: DriverReportedLocation | null
      occurrenceKey: string
      photo: DriverOccurrencePhoto
      stopId: string
    }> &
      StopOccurrenceReportReference)
  /**
   * Spec 317 (E1, E4, E11, RF4): a cobrança no recebimento — **um item só** com as fotos por vaga, o valor, as notas,
   * quem pagou e o PIX. A API cobra todas as vagas obrigatórias no mesmo registro (`422 STOP_OCCURRENCE_PHOTO_SLOT_MISSING`),
   * então a ocorrência não sobe antes das fotos: o `send` sobe cada foto pela rota da parada e faz **um** `POST` com
   * `photos[{ slotKey, objectId }]` e `receivingCharge`. A chave do item é a do registro — o reenvio da fila não duplica.
   */
  | (Readonly<{
      description: string
      idempotencyKey: string
      kind: 'stopOccurrenceCharge'
      location: DriverReportedLocation | null
      /** Uma foto por vaga; a chave é a `slotKey` que o servidor mandou. */
      photos: readonly Readonly<{ photo: DriverOccurrencePhoto; slotKey: string }>[]
      receivingCharge: ReceivingChargeBody
      stopId: string
    }> &
      StopOccurrenceReportReference)
  /**
   * Spec 193 D7: quem recebeu, chegado depois do anexo — anexo já enviado, ou editado durante o
   * envio (comparação no `sent`). Vira `PATCH .../documents/:documentId/proof/receiver`, idempotente
   * pela chave do toque. `null` em qualquer campo apaga o que estava gravado.
   */
  | Readonly<{
      documentId: string
      fields: Readonly<{
        receivedBy?: string | null
        receivedByDetail?: string | null
        receiverName?: string | null
      }>
      idempotencyKey: string
      kind: 'proofReceiver'
    }>

/** Spec 247: um produto devolvido — código, quantidade e, só no escopo "por produto", o valor pago. */
export type DriverOccurrenceItem = Readonly<{
  declaredAmount?: string
  productCode: string
  quantity: string
}>

/** A foto já reencodada (JPEG, sem EXIF) — o `Blob` vai inteiro para o IndexedDB. */
export type DriverOccurrencePhoto = Readonly<{ blob: Blob; fileName: string }>

/** Spec 246: o PNG que o `SignaturePad` exporta, com a mesma forma da foto — vai inteiro para a fila. */
export type DriverOccurrenceSignature = DriverOccurrencePhoto

/**
 * Spec 079: o tipo de ocorrência que a empresa cadastrou, como o motorista o vê.
 *
 * ⚠️ A lista **vem do servidor**: ela deixou de ser cópia por valor quando os tipos viraram
 * cadastro. O motorista só enxerga os de `delivery` ativos — o galpão não é dele —, e o filtro é
 * do servidor (spec 157): a rota `/me/trips/current/occurrence-types` devolve `id` e `name`.
 */
export type DriverOccurrenceType = Readonly<{
  /**
   * Spec 179: a exigência de comprovante do tipo. Opcional porque a rota do motorista ainda não o
   * devolve — ausente, a tela não antecipa a observação obrigatória, e quem decide é o servidor.
   */
  attachmentMode?: ProofFieldRequirement
  /**
   * Spec 246 (RF1, RF1c2): os quatro modos e os mínimos, **já resolvidos para a nota** pelo servidor
   * (tipo + exceção de contratante + exceção de destinatário). Todos opcionais: API anterior não os
   * manda, e ausente lê como hoje — observação opcional, assinatura desligada, produtos opcionais,
   * foto pelo `attachmentMode` e mínimo 1.
   */
  itemsMinimumCount?: number | null
  itemsMode?: ProofFieldRequirement
  /**
   * Spec 315 (D10): minutos de espera depois do "Cheguei" antes de o tipo abrir. Ausente ou `null` é sem espera
   * mínima; quem cobra é o servidor, o app só esconde a opção e mostra o contador.
   */
  minWaitAfterArrivalMinutes?: number | null
  noteMode?: ProofFieldRequirement
  photoMinimumCount?: number
  photoMode?: ProofFieldRequirement
  signatureMode?: ProofFieldRequirement
  /**
   * Spec 218 (D1): para qual das duas rotas o registro vai — nota (`document`) ou parada (`stop`).
   * Ausente é a cópia guardada antes da spec, quando todo tipo era de nota.
   */
  flow?: DriverOccurrenceFlow
  id: string
  name: string
  /** Spec 218 D2: qual dos valores fixos o tipo de parada representa — escolhe a prévia do aviso. */
  stopKind?: DriverOccurrenceKind | null
  /** Spec 247 T1.2: os campos opcionais da devolução com somas, tolerados antes de a API mandá-los. */
  referenceNumberMode?: ProofFieldRequirement
  referenceNumberLabel?: string
  declaredAmountMode?: ProofFieldRequirement
  declaredAmountScope?: string
  declaredAmountLabel?: string
  iconName?: null | string
  /** Spec 281 T8b: o servidor pede o contato do cliente na abertura; ausente é API anterior ao campo. */
  asksClientContact?: boolean
  /** O app mostra o campo opcional "nova data de vencimento"; ausente é API anterior ao campo. */
  asksNewDueDate?: boolean
  clientChannel?: 'both' | 'email' | 'off' | 'whatsapp'
  /**
   * Spec 317 (E1, RF8): as vagas de foto rotuladas do tipo (a cobrança no recebimento tem a placa e o comprovante).
   * O servidor manda e recobra; ausente é o tipo sem vagas, que segue com a foto única da spec 209.
   */
  photoSlots?: readonly DriverPhotoSlot[]
}>

/** Spec 317: uma vaga de foto do tipo — a chave estável, o rótulo que o motorista lê e se trava o envio. */
export type DriverPhotoSlot = Readonly<{
  label: string
  position: number
  required: boolean
  slotKey: string
}>

/** Spec 317 (E4, E11): os vocabulários do corpo da cobrança — cópia por valor da API. */
export const RECEIVING_CHARGE_MODES = ['one_per_document', 'grouped'] as const
export type ReceivingChargeMode = (typeof RECEIVING_CHARGE_MODES)[number]
export const RECEIVING_CHARGE_PAID_BY = ['driver', 'company'] as const
export type ReceivingChargePaidBy = (typeof RECEIVING_CHARGE_PAID_BY)[number]
export const DRIVER_PIX_KEY_TYPES = ['cpf', 'cnpj', 'email', 'phone', 'random'] as const
export type DriverPixKeyType = (typeof DRIVER_PIX_KEY_TYPES)[number]

/** O corpo `receivingCharge` do registro da parada. Dinheiro é texto (`"12.34"`), nunca `number`. */
export type ReceivingChargeBody = Readonly<{
  amount?: string
  documents?: readonly Readonly<{ amount?: string; documentId: string }>[]
  driverPix?: Readonly<{ key: string; type: DriverPixKeyType }>
  mode: ReceivingChargeMode
  paidBy: ReceivingChargePaidBy
}>

function isDriverPhotoSlot(value: unknown): value is DriverPhotoSlot {
  if (typeof value !== 'object' || value === null) return false
  const slot = value as Partial<Record<keyof DriverPhotoSlot, unknown>>
  return (
    typeof slot.slotKey === 'string' &&
    typeof slot.label === 'string' &&
    typeof slot.required === 'boolean' &&
    typeof slot.position === 'number'
  )
}

/** ⚠️ Cópia por valor de `OCCURRENCE_TYPE_FLOWS` (spec 218 D1). */
export const DRIVER_OCCURRENCE_FLOWS = ['document', 'stop'] as const
export type DriverOccurrenceFlow = (typeof DRIVER_OCCURRENCE_FLOWS)[number]

/**
 * O guard mora aqui (não em `driverTripClient.service.ts` ou `driverTripResponse.validation.ts`)
 * porque os dois o usam e um importa do outro (`toDriverTripSnapshot`) — um terceiro lugar sem
 * lógica de negócio evita o ciclo. Spec 218 (follow-up): também valida a lista embutida por
 * documento (`DriverTripDocument.occurrenceTypes`), não só a resposta da rota de catálogo.
 */
export function isDriverOccurrenceType(value: unknown): value is DriverOccurrenceType {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as {
    readonly attachmentMode?: unknown
    readonly flow?: unknown
    readonly id?: unknown
    readonly itemsMode?: unknown
    readonly minWaitAfterArrivalMinutes?: unknown
    readonly name?: unknown
    readonly noteMode?: unknown
    readonly photoMode?: unknown
    readonly signatureMode?: unknown
    readonly stopKind?: unknown
    readonly referenceNumberMode?: unknown
    readonly referenceNumberLabel?: unknown
    readonly declaredAmountMode?: unknown
    readonly declaredAmountScope?: unknown
    readonly declaredAmountLabel?: unknown
    readonly iconName?: unknown
    readonly asksClientContact?: unknown
    readonly asksNewDueDate?: unknown
    readonly clientChannel?: unknown
    readonly photoSlots?: unknown
  }
  /** Spec 317: ausente é a API anterior; presente, uma lista de vagas bem formadas (vaga torta derruba o tipo, não o app). */
  const hasKnownPhotoSlots =
    candidate.photoSlots === undefined ||
    (Array.isArray(candidate.photoSlots) && candidate.photoSlots.every(isDriverPhotoSlot))
  /** Ausente é a API anterior; presente, só no vocabulário — valor desconhecido não vira "sem exigência". */
  const hasKnownMode = [
    candidate.attachmentMode,
    candidate.itemsMode,
    candidate.noteMode,
    candidate.photoMode,
    candidate.signatureMode,
    candidate.referenceNumberMode,
    candidate.declaredAmountMode,
  ].every(
    (mode) => mode === undefined || (PROOF_FIELD_REQUIREMENTS as readonly unknown[]).includes(mode),
  )
  /** Spec 218: ausentes são a cópia guardada antes da spec; presentes, só no vocabulário. */
  const hasKnownMinWait =
    candidate.minWaitAfterArrivalMinutes === undefined ||
    candidate.minWaitAfterArrivalMinutes === null ||
    (typeof candidate.minWaitAfterArrivalMinutes === 'number' &&
      Number.isFinite(candidate.minWaitAfterArrivalMinutes))
  const hasKnownFlow =
    candidate.flow === undefined ||
    (DRIVER_OCCURRENCE_FLOWS as readonly unknown[]).includes(candidate.flow)
  const hasKnownStopKind =
    candidate.stopKind === undefined ||
    candidate.stopKind === null ||
    (DRIVER_OCCURRENCE_KINDS as readonly unknown[]).includes(candidate.stopKind)
  /** Spec 247: os novos campos das devoluções são opcionais (tolerância) e podem ser strings. */
  const hasKnownDeclaredAmountScope =
    candidate.declaredAmountScope === undefined ||
    (typeof candidate.declaredAmountScope === 'string' &&
      ['item', 'occurrence'].includes(candidate.declaredAmountScope))
  const hasKnownNewFields =
    (candidate.referenceNumberLabel === undefined ||
      typeof candidate.referenceNumberLabel === 'string') &&
    (candidate.declaredAmountLabel === undefined ||
      typeof candidate.declaredAmountLabel === 'string')
  const hasKnownIconName =
    candidate.iconName === undefined ||
    candidate.iconName === null ||
    typeof candidate.iconName === 'string'
  /** Spec 281 T8b: ausentes são a API anterior; presentes, só no vocabulário — valor estranho não liga o pedido. */
  const hasKnownContactFields =
    (candidate.asksClientContact === undefined ||
      typeof candidate.asksClientContact === 'boolean') &&
    (candidate.asksNewDueDate === undefined || typeof candidate.asksNewDueDate === 'boolean') &&
    (candidate.clientChannel === undefined ||
      (CLIENT_CHANNEL_VALUES as readonly unknown[]).includes(candidate.clientChannel))
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.name === 'string' &&
    hasKnownMode &&
    hasKnownMinWait &&
    hasKnownFlow &&
    hasKnownStopKind &&
    hasKnownDeclaredAmountScope &&
    hasKnownNewFields &&
    hasKnownIconName &&
    hasKnownContactFields &&
    hasKnownPhotoSlots &&
    hasValidContractorReplyFields(value as Readonly<Record<string, unknown>>)
  )
}

/**
 * Spec 157 (RF5): falha de rede/servidor e lista vazia de verdade são fatos diferentes — a
 * primeira é "não sabemos", a segunda é "a empresa não cadastrou". `loading` só existe do lado da
 * tela, antes da primeira resposta; o cliente HTTP nunca a devolve.
 */
export type DriverOccurrenceTypesResult =
  | Readonly<{ status: 'failed' }>
  | Readonly<{ status: 'loaded'; types: readonly DriverOccurrenceType[] }>

export type DriverOccurrenceTypesState =
  | Readonly<{ status: 'loading' }>
  | DriverOccurrenceTypesResult
