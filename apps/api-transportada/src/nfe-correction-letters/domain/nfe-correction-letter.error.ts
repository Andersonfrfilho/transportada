/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { ApiError } from '../../shared/api.error.js'

/** Sem carta, XML sumido do bucket ou ilegível: a mesma resposta, e nunca um arquivo vazio. */
export class NfeCorrectionLetterNotFoundError extends ApiError {
  public constructor() {
    super({
      code: 'NFE_CORRECTION_LETTER_NOT_FOUND',
      message: 'Correction letter was not found',
      status: 404,
    })
  }
}

/** A mensagem cita só o nome do elemento: conteúdo de XML fiscal nunca sai na resposta. */
export class NfeCorrectionLetterXmlInvalidError extends ApiError {
  public constructor(detail: string) {
    super({
      code: 'NFE_CORRECTION_LETTER_XML_INVALID',
      message: `Correction letter XML cannot be rendered: ${detail}`,
      status: 422,
    })
  }
}
