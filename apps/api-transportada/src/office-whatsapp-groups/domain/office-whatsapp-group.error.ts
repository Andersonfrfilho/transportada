/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { ApiError } from '../../shared/api.error.js'

/** Spec 355 D2: o grupo já é a identidade de um motorista, de uma contratante ou de outro grupo do escritório. */
export class OfficeWhatsappGroupTakenError extends ApiError {
  public readonly owner: 'contractor' | 'driver' | 'office'

  public constructor(owner: 'contractor' | 'driver' | 'office') {
    super({
      code: 'OFFICE_WHATSAPP_GROUP_TAKEN',
      details: [
        {
          field: 'groupJid',
          message:
            owner === 'driver'
              ? 'already linked to a driver'
              : owner === 'office'
                ? 'already linked to the office group'
                : 'already linked to a contractor',
        },
      ],
      message: 'This WhatsApp group already has an owner',
      status: 409,
    })
    this.owner = owner
  }
}

/** Spec 355 D2: o responsável por procuração precisa ser membro ativo da empresa com `cte.manage` e `cte.submit`. */
export class OfficeWhatsappGroupResponsibleInvalidError extends ApiError {
  public constructor() {
    super({
      code: 'OFFICE_GROUP_RESPONSIBLE_INVALID',
      message: 'The responsible user must be an active member with cte.manage and cte.submit',
      status: 422,
    })
  }
}

export class OfficeWhatsappGroupNotFoundError extends ApiError {
  public constructor() {
    super({
      code: 'OFFICE_WHATSAPP_GROUP_NOT_FOUND',
      message: 'Office WhatsApp group not found',
      status: 404,
    })
  }
}
