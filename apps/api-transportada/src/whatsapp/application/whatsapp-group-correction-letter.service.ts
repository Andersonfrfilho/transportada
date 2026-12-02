/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 350 D5/D6: **"Carta de correção" no menu do grupo.** O motorista escolhe, entre as notas da viagem atual que têm
 * carta de correção, a que quer; o bot manda no mesmo chat o PDF e, em seguida, o XML da carta vigente (maior
 * sequência, D1). Uma nota só pula a escolha. Carta que não monta (XML sumido do bucket, ilegível) não envia nada.
 *
 * Passo (com o prefixo `cce.` no roteador do grupo): `choose`. Expiração: 10 minutos desde o pedido, como a 349.
 * Log só com ids; nunca o XML nem o número do chat.
 */
import { normalizeDriverCommandText } from '../../whatsapp-commands/domain/whatsapp-driver-command.policy.js'
import { STOP_LIST_VISIBLE_LIMIT } from '../../whatsapp-commands/domain/whatsapp-message-format.policy.js'
import {
  GROUP_CORRECTION_LETTER_EXPIRY_MS,
  GROUP_CORRECTION_LETTER_MIME_TYPE,
  GROUP_CORRECTION_LETTER_PATTERN,
  GROUP_CORRECTION_LETTER_STEP,
  GROUP_CORRECTION_LETTER_TEXT,
} from './whatsapp-group-correction-letter.constant.js'
import type { GroupFlowOutcome, GroupFlowTurn } from './whatsapp-group-request.port.js'

/** Uma nota viva da viagem atual do motorista com carta de correção; `sequence` é a da carta vigente. */
export type GroupCorrectionLetterDocument = {
  readonly documentId: string
  readonly documentNumber: string
  readonly sequence: number
  readonly series: string
}

export type GroupCorrectionLetterFile = {
  readonly bytes: Uint8Array
  readonly fileName: string
}

export type GroupCorrectionLetterPorts = {
  readonly clock?: () => Date
  /** As notas vivas da viagem atual do motorista que têm carta de correção. */
  listDocuments(input: {
    readonly companyId: string
    readonly driverId: string
  }): Promise<readonly GroupCorrectionLetterDocument[]>
  /** O PDF e o XML da carta vigente; `null` quando a carta não monta (D6). */
  readFiles(input: {
    readonly companyId: string
    readonly documentId: string
    readonly driverId: string
  }): Promise<null | {
    readonly pdf: GroupCorrectionLetterFile
    readonly xml: GroupCorrectionLetterFile
  }>
  /** Envia ao chat do pedido; `false` quando o Evolution não levou. */
  sendDocument(input: {
    readonly bytes: Uint8Array
    readonly caption: string
    readonly companyId: string
    readonly fileName: string
    readonly groupJid: string
    readonly mimeType: string
  }): Promise<boolean>
}

type CorrectionLetterState = {
  readonly askedAt: string
  readonly documents: readonly GroupCorrectionLetterDocument[]
}

export function interpretGroupCorrectionLetter(text: string): boolean {
  return GROUP_CORRECTION_LETTER_PATTERN.test(normalizeDriverCommandText(text))
}

function readState(turn: GroupFlowTurn): CorrectionLetterState | undefined {
  const value = (turn.request.state as { readonly correctionLetter?: unknown }).correctionLetter
  if (typeof value !== 'object' || value === null) return undefined
  const state = value as Partial<CorrectionLetterState>
  return typeof state.askedAt === 'string' && Array.isArray(state.documents)
    ? (state as CorrectionLetterState)
    : undefined
}

const sameNumber = (left: string, right: string) =>
  left.replace(/\D/gu, '').replace(/^0+/u, '') === right.replace(/\D/gu, '').replace(/^0+/u, '')

