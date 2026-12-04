/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { ApiError } from '../../shared/api.error.js'

/**
 * ADR-0050 §2: a conta com o papel existe, mas nenhum documento foi amarrado a ela. É 403 e não 404:
 * o recurso existe — o que falta é o vínculo, e quem o cria é a transportadora.
 *
 * A alternativa, devolver lista vazia, faria o portal parecer funcionando e a pessoa concluir que
 * não tem entrega nenhuma. Configuração pela metade tem de doer no dia em que é feita.
 */
export class ContractorNotBoundError extends ApiError {
  public constructor() {
    super({
      code: 'CONTRACTOR_NOT_BOUND',
      message: 'This account is not bound to any contractor document',
      status: 403,
    })
  }
}

/**
 * Spec 348 D21: a conta está amarrada, mas nenhum cliente dela foi autorizado pelo escritório a
 * conversar e tratar ocorrências pelo portal. É 403 e não 404: a contratante vê a ocorrência na lista
 * (`deliveries.track`), então esconder a existência não protege nada — o que falta é a autorização,
 * e quem a dá é a transportadora. A tela já esconde o botão; esta é a recusa de quem chamou a API direto.
 */
export class ContractorConversationNotAuthorizedError extends ApiError {
  public constructor() {
    super({
      code: 'CONTRACTOR_CONVERSATION_NOT_AUTHORIZED',
      message: 'This account is not authorized to converse or decide occurrences on the portal',
      status: 403,
    })
  }
}

/**
 * Spec 354 RF-B6: nenhum cliente da conta tem "Mostrar Coletas no portal" ligado. É 403 e não 404: a rota existe e a
 * conta está amarrada — o que falta é a transportadora ligar a chave. A tela já esconde a aba; esta é a recusa de
 * quem chamou a API direto.
 */
export class ContractorPickupsNotEnabledError extends ApiError {
  public constructor() {
    super({
      code: 'CONTRACTOR_PICKUPS_NOT_ENABLED',
      message: 'Pickups are not enabled on the portal for this account',
      status: 403,
    })
  }
}

/**
 * ADR-0050 §2: o vínculo é do papel `contractor`. Amarrar a conta de um operador a um contratante
 * não daria acesso nenhum — `deliveries.track` não está no papel dele —, e é justamente isso que faz
 * o erro valer a pena: quem tentou acreditaria ter concedido acesso, e ninguém descobriria até o
 * cliente ligar dizendo que não entra.
 */
export class ContractorPortalRoleRequiredError extends ApiError {
  public constructor() {
    super({
      code: 'CONTRACTOR_PORTAL_ROLE_REQUIRED',
      details: [{ field: 'membershipId', message: 'contractor' }],
      message: 'Only a membership with the contractor role can be bound',
      status: 409,
    })
  }
}

/** Vínculo que não existe nesta empresa responde como vínculo que nunca existiu. */
export class ContractorPortalBindingNotFoundError extends ApiError {
  public constructor() {
    super({
      code: 'CONTRACTOR_PORTAL_BINDING_NOT_FOUND',
      message: 'Portal binding was not found',
      status: 404,
    })
  }
}

/**
 * Chave que não é de nota dele, nota que não existe e nota que ainda não entrou em viagem respondem
 * igual: distinguir "não é sua" de "não existe" já é informação, e é a informação que transforma o
 * portal em oráculo de chave de acesso.
 */
export class ContractorDeliveryNotFoundError extends ApiError {
  public constructor() {
    super({
      code: 'CONTRACTOR_DELIVERY_NOT_FOUND',
      message: 'Delivery was not found',
      status: 404,
    })
  }
}

/** Lote de outro contratante responde como lote inexistente: existir já é informação. */
export class ContractorBatchNotFoundError extends ApiError {
  public constructor() {
    super({
      code: 'EXTRA_CHARGE_BATCH_NOT_FOUND',
      message: 'Extra charge batch was not found',
      status: 404,
    })
  }
}

/**
 * Spec 164 T9/T10 (correção 3 do `architect`): ocorrência de outra empresa, ocorrência que não é do
 * contratante, e ocorrência com tratativa em análise interna (`recorded`/`under_review`/
 * `returned_to_warehouse`) respondem **byte a byte igual** — 409 "transição não permitida" já
 * contaria que a ocorrência existe e está em análise, o que é a mesma classe de vazamento que
 * `ContractorDeliveryNotFoundError` evita para a entrega.
 */
