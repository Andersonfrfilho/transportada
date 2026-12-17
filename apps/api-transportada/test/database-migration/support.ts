import { SQL } from 'bun'
import { expect, test } from 'bun:test'
import { readdir } from 'node:fs/promises'

export const databaseUrl = process.env.DRIZZLE_TEST_DATABASE_URL

/**
 * Cada teste com Postgres cria um banco descartável e reaplica a pasta `drizzle/` inteira, hoje com
 * mais de setenta migrations. No padrão de 5s do bun o gate passava ou falhava pela carga da máquina,
 * não pelo código: `db:test` roda seis arquivos, e o quarto teste do resolvedor de destinatário
 * estourava sozinho. O teto sobe com a quantidade de migrations — a folga é deliberada.
 */
const POSTGRES_TEST_TIMEOUT_MS = 60_000

type PostgresTest = (name: string, body: () => Promise<void> | void, timeout?: number) => void

export const testWithPostgres: PostgresTest =
  databaseUrl === undefined
    ? (name, body) => test.skip(name, body)
    : (name, body, timeout = POSTGRES_TEST_TIMEOUT_MS) => test(name, body, timeout)
export const migrationsDirectory = new URL('../../drizzle/', import.meta.url)
export const DESTRUCTIVE_MIGRATION_PATTERN =
  /^\s*(drop|delete|truncate)\b|^\s*alter\s+table\b[^;]*\bdrop\b/im

export const IDENTITY_TABLES = [
  'companies',
  'external_identities',
  'identity_users',
  'membership_roles',
  'user_company_memberships',
] as const

export const FISCAL_TABLES = [
  'audit_logs',
  'company_fiscal_profiles',
  'digital_certificates',
  'fiscal_sequence_reservations',
  'fiscal_sequences',
  'idempotency_records',
] as const

export const FREIGHT_TABLES = [
  'freight_calculations',
  'freight_region_cities',
  'freight_region_driver_rates',
  'freight_regions',
  'freight_rule_versions',
  'freight_rules',
] as const

export const NFE_TABLES = [
  'nfe_access_key_lookup_budgets',
  'nfe_access_key_lookups',
  'nfe_addresses',
  'nfe_distribution_cursors',
  'nfe_document_status_changes',
  'nfe_documents',
  'nfe_events',
  'nfe_import_items',
  'nfe_imports',
  'nfe_package_box_measurements',
  'nfe_participants',
  'nfe_products',
  'nfe_volumes',
  'processed_messages',
  'processing_outbox',
  'stored_objects',
] as const

export const CTE_BATCH_TABLES = [
  'cte_batches',
  'cte_batch_events',
  'cte_batch_items',
  'cte_batch_item_charges',
  'cte_batch_item_documents',
  'cte_submission_records',
] as const

export const CTE_ISSUANCE_TABLES = [
  'cte_fiscal_documents',
  'cte_issuance_attempts',
  'cte_issuance_diagnostics',
  'cte_issuance_events',
  'cte_retry_schedules',
  'cte_issuance_outbox',
] as const

export const CTE_PROFILE_TABLES = [
  'cte_emission_profiles',
  'cte_emission_profile_matchers',
  'cte_emission_profile_components',
] as const

export const BILLING_TABLES = [
  'billing_invoice_documents',
  'billing_invoice_events',
  'billing_invoice_items',
  'billing_invoices',
] as const

export const OPERATIONS_TABLES = [
  'processing_jobs',
  'job_schedules',
  'job_executions',
  'fuel_price_references',
  'energy_tariff_references',
] as const

export const FLEET_TABLES = [
  'fleet_vehicles',
  'fleet_drivers',
  'fleet_driver_regions',
  'fleet_driver_vehicle_assignments',
] as const

export const MDFE_TABLES = [
  'mdfe_manifests',
  'mdfe_manifest_drivers',
  'mdfe_manifest_items',
  'mdfe_manifest_loading_cities',
  'mdfe_issuance_attempts',
  'mdfe_fiscal_documents',
  'mdfe_issuance_events',
  'mdfe_issuance_outbox',
  'mdfe_processed_messages',
  'mdfe_issuance_payloads',
] as const

export const NFSE_TABLES = [
  'nfse_emission_profiles',
  'nfse_provider_credentials',
  'nfse_service_invoices',
  'nfse_service_invoice_documents',
  'nfse_service_invoice_charges',
  'nfse_issuance_attempts',
  'nfse_issuance_events',
  'nfse_issuance_payloads',
  'nfse_fiscal_documents',
  'nfse_processed_messages',
  'nfse_issuance_outbox',
] as const