function pickDocument(
  documents: readonly GroupCorrectionLetterDocument[],
  text: string,
): GroupCorrectionLetterDocument | undefined {
  const normalized = normalizeDriverCommandText(text)
  if (/^\d{1,2}$/u.test(normalized)) {
    const index = Number(normalized)
    if (index >= 1 && index <= Math.min(documents.length, STOP_LIST_VISIBLE_LIMIT)) {
      return documents[index - 1]
    }
  }
  const typed = normalized.match(/\b\d{3,}\b/u)?.[0]
  return typed === undefined
    ? undefined
    : documents.find((candidate) => sameNumber(candidate.documentNumber, typed))
}

export function createGroupCorrectionLetterFlow(ports: GroupCorrectionLetterPorts) {
  const now = () => ports.clock?.() ?? new Date()
  const done = (reply: string): GroupFlowOutcome => ({ kind: 'done', replies: [reply] })

  async function sendLetter(
    turn: GroupFlowTurn,
    document: GroupCorrectionLetterDocument,
  ): Promise<GroupFlowOutcome> {
    const { companyId, driverId, groupJid } = turn.request
    const files = await ports.readFiles({ companyId, documentId: document.documentId, driverId })
    if (files === null)
      return done(GROUP_CORRECTION_LETTER_TEXT.notReadable(document.documentNumber))
    const caption = GROUP_CORRECTION_LETTER_TEXT.caption(document)
    const outgoing = [
      { file: files.pdf, mimeType: GROUP_CORRECTION_LETTER_MIME_TYPE.pdf },
      { file: files.xml, mimeType: GROUP_CORRECTION_LETTER_MIME_TYPE.xml },
    ]
    for (const { file, mimeType } of outgoing) {
      // Em ordem: o PDF chega antes do XML.
      const sent = await ports.sendDocument({
        bytes: file.bytes,
        caption,
        companyId,
        fileName: file.fileName,
        groupJid,
        mimeType,
      })
      if (!sent) return done(GROUP_CORRECTION_LETTER_TEXT.failed(document.documentNumber))
    }
    return { kind: 'done', replies: [], withoutFarewell: true }
  }

  return {
    interpret: interpretGroupCorrectionLetter,

    /** A opção do menu: lista as notas com carta; uma só vai direto ao envio. */
    async begin(turn: GroupFlowTurn): Promise<GroupFlowOutcome> {
      const documents = await ports.listDocuments({
        companyId: turn.request.companyId,
        driverId: turn.request.driverId,
      })
      const [single] = documents
      if (single === undefined) return done(GROUP_CORRECTION_LETTER_TEXT.noLetters)
      if (documents.length === 1) return sendLetter(turn, single)
      const visible = documents.slice(0, STOP_LIST_VISIBLE_LIMIT)
      return {
        kind: 'continue',
        replies: [
          GROUP_CORRECTION_LETTER_TEXT.askDocument(visible, documents.length - visible.length),
        ],
        state: { correctionLetter: { askedAt: now().toISOString(), documents } },
        step: GROUP_CORRECTION_LETTER_STEP.choose,
      }
    },

    async answer(turn: GroupFlowTurn): Promise<GroupFlowOutcome> {
      const state = readState(turn)
      if (state === undefined) return done(GROUP_CORRECTION_LETTER_TEXT.expired)
      if (now().getTime() - new Date(state.askedAt).getTime() > GROUP_CORRECTION_LETTER_EXPIRY_MS) {
        return done(GROUP_CORRECTION_LETTER_TEXT.expired)
      }
      if (turn.request.step !== GROUP_CORRECTION_LETTER_STEP.choose) {
        return done(GROUP_CORRECTION_LETTER_TEXT.expired)
      }
      const document = pickDocument(state.documents, turn.text)
      if (document === undefined) {
        const visible = state.documents.slice(0, STOP_LIST_VISIBLE_LIMIT)
        return {
          kind: 'not_understood',
          prompt: GROUP_CORRECTION_LETTER_TEXT.askDocument(
            visible,
            state.documents.length - visible.length,
          ),
          reason: GROUP_CORRECTION_LETTER_TEXT.notUnderstoodReason,
        }
      }
      return sendLetter(turn, document)
    },
  }
}

export type GroupCorrectionLetterFlow = ReturnType<typeof createGroupCorrectionLetterFlow>
