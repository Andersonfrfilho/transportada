/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { ApiError } from '../../shared/api.error.js'

/** Spec 355 D-d: o índice de emitente do comando não existe na lista dos emitentes dos números digitados. */
export class OfficeEmitterIndexOutOfRangeError extends ApiError {
  public readonly reason = 'emitter_index_out_of_range'

  public constructor(public readonly emitterCount: number) {
    super({
      code: 'OFFICE_EMITTER_INDEX_OUT_OF_RANGE',
      details: [{ field: 'emitterIndex', message: 'is outside the emitter list of this command' }],
      message: 'The emitter index is outside the list of emitters for these numbers',
      status: 422,
    })
  }
}