export const TRIP_TABLES = [
  'trips',
  'trip_drivers',
  'trip_documents',
  'trip_stops',
  'trip_document_events',
  'trip_dispatch_snapshots',
  /** Spec 158 / ADR-0068: histórico de `trips.status`, um evento por transição gravada. */
  'trip_status_events',
  /** Spec 057: a execução de campo — o que aconteceu na rua, e a chave que impede o reenvio duplicar. */
  'trip_stop_events',
  'trip_stop_occurrences',
  'trip_field_reports',
  'trip_delivery_proofs',
  /** Spec 082 / ADR-0057: a configuração do comprovante, geral e por CNPJ do destinatário. */
  'company_delivery_proof_settings',
  'delivery_proof_setting_overrides',
  /** Spec 218 RF-C1: a mesma exceção, agora também por contratante. */
  'delivery_proof_setting_contractor_overrides',
  /** Spec 148 T7: a fila de revisão das notas que não couberam. */
  'trip_document_reviews',
  /** Spec 218 RF-B1: a exceção do `attachmentMode` de um tipo de ocorrência, por contratante e por destinatário. */
  'company_occurrence_type_contractor_overrides',
  'company_occurrence_type_recipient_overrides',
  /** Spec 239 D1: se a empresa apaga a posição dos eventos da viagem, e depois de quantos dias. */
  'company_location_retention_settings',
  /** Spec 249 D6: o histórico das transferências de tripulação de uma viagem que já saiu. */
  'trip_crew_events',
  /** Spec 257 D9: o histórico das notas acrescentadas a uma viagem que já saiu. */
  'trip_document_link_events',
  /** Spec 265 RF4: o pedido de tratamento do comprovante enviado sem redução, gravado com ele. */
  'delivery_proof_outbox',
  /** Spec 317 E1/E2: as vagas de foto do tipo de ocorrência e a foto de cada vaga no registro da parada. */
  'company_occurrence_type_photo_slots',
  'trip_stop_occurrence_photos',
] as const

/** Spec 248 D6: o retorno da contratante ao motorista — uma linha por ocorrência, entregas e histórico. */
export const OCCURRENCE_CONTRACTOR_REPLY_TABLES = [
  'occurrence_contractor_replies',
  'occurrence_contractor_reply_deliveries',
  'occurrence_contractor_reply_events',
] as const

export const INVITATION_TABLES = ['user_invitations', 'user_invitation_roles'] as const

/**
 * Spec 060: o cliente que tem hora e tem preço. Sem estar nesta lista a tabela **não é conferida** —
 * `readBusinessTables` filtra pelo esperado, e o rollback passaria mesmo deixando tabela para trás.
 */
export const DELIVERY_CLIENT_TABLES = [
  'delivery_clients',
  'contractors',
  'delivery_client_windows',
  'delivery_client_exceptions',
  'municipal_holidays',
  'trip_stop_schedules',
  'delivery_client_charge_rules',
  'delivery_charges',
  'delivery_charge_events',
  'extra_charge_batches',
  /** Spec 238 T1.2: o feriado "todo ano", o estadual e a configuração de sábado. */
  'municipal_holiday_rules',
  'state_holidays',
  'company_business_calendar_settings',
  /** Spec 279 T1: os e-mails do cliente, por tipo. Spec 281 T3b: a tabela é a de contatos; o nome antigo é visão. */
  'delivery_client_contacts',
  'delivery_client_emails',
  /** Spec 317 E4: as notas cobertas pela linha agrupada de cobrança no recebimento. */
  'delivery_charge_documents',
] as const

/**
 * Spec 252 T2.2 / ADR-0100 §3: o cache global do fornecedor de feriados (sem `company_id`) e, por empresa,
 * a demanda de cidades, o cursor da descoberta e as supressões do operador.
 */
export const HOLIDAY_PROVIDER_TABLES = [
  'holiday_provider_fetches',
  'holiday_provider_entries',
  'holiday_provider_monthly_usage',
  'holiday_import_cities',
  'company_holiday_import_settings',
  'holiday_import_suppressions',
] as const

/** Spec 262: a chave selada da FeriadosAPI, numa migration própria (a 252 não a conhece). */
export const HOLIDAY_PROVIDER_SETTINGS_TABLES = ['holiday_provider_settings'] as const

/**
 * Spec 061: o resultado congelado da viagem, o custo avulso e o regime federal da empresa.
 * Spec 143 D3: o valor geral da diária do motorista mora aqui pelo mesmo motivo do regime federal —
 * é configuração de dinheiro da empresa que a conta da viagem lê.
 */
export const TRIP_FINANCIAL_TABLES = [
  'trip_financial_results',
  'trip_financial_parcels',
  'trip_cost_entries',
  'company_tax_settings',
  'company_driver_allowance_settings',
] as const

