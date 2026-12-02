/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { DocumentOutputClassification } from '../../cte-profiles/domain/document-output.policy.js'
import type { CorrectionLetterBadge } from '../../nfe-correction-letters/domain/nfe-correction-letter.types.js'
import type { CompanyContext } from '../../identity/domain/tenant-context.js'

export type NfeDocumentSummary = {
  readonly accessKey: string
  readonly correctionLetter: CorrectionLetterBadge | null
  readonly cteBlockReason: string | null
  /** Para qual documento fiscal a nota vai, pelo perfil que a rege (spec 144 D3). */
  readonly documentOutput: DocumentOutputClassification
  /** Bloqueio da NFS-e, que não conhece peso. Nulo aqui e preenchido acima é o caso da spec 067. */
  readonly nfseBlockReason: string | null
  readonly emitterAddress: string | null
  readonly emitterCity: string | null
  readonly emitterCityCode: string | null
  readonly emitterName: string
  readonly emitterState: string | null
  readonly emitterTaxId: string | null
  readonly id: string
  readonly issuedAt: string
  /** A última gravação da linha em `nfe_documents` — a chave que abre a listagem. */
  readonly updatedAt: string
  readonly nfseInvoiceId: string | null
  readonly nfseInvoiceNumber: string | null
  readonly number: string
  readonly recipientAddress: string | null
  /**
   * O CEP do destinatário. Ele já estava em `nfe_addresses` e não saía na listagem — quem monta a
   * viagem lê o endereço para conferir a parada, e sem o CEP duas ruas homônimas em bairros
   * diferentes são a mesma linha na tela.
   */
  readonly recipientPostalCode: string | null
  /**
   * O telefone do destinatário, **como o emitente o escreveu** — o `<fone>` de `<enderDest>`, que a
   * importação já guardava em `nfe_addresses` e a listagem não publicava. Quem monta a viagem liga
   * para o cliente antes de o caminhão sair; sem este campo o número existia no banco e não havia
   * caminho até a tela.
   *
   * ⚠️ Ele é do **destinatário**, não do destino físico: é um "quem", e a linha divisória da
   * spec 073 mantém "quem" no destinatário mesmo quando `<entrega>` manda no lugar da parada.
   */
  readonly recipientPhone: string | null
  /**
   * O peso bruto da carga da nota, e **de onde ele veio**. O valor já era resolvido aqui dentro por
   * `resolveCargoWeight` — para decidir bloqueio de lote de CT-e — e era jogado fora sem chegar a
   * superfície nenhuma.
   *
   * ⚠️ Os dois campos andam **juntos, sempre**: `estimated` é `quantidade de volumes × peso padrão
   * da empresa`, um palpite, e imprimir o número sem a origem é o modo de falha que a ADR-0044 §1
   * descreve para a coordenada — número plausível, sem aviso. Ausência é `null` nos dois, nunca
   * zero: zero declararia que a carga não pesa nada.
   */
  /**
   * O frete previsto pela parametrização vigente, e o nome da regra que o produziu. ⚠️ É previsão,
   * não receita realizada: a realizada vem do CT-e emitido. Ambos `null` quando nenhuma regra casa
   * — e também quando **duas** casam igualmente bem, porque escolher uma calado esconderia a
   * configuração ambígua em vez de mostrá-la.
   */
  readonly freightAmount: string | null
  readonly freightRuleName: string | null
  /** Spec 321 (emenda): a nota não entregue tem canhoto retido aberto; pode entrar noutra viagem. */
  readonly canhotoRetained: boolean
  readonly cargoGrossWeight: string | null
  readonly cargoWeightSource: 'estimated' | 'xml' | null
  readonly recipientAddressNumber: string | null
  /**
   * Onde a carga para, quando a cascata já resolveu o endereço (ADR-0044 §3). A precisão vem junto
   * e é obrigatória em qualquer tela que use a coordenada: `city` é centroide de município, palpite
   * de quilômetros, e a ADR-0044 §5 manda marcá-la em vez de deixá-la passar por endereço.
   */
  readonly recipientLatitude: string | null
  readonly recipientLongitude: string | null
  readonly recipientLocationPrecision: string | null
  readonly recipientCity: string | null
  readonly recipientCityCode: string | null
  readonly recipientName: string
  readonly recipientState: string | null
  readonly recipientTaxId: string | null
  readonly series: string
  readonly status: 'authorized' | 'cancelled' | 'denied' | 'unsigned'
  readonly totalAmount: string
  /**
   * Spec 065 D4b: a viagem em que a nota saiu. **Sinal, não bloqueio** — nota que rodou é
   * justamente a que deve entrar no lote, e nenhum bloqueio lê estes dois campos.
   */
  readonly tripId: string | null
  readonly tripStatus: string | null
  readonly variant: 'complete' | 'summary' | 'event'
}

