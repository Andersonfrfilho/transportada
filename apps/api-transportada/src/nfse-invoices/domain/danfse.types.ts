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
  /** Município emitente (`xLocEmi`) e identificação da DPS que originou a nota. */
  readonly municipality: string
  /** Número nacional da NFS-e (`nDFSe`). */
  readonly nationalNumber: string
  readonly dps: { readonly issuedAt: string; readonly number: string; readonly series: string }
  /** Grupo IBS/CBS, só quando o XML autorizado o traz. */
  readonly ibscbs?: {
    readonly calculationBase: string
    readonly cbs: { readonly amount: string; readonly effectiveRate: string; readonly rate: string }
    readonly classification: string
    readonly cst: string
    readonly ibs: { readonly total: string }
    readonly ibsMunicipal: {
      readonly amount: string
      readonly effectiveRate: string
      readonly rate: string
    }
    readonly ibsState: {
      readonly amount: string
      readonly effectiveRate: string
      readonly rate: string
    }
    readonly operationIndicator: string
  }
  readonly emitter: {
    readonly address: string
    readonly contact: string
    readonly municipalRegistration: string
    readonly name: string
    /** Regime do Simples Nacional na competência, já por extenso. */
    readonly regime: string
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
    readonly incidenceMunicipality: string
    readonly municipality: string
    readonly nationalTaxationCode: string
    readonly nationalTaxationName: string
    readonly nbs: string
    readonly specialRegime: string
    readonly taxationType: string
    readonly withheld: boolean
  }
  readonly taker: { readonly name: string; readonly taxId: string }
}