/** Spec 058 P2: a frota, o pool de notas e a ligação parada↔nota da sugestão multi-veículo. */
export const MULTI_VEHICLE_SUGGESTION_TABLES = [
  'route_suggestion_vehicles',
  'route_suggestion_documents',
  'route_suggestion_stop_documents',
] as const

/** Spec 062: a credencial do WhatsApp, por empresa e com o token selado. */
export const WHATSAPP_CHANNEL_TABLES = ['whatsapp_channels'] as const

/** Spec 144: o número verificado como credencial e o pedido que o verifica. */
export const WHATSAPP_PHONE_TABLES = [
  'user_whatsapp_phones',
  'whatsapp_phone_verification_requests',
] as const

/** Spec 144 T008: o histórico append-only da conversa publicada. */
export const WHATSAPP_FLOW_GRAPH_TABLES = ['whatsapp_flow_graph_versions'] as const

/** Spec 144 T011: a prévia congelada do comando e o diário de passos da confirmação. */
export const WHATSAPP_COMMAND_TABLES = [
  'whatsapp_command_requests',
  'whatsapp_command_documents',
] as const

/** Spec 355 T1: o grupo de WhatsApp do escritório que emite pelo grupo. */
export const OFFICE_WHATSAPP_GROUP_TABLES = ['office_whatsapp_groups'] as const

/** Spec 063: o vínculo do contratante com o documento e o rastro de posição da viagem. */
export const CONTRACTOR_PORTAL_TABLES = [
  'contractor_portal_bindings',
  'trip_location_pings',
] as const

/** Trilho de entrega do código (feature 026 fase D) — migration própria, posterior à identidade. */
export const INVITATION_DELIVERY_TABLES = ['invitation_delivery_outbox'] as const

/** Recuperação de senha (feature 033) — tabela própria, e não um `kind` no convite: ADR-0030. */
export const PASSWORD_RESET_TABLES = [
  'password_reset_requests',
  'password_reset_delivery_outbox',
] as const

export async function listMigrationDirectories(): Promise<readonly string[]> {
  const entries = await readdir(migrationsDirectory, { withFileTypes: true })

  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .toSorted()
}

type PostgresSqlState = 'P0001' | '23001' | '23502' | '23503' | '23505' | '23514' | '55000'

export async function expectQueryToFail(
  query: PromiseLike<unknown>,
  expectedSqlState: PostgresSqlState | readonly PostgresSqlState[],
  expectedConstraint?: string,
): Promise<void> {
  try {
    await query
  } catch (error) {
    expect(error).toBeInstanceOf(Error)
    const postgresError = error as {
      readonly constraint?: unknown
      readonly errno?: unknown
    }
    const acceptedSqlStates: readonly unknown[] =
      typeof expectedSqlState === 'string' ? [expectedSqlState] : expectedSqlState
    expect(acceptedSqlStates).toContain(postgresError.errno)
    if (expectedConstraint !== undefined) {
      expect(postgresError.constraint).toBe(expectedConstraint)
    }
    return
  }

  throw new Error(`Expected PostgreSQL SQLSTATE ${expectedSqlState}`)
}

export async function readBusinessTables(database: SQL): Promise<readonly string[]> {
  const expectedTables = [
    ...IDENTITY_TABLES,
    ...INVITATION_TABLES,
    ...INVITATION_DELIVERY_TABLES,
    ...PASSWORD_RESET_TABLES,
    ...FISCAL_TABLES,
    ...FREIGHT_TABLES,
    ...NFE_TABLES,
    ...CTE_BATCH_TABLES,
    ...CTE_ISSUANCE_TABLES,
    ...CTE_PROFILE_TABLES,
    ...BILLING_TABLES,
    ...OPERATIONS_TABLES,
    ...FLEET_TABLES,
    ...MDFE_TABLES,
    ...NFSE_TABLES,
    ...TRIP_TABLES,
    ...DELIVERY_CLIENT_TABLES,
    ...HOLIDAY_PROVIDER_TABLES,
    ...HOLIDAY_PROVIDER_SETTINGS_TABLES,
    ...TRIP_FINANCIAL_TABLES,
    ...CONTRACTOR_PORTAL_TABLES,
    ...MULTI_VEHICLE_SUGGESTION_TABLES,
    ...WHATSAPP_CHANNEL_TABLES,
    ...WHATSAPP_PHONE_TABLES,
    ...WHATSAPP_FLOW_GRAPH_TABLES,
    ...WHATSAPP_COMMAND_TABLES,
    ...OCCURRENCE_CONTRACTOR_REPLY_TABLES,
    ...CONVERSATION_AUDIO_TRANSCRIPTION_TABLES,
    ...PICKUP_REQUEST_TABLES,
    ...OFFICE_WHATSAPP_GROUP_TABLES,
  ]
  const tables = await database<Array<{ readonly table_name: string }>>`
    select table_name
    from information_schema.tables
    where table_schema = 'public'
      and table_name in ${database(expectedTables)}
    order by table_name
  `

  return tables.map((row) => row.table_name)
}