export class ContractorOccurrenceNotFoundError extends ApiError {
  public constructor() {
    super({
      code: 'OCCURRENCE_CASE_NOT_FOUND',
      message: 'Occurrence was not found',
      status: 404,
    })
  }
}

/**
 * Spec 348 D23 (CA08): a nota existe e é da contratante, mas passou da janela da alteração de
 * endereço. `409` com o motivo da lista fechada em `details`, para a tela dizer por quê.
 */
export class ContractorAddressChangeNotAllowedError extends ApiError {
  public constructor(reason: string) {
    super({
      code: 'ADDRESS_CHANGE_NOT_ALLOWED',
      details: [{ field: 'reason', message: reason }],
      message: 'The delivery address can no longer be changed',
      status: 409,
    })
  }
}

/** Spec 348 D23: um pedido aberto por nota; o segundo, enquanto o escritório não decide, é `409`. */
export class ContractorAddressChangeAlreadyPendingError extends ApiError {
  public constructor() {
    super({
      code: 'ADDRESS_CHANGE_ALREADY_PENDING',
      message: 'There is already a pending address change request for this delivery',
      status: 409,
    })
  }
}

/** Pedido de outra empresa responde como pedido que não existe. */
export class ContractorAddressChangeRequestNotFoundError extends ApiError {
  public constructor() {
    super({
      code: 'ADDRESS_CHANGE_REQUEST_NOT_FOUND',
      message: 'Address change request was not found',
      status: 404,
    })
  }
}

/** O escritório já confirmou ou recusou: decidir de novo não é idempotente, porque muda a parada. */
export class ContractorAddressChangeAlreadyDecidedError extends ApiError {
  public constructor() {
    super({
      code: 'ADDRESS_CHANGE_ALREADY_DECIDED',
      message: 'This address change request was already decided',
      status: 409,
    })
  }
}

/**
 * Confirmar é aplicar o desvio de endereço na viagem (ADR-0043 §3), e a nota ainda "Recebida" não tem
 * viagem: o pedido espera aberto até a nota entrar numa, ou o escritório recusa.
 */
export class ContractorAddressChangeNotInTripError extends ApiError {
  public constructor() {
    super({
      code: 'ADDRESS_CHANGE_NOT_IN_TRIP',
      message: 'The delivery is not in a trip yet; confirm after linking it',
      status: 409,
    })
  }
}

/**
 * O período escolhido não tem comprovante visível: a tela avisa em vez de baixar um PDF vazio. Não
 * revela nada que a lista do mesmo período já não mostre.
 */
/** Um PDF por pessoa de cada vez: clicar de novo não dispara outra montagem em paralelo. */
export class ContractorProofPdfBusyError extends ApiError {
  public constructor() {
    super({
      code: 'CONTRACTOR_PROOF_PDF_BUSY',
      message: 'A proof PDF is already being generated for this user',
      status: 429,
    })
  }
}

export class ContractorDeliveryProofsEmptyError extends ApiError {
  public constructor() {
    super({
      code: 'CONTRACTOR_DELIVERY_PROOFS_EMPTY',
      message: 'No delivery proof in the requested period',
      status: 404,
    })
  }
}

/** O PDF passou do teto de comprovantes: o cliente escolhe um período menor ou filtra as notas. */
export class ContractorProofExportTooLargeError extends ApiError {
  public constructor() {
    super({
      code: 'CONTRACTOR_PROOF_EXPORT_TOO_LARGE',
      message: 'Too many delivery proofs for a single PDF',
      status: 422,
    })
  }
}

/** O usuário já tem pedidos de PDF demais em andamento: espera um terminar (429 com código estável). */
export class ContractorProofExportInFlightLimitError extends ApiError {
  public constructor() {
    super({
      code: 'CONTRACTOR_PROOF_EXPORT_TOO_MANY_IN_FLIGHT',
      message: 'Too many proof exports in progress',
      status: 429,
    })
  }
}

/** Pedido de outro usuário, de outra empresa, de recorte que mudou ou que ainda não está pronto: todos respondem igual. */
export class PortalProofExportNotFoundError extends ApiError {
  public constructor() {
    super({
      code: 'PORTAL_PROOF_EXPORT_NOT_FOUND',
      message: 'Proof export was not found',
      status: 404,
    })
  }
}
