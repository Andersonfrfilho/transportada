/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.2: os intents que nomeiam uma nota (situação, canhoto, ocorrências da nota). Todos partem da mesma busca
 * por número no recorte inteiro; o que ela não acha — nota inexistente **ou** de outro contratante — responde o mesmo
 * `note_not_found`, e nenhuma outra consulta roda. As consultas seguintes só recebem ids que essa busca devolveu.
 */
import type { ContractorDelivery } from '../contractor-portal.types.js'
import type { AssistantNoteReference } from '../../domain/assistant/assistant.types.js'
import { toContractorDeliveryStage } from '../../domain/contractor-whatsapp-query.policy.js'
import type {
  ContractorAssistantCard,
  ContractorAssistantDataPort,
  ContractorAssistantScopeParams,
} from './contractor-assistant.types.js'

const NOTE_NOT_FOUND: readonly ContractorAssistantCard[] = [{ type: 'note_not_found' }]

type NoteAnswerParams = ContractorAssistantScopeParams & {
  readonly data: ContractorAssistantDataPort
  readonly note: AssistantNoteReference
}

function toNoteCard(delivery: ContractorDelivery) {
  return {
    accessKey: delivery.accessKey,
    action: 'open-delivery',
    number: delivery.number,
    series: delivery.series,
  } as const
}

export function toDeliveryCard(delivery: ContractorDelivery): ContractorAssistantCard {
  return {
    ...toNoteCard(delivery),
    deliveredAt: delivery.deliveredAt,
    estimatedArrivalAt: delivery.estimatedArrivalAt,
    stage: toContractorDeliveryStage(delivery),
    type: 'delivery',
  }
}

async function findNotes({ context, data, note, scope }: NoteAnswerParams) {
  return data.findDeliveriesByNumber({ context, note, scope })
}

export async function answerNoteStatus(
  params: NoteAnswerParams,
): Promise<readonly ContractorAssistantCard[]> {
  const deliveries = await findNotes(params)
  return deliveries.length === 0 ? NOTE_NOT_FOUND : deliveries.map(toDeliveryCard)
}

export async function answerNoteProof(
  params: NoteAnswerParams,
): Promise<readonly ContractorAssistantCard[]> {
  const deliveries = await findNotes(params)
  if (deliveries.length === 0) return NOTE_NOT_FOUND
  const proofs = await params.data.listNoteProofs({
    context: params.context,
    documentIds: deliveries.map((delivery) => delivery.documentId),
  })
  return deliveries.map((delivery) => {
    const own = proofs.filter((proof) => proof.nfeDocumentId === delivery.documentId)
    return {
      ...toNoteCard(delivery),
      hasThumbnail: own.some((proof) => proof.thumbnail !== null),
      proofs: own.length,
      type: 'note_proofs',
    }
  })
}

/** Só tipo, abertura e se já foi decidida: o texto do motorista e os itens ficam na tela da ocorrência. */
export async function answerNoteOccurrences(
  params: NoteAnswerParams,
): Promise<readonly ContractorAssistantCard[]> {
  const deliveries = await findNotes(params)
  if (deliveries.length === 0) return NOTE_NOT_FOUND
  const occurrences = await params.data.listNoteOccurrences({
    context: params.context,
    documentIds: deliveries.map((delivery) => delivery.documentId),
    scope: params.scope,
  })
  return deliveries.map((delivery) => ({
    ...toNoteCard(delivery),
    occurrences: occurrences
      .filter((occurrence) => occurrence.nfeAccessKey === delivery.accessKey)
      .map((occurrence) => ({
        decided: occurrence.decidedAt !== null,
        openedAt: occurrence.openedAt,
        typeName: occurrence.occurrenceTypeName,
      })),
    type: 'note_occurrences',
  }))
}