/**
 * ⚠️ O desempate por `name` não é enfeite: `created_at` sai do **prefixo do nome da pasta**, não do
 * relógio, então duas migrations do mesmo timestamp — hoje as duas de `20260903200000` — gravam o
 * mesmo valor. Sem o desempate a leitura sai na ordem física da tabela, que muda quando qualquer
 * linha nova entra: acrescentar uma migration no fim reprovava a asserção por causa de duas que
 * ninguém tocou. `name` é o mesmo critério que `listMigrationDirectories` usa, e é o que a
 * convenção de prefixo já promete.
 */
export async function readMigrationNames(database: SQL): Promise<readonly string[]> {
  const migrations = await database<Array<{ readonly name: string }>>`
    select name
    from drizzle.__drizzle_migrations
    order by created_at, name
  `

  return migrations.map((migration) => migration.name)
}

export async function withDisposableDatabase(
  callback: (database: SQL, connectionString: string) => Promise<void>,
): Promise<void> {
  if (databaseUrl === undefined) throw new Error('DRIZZLE_TEST_DATABASE_URL is required')

  const admin = new SQL(databaseUrl, { max: 1 })
  const databaseName = `transportada_t008_${crypto.randomUUID().replaceAll('-', '')}`
  const disposableUrl = new URL(databaseUrl)
  disposableUrl.pathname = `/${databaseName}`
  disposableUrl.search = ''
  let database: SQL | undefined
  let testFailure: unknown

  try {
    await admin.unsafe(`create database "${databaseName}"`)
    database = new SQL(disposableUrl.toString(), { max: 1 })
    await callback(database, disposableUrl.toString())
  } catch (error) {
    testFailure = error
  }

  const cleanupFailures: unknown[] = []
  try {
    await database?.close({ timeout: 0 })
  } catch (error) {
    cleanupFailures.push(error)
  }
  try {
    await admin.unsafe(`drop database if exists "${databaseName}" with (force)`)
  } catch (error) {
    cleanupFailures.push(error)
  }
  try {
    const remaining = await admin<Array<{ readonly datname: string }>>`
      select datname from pg_database where datname = ${databaseName}
    `
    if (remaining.length !== 0) {
      cleanupFailures.push(new Error(`Disposable database ${databaseName} was not removed`))
    }
  } catch (error) {
    cleanupFailures.push(error)
  }
  try {
    await admin.close({ timeout: 0 })
  } catch (error) {
    cleanupFailures.push(error)
  }

  if (testFailure !== undefined) throw testFailure
  if (cleanupFailures[0] !== undefined) throw cleanupFailures[0]
}

/**
 * Daqui em diante toda pasta leva `snapshot.json`: as dez anteriores a esta foram escritas à mão sem
 * ele, e o `db:generate` passou a recriar migrations já aplicadas. As mais antigas sem snapshot ficam
 * como estão — o snapshot de 20260907182129_toll_booths já as absorveu.
 *
 * É também onde a cadeia de `prevIds` vira uma linha só. Antes dela a história é genuinamente
 * ramificada — medido em 2026-09-27: seis pastas desalinhadas, dois nós de duas origens
 * (`confused_excalibur`, `geocoding_backfill_job`), um ponteiro para um snapshot que não existe mais,
 * e as três de 20260831 partindo todas do mesmo pai. Exigir linearidade lá reprovaria o repositório
 * por um passado que ninguém vai reescrever; daqui para a frente, exigir é barato e pega o defeito.
 */
export const FIRST_DIRECTORY_REQUIRING_SNAPSHOT = '20260910120000_vehicle_reference_every_type'

export const SNAPSHOT_FILE = 'snapshot.json'

/** Spec 264 T2.1: a transcrição do áudio e a configuração por empresa, numa migration própria. */
export const CONVERSATION_AUDIO_TRANSCRIPTION_TABLES = [
  'company_audio_transcription_settings',
  'occurrence_conversation_audio_transcriptions',
] as const

/** Spec 339/341: o pedido de coleta, a caixa de saída dos avisos e as chaves da API de integração. */
export const PICKUP_REQUEST_TABLES = [
  'integration_api_keys',
  'pickup_request_notifications',
  'pickup_requests',
] as const
