/* Copyright (c) 2026 Ada Technology. MIT License. */
export const INVOICES_IMPORT = 'invoices.import'
export const INVOICES_READ = 'invoices.read'
export const SYNTHETIC_ACCESS_TOKEN = 'synthetic-access-token'
export const SYNTHETIC_CURSOR =
  'WyIyMDI2LTA3LTIyVDEyOjAwOjAwLjAwMFoiLCIwMThmNmE0NS0yZDlkLTdlNjAtYmI0Mi01YjFhNGM0ZDNlOTEiXQ'
export const SYNTHETIC_IDEMPOTENCY_KEY = 'nfe-workspace-contract-key-0001'

export type NfeImportSummaryContract = Readonly<{
  correlationId: string
  createdAt: string
  duplicatedCount: number
  failedCount: number
  id: string
  idempotencyKey: string
  importedCount: number
  invalidCount: number
  processedCount: number
  receivedCount: number
  receivedFrom?: null | string
  receivedVia?: 'email' | 'screen' | 'whatsapp'
  rejectedCount: number
  source: 'access_key' | 'distribution' | 'upload'
  status:
    | 'cancelled'
    | 'completed'
    | 'failed'
    | 'partially_processed'
    | 'pending'
    | 'processing'
    | 'queued'
  terminalError: null | Readonly<{
    code: string
    message: string
  }>
  updatedAt: string
  version: string
}>

export type NfeImportListPageContract = Readonly<{
  items: readonly NfeImportSummaryContract[]
  nextCursor: null | string
}>

export type ScheduledDistributionStatusContract = Readonly<{
  certificateExpiresAt: string | null
  eligible: boolean
  enabled: boolean
  ineligibilityReason: string | null
  lastAutomationImport: Readonly<{
    finishedAt: string | null
    receivedCount: number
    startedAt: string
    status: string
  }> | null
  nextAllowedAt: string | null
  nextScheduledRunAt: string | null
}>

export type NfeJobRunSnapshotContract = Readonly<{
  counters: Readonly<Record<string, number>>
  finishedAt: null | string
  origin: 'manual' | 'schedule'
  outcome: null | string
  startedAt: string
}>

export type NfeDistributionStatusContract = Readonly<{
  canPull: boolean
  environment: 'homologation' | 'production'
  lastPulledAt: null | string
  lastRun: NfeJobRunSnapshotContract | null
  maxNsu: string
  nextAllowedAt: null | string
  pullInProgress: boolean
  scheduled: ScheduledDistributionStatusContract
  ultNsu: string
}>

export type NfeDocumentListItemContract = Readonly<{
  accessKey: string
  correctionLetter?: null | Readonly<{ occurredAt: string; sequence: number }>
  cteBlockReason: null | string
  documentOutput?: Readonly<{ nfseProfileId?: string; output: string; reason?: string }>
  nfseBlockReason: null | string
  emitterAddress: null | string
  emitterCity: null | string
  emitterCityCode: null | string
  emitterName: string
  emitterState: null | string
  emitterTaxId: null | string
  id: string
  issuedAt: string
  nfseInvoiceId: null | string
  nfseInvoiceNumber: null | string
  number: string
  recipientAddress: null | string
  recipientCity: null | string
  recipientCityCode: null | string
  /** Spec do mapa da montagem: o CEP do destinatário passou a sair na listagem. */
  recipientPostalCode: null | string
  /** O `<fone>` do destinatário, cru — a máscara é de quem imprime. */
  recipientPhone: null | string
  /** Peso bruto da carga e a origem dele — `estimated` é palpite e a tela precisa dizer isso. */
  /** Frete previsto e a regra que o produziu — ausentes quando nenhuma regra casa, ou duas casam. */
  /** Spec 153 D10: sem `trip.financials` a chave some do corpo — ausente é resposta, não `null`. */
  freightAmount?: null | string
  freightRuleName: null | string
  cargoGrossWeight: null | string
  cargoWeightSource: 'estimated' | 'xml' | null
  recipientAddressNumber: null | string
  /** ADR-0044: onde a nota para, com a precisão junto — `city` é palpite e tem de aparecer marcado. */
  recipientLatitude: null | string
  recipientLongitude: null | string
  recipientLocationPrecision: null | string
  recipientName: string
  recipientState: null | string
  recipientTaxId: null | string
  series: string
  status: 'authorized' | 'cancelled' | 'denied'
  /** Spec 153 D10: sem `trip.financials` a chave some do corpo — ausente é resposta, não malformação. */
  totalAmount?: string
  tripId: null | string
  tripStatus: null | string
  canhotoRetained?: boolean
  updatedAt?: string
  variant: 'complete' | 'event' | 'summary'
}>

export type NfeDocumentListPageContract = Readonly<{
  items: readonly NfeDocumentListItemContract[]
  nextCursor: null | string
}>

export const IMPORT_SUMMARY = {
  correlationId: 'corr-nfe-001',
  createdAt: '2026-07-22T12:00:00.000Z',
  duplicatedCount: 0,
  failedCount: 0,
  id: '018f6a45-2d9d-7e60-bb42-5b1a4c4d3e91',
  idempotencyKey: SYNTHETIC_IDEMPOTENCY_KEY,
  importedCount: 0,
  invalidCount: 0,
  processedCount: 0,
  receivedCount: 2,
  rejectedCount: 0,
  source: 'upload',
  status: 'queued',
  terminalError: null,
  updatedAt: '2026-07-22T12:00:00.000Z',
  version: '1',
} as const satisfies NfeImportSummaryContract

