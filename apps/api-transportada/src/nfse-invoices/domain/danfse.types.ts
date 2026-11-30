/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */

/** O que a folha do DANFSe imprime, lido do XML autorizado — valores sempre em texto decimal. */
export type DanfseDocument = {
  readonly accessKey: string
  readonly amounts: {
    /** Carga tributária aproximada do Simples Nacional (`pTotTribSN`), em %. */
    readonly approximateTaxRate: string
    readonly calculationBase: string
    readonly issqn: string
    readonly issqnRate: string
    readonly net: string
    readonly service: string
  }
  readonly competence: string
  readonly emitter: {
    readonly address: string
    readonly municipalRegistration: string
    readonly name: string
    readonly taxId: string
  }
  /** `homologation` é a produção restrita do Sistema Nacional: sem valor fiscal. */
  readonly environment: 'homologation' | 'production'
  readonly issuedAt: string
  readonly number: string
  /** Prestador do Simples Nacional: o XML não traz base de cálculo, alíquota nem ISS separados. */
  readonly simplesNational: boolean
  readonly service: {
    readonly description: string
    readonly municipality: string
    readonly nationalTaxationCode: string
    readonly withheld: boolean
  }
  readonly taker: { readonly name: string; readonly taxId: string }
}
