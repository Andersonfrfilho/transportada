/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { ApiError } from '../../shared/api.error.js'

/** Spec 355: nenhuma das tentativas achou código curto livre. Sem dado do pedido na mensagem. */
export class OfficeShortCodeExhaustedError extends ApiError {
  public constructor() {
    super({
      code: 'OFFICE_SHORT_CODE_EXHAUSTED',
      message: 'No free short code was found for the office group request',
      status: 503,
    })
  }
}