export type NfeDocumentDetail = NfeDocumentSummary

export type NfeDocumentPage = {
  readonly items: readonly NfeDocumentSummary[]
  readonly nextCursor: string | null
}

export type DownloadNfeDocumentXmlResult = {
  readonly accessKey: string
  readonly content: Uint8Array | ReadableStream<Uint8Array>
  readonly contentType: string
  readonly fileName: string
}

export type NfeDocumentEligibility = {
  readonly authorizedDocument: boolean
  readonly companyRelated: boolean
  readonly decision: 'PENDING_FREIGHT_AND_CTE_RULES'
  readonly hasOriginalXml: boolean
}

export type NfeDocumentRepositoryPort = {
  downloadXml(input: {
    readonly context: CompanyContext
    readonly documentId: string
  }): Promise<DownloadNfeDocumentXmlResult>
  get(input: {
    readonly context: CompanyContext
    readonly documentId: string
  }): Promise<NfeDocumentDetail>
  getEligibility(input: {
    readonly context: CompanyContext
    readonly documentId: string
  }): Promise<NfeDocumentEligibility>
  list(input: {
    readonly context: CompanyContext
    readonly cursor: string | null
    readonly limit: number
  }): Promise<NfeDocumentPage>
}

/**
 * A classificação da listagem para notas escolhidas por id — a porta que o bot consome (spec 144
 * D3). Nota de outra empresa ou inexistente fica fora do mapa, sem erro.
 */
/**
 * `companyId`, não `CompanyContext`: a classificação nunca lê permissão, papel ou membership — só o
 * tenant. Exigir o contexto inteiro obrigaria todo consumidor interno (como a prontidão fiscal da
 * viagem, que só tem `companyId`) a fabricar um contexto de mentira para chamar a porta.
 */
export type NfeDocumentOutputClassifierPort = {
  classifyDocumentOutputs(input: {
    readonly companyId: string
    readonly documentIds: readonly string[]
  }): Promise<ReadonlyMap<string, DocumentOutputClassification>>
  /**
   * A mesma classificação, com o que a prévia do bot congela ao lado dela (spec 144 D5): o perfil que
   * rege a nota, a versão dele, o tomador que ele escolhe e o frete que a listagem prevê. Tudo sai do
   * **mesmo** `mapSummary` da página — uma segunda conta discordaria da tela.
   */
  describeDocumentOutputs(input: {
    readonly companyId: string
    readonly documentIds: readonly string[]
  }): Promise<ReadonlyMap<string, DocumentOutputDescription>>
}

export type DocumentOutputDescription = {
  readonly classification: DocumentOutputClassification
  /** A previsão da listagem (`freightAmount`); nula quando nenhuma regra, ou duas, casam. */
  readonly freightAmount: string | null
  readonly number: string
  /** Nulo quando nenhum perfil rege a nota (`no_profile`). */
  readonly profile: {
    readonly id: string
    /** CNPJ do remetente (`taker = 0`) ou do destinatário (`3`); nulo nos tomadores que o CT-e não emite. */
    readonly takerTaxId: string | null
    readonly version: string
  } | null
}