export const API_IMPORT_SUMMARY = {
  correlationId: IMPORT_SUMMARY.correlationId,
  counters: {
    duplicated: String(IMPORT_SUMMARY.duplicatedCount),
    failed: String(IMPORT_SUMMARY.failedCount),
    imported: String(IMPORT_SUMMARY.importedCount),
    invalid: String(IMPORT_SUMMARY.invalidCount),
    processed: String(IMPORT_SUMMARY.processedCount),
    received: String(IMPORT_SUMMARY.receivedCount),
    rejected: String(IMPORT_SUMMARY.rejectedCount),
  },
  createdAt: IMPORT_SUMMARY.createdAt,
  id: IMPORT_SUMMARY.id,
  idempotencyKey: IMPORT_SUMMARY.idempotencyKey,
  source: IMPORT_SUMMARY.source,
  status: IMPORT_SUMMARY.status,
  terminalError: IMPORT_SUMMARY.terminalError,
  updatedAt: IMPORT_SUMMARY.updatedAt,
  version: IMPORT_SUMMARY.version,
} as const

export const RUNNING_IMPORT = {
  ...IMPORT_SUMMARY,
  processedCount: 1,
  status: 'processing',
} as const satisfies NfeImportSummaryContract

export const TERMINAL_IMPORT = {
  ...IMPORT_SUMMARY,
  importedCount: 1,
  processedCount: 2,
  status: 'partially_processed',
} as const satisfies NfeImportSummaryContract

export const IMPORT_LIST_PAGE = {
  items: [IMPORT_SUMMARY],
  nextCursor: SYNTHETIC_CURSOR,
} as const satisfies NfeImportListPageContract

export const SCHEDULED_DISTRIBUTION_STATUS = {
  certificateExpiresAt: '2030-01-01T00:00:00.000Z',
  eligible: true,
  enabled: true,
  ineligibilityReason: null,
  lastAutomationImport: {
    finishedAt: '2026-07-22T04:31:00.000Z',
    receivedCount: 7,
    startedAt: '2026-07-22T04:30:00.000Z',
    status: 'completed',
  },
  nextAllowedAt: null,
  nextScheduledRunAt: '2026-07-22T14:00:00.000Z',
} as const satisfies ScheduledDistributionStatusContract

export const DISTRIBUTION_STATUS = {
  canPull: true,
  environment: 'homologation',
  lastPulledAt: '2026-07-22T13:40:00.000Z',
  lastRun: null,
  maxNsu: '000000000000120',
  nextAllowedAt: null,
  pullInProgress: false,
  scheduled: SCHEDULED_DISTRIBUTION_STATUS,
  ultNsu: '000000000000120',
} as const satisfies NfeDistributionStatusContract

export const DISTRIBUTION_STATUS_COOLDOWN = {
  ...DISTRIBUTION_STATUS,
  canPull: false,
  nextAllowedAt: '2026-07-22T14:30:00.000Z',
} as const satisfies NfeDistributionStatusContract

export const DISTRIBUTION_STATUS_RUNNING = {
  ...DISTRIBUTION_STATUS,
  canPull: false,
  pullInProgress: true,
} as const satisfies NfeDistributionStatusContract

export const DOCUMENT_LIST_PAGE = {
  items: [
    {
      accessKey: '35190730290856000160550010000000011000000010',
      cteBlockReason: null,
      nfseBlockReason: null,
      emitterAddress: 'Rua das Cargas, 100 - Centro',
      emitterCity: 'Campinas',
      emitterCityCode: '3509502',
      emitterName: 'Emitente Transportada',
      emitterState: 'SP',
      emitterTaxId: '30290856000160',
      id: '4c596f2c-388e-4820-8e49-0fa5916f5cb0',
      issuedAt: '2026-07-22T10:00:00.000Z',
      nfseInvoiceId: null,
      nfseInvoiceNumber: null,
      number: '000000011',
      recipientAddress: 'Avenida Logística, 500 - Distrito Industrial',
      recipientPostalCode: '14020000',
      recipientPhone: '1639771234',
      freightAmount: '136.8900',
      freightRuleName: 'Spani',
      cargoGrossWeight: '108.6700',
      cargoWeightSource: 'xml' as const,
      recipientAddressNumber: '500',
      recipientLatitude: '-21.1699000',
      recipientLongitude: '-47.8103000',
      recipientLocationPrecision: 'postal_code',
      recipientCity: 'Jundiaí',
      recipientCityCode: '3525904',
      recipientName: 'Destinatario Cliente',
      recipientState: 'SP',
      recipientTaxId: '12345678000199',
      series: '001',
      status: 'authorized',
      totalAmount: '1234.5600',
      tripId: null,
      tripStatus: null,
      variant: 'complete',
    },
  ],
  nextCursor: null,
} as const satisfies NfeDocumentListPageContract

export function syntheticXmlFile(): File {
  return new File(['<nfeProc versao="4.00"></nfeProc>'], 'valid-nfe.xml', {
    type: 'application/xml',
  })
}

export function syntheticZipFile(): File {
  return new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'batch.zip', {
    type: 'application/zip',
  })
}

export async function loadFutureModule<TModule>(modulePath: string): Promise<TModule> {
  return (await import(modulePath)) as TModule
}
