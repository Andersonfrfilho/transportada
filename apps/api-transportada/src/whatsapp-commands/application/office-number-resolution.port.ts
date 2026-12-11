/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.4 — número digitado no grupo do escritório → nota da empresa. O documento do emitente nunca sai daqui:
 * circula a chave opaca (`buildEmitterKey`) e os 4 últimos dígitos, para o bot mostrar sem expor CNPJ/CPF.
 */

/** Emitente de um dos números do comando; `index` parte de 1 e a ordem é por documento, sempre a mesma. */
export type OfficeEmitterOption = Readonly<{
  emitterKey: string
  index: number
  name: string
  taxIdLast4: string
}>

/** Uma nota pendente que o número pode ser — emitente e série para o bot perguntar qual. */
export type OfficeNumberCandidate = Readonly<{
  documentId: string
  emitterIndex: number
  emitterKey: string
  emitterName: string
  series: string
  taxIdLast4: string
}>

export type OfficeNumberResolutionInput = Readonly<{
  companyId: string
  /** Vale para o comando inteiro; filtra antes de decidir a ambiguidade. */
  emitterIndex?: number
  numbers: readonly number[]
  /** Vale para o comando inteiro; filtra antes de decidir a ambiguidade. */
  series?: string
}>

export type OfficeNumberResolution = Readonly<{
  /** Só pendentes (autorizada, sem CT-e nem NFS-e ativos) com mais de uma candidata: nota já emitida não conta. */
  ambiguous: readonly Readonly<{ candidates: readonly OfficeNumberCandidate[]; number: number }>[]
  /** Existe nota autorizada com o número, mas todas já têm CT-e (ou NFS-e) em andamento ou autorizado. */
  alreadyIssued: readonly number[]
  emitters: readonly OfficeEmitterOption[]
  notFound: readonly number[]
  resolved: readonly Readonly<{ candidate: OfficeNumberCandidate; number: number }>[]
}>

export type OfficeNumberResolutionRepositoryPort = Readonly<{
  /** Lança `OfficeEmitterIndexOutOfRangeError` se `emitterIndex` não existe na lista de emitentes. */
  resolveNumbers(input: OfficeNumberResolutionInput): Promise<OfficeNumberResolution>
}>
