/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'

import {
  CTE_RETRY_BACKOFF_STEPS_LIMIT,
  CTE_RETRY_DEFAULT_BACKOFF_SECONDS,
  CTE_RETRY_DEFAULT_MAX_ATTEMPTS,
  CTE_RETRY_MAX_ATTEMPTS_LIMIT,
} from '../cte-issuance/domain/cte-retry.policy.js'
import {
  NFSE_RETRY_BACKOFF_STEPS_LIMIT,
  NFSE_RETRY_DEFAULT_BACKOFF_SECONDS,
  NFSE_RETRY_DEFAULT_MAX_ATTEMPTS,
  NFSE_RETRY_MAX_ATTEMPTS_LIMIT,
} from '../nfse-invoices/domain/nfse-retry.policy.js'
import { RNTRC_INPUT_PATTERN } from '../shared/rntrc.service.js'
import { companies } from './identity.schema.js'
import { CONTACT_CHANNELS, type ContactChannel } from './identity-user-profile.schema.js'
import type { MdfeInsuranceResponsibility } from './mdfe.schema.js'
import { DEFAULT_NFSE_ISSUANCE_PROVIDER, type NfseIssuanceProvider } from './nfse.schema.js'

export const FISCAL_ENVIRONMENTS = ['homologation', 'production'] as const
export type FiscalEnvironment = (typeof FISCAL_ENVIRONMENTS)[number]

export const BILLING_OBSERVATIONS_MAX_LENGTH = 500

/**
 * Qual dos dois nomes a empresa mostra onde o nome aparece só para ser lido (painel, app do motorista,
 * e-mails, PDFs comerciais). `trade_name` é o padrão e cai na razão social quando a fantasia está vazia.
 * Documento fiscal ignora esta escolha e leva sempre a razão social.
 */
export const COMPANY_DISPLAY_NAME_MODES = ['trade_name', 'legal_name'] as const
export type CompanyDisplayNameMode = (typeof COMPANY_DISPLAY_NAME_MODES)[number]
export const DEFAULT_COMPANY_DISPLAY_NAME_MODE: CompanyDisplayNameMode = 'trade_name'

const COMPANY_DISPLAY_NAME_MODE_LIST = sql.raw(
  COMPANY_DISPLAY_NAME_MODES.map((mode) => `'${mode}'`).join(', '),
)

/**
 * Por onde o código de ativação sai. É da empresa, não de quem convida — e `email` é o padrão
 * porque é o único canal com driver hoje (`worker/src/identity/infrastructure/invitation-channel.gateway.ts`).
 */
export const ACTIVATION_CHANNELS = CONTACT_CHANNELS
export type ActivationChannel = ContactChannel
export const DEFAULT_ACTIVATION_CHANNEL: ActivationChannel = 'email'

const ACTIVATION_CHANNEL_LIST = sql.raw(
  ACTIVATION_CHANNELS.map((channel) => `'${channel}'`).join(', '),
)

export const TAX_REGIMES = ['1', '2', '3'] as const
export type TaxRegime = (typeof TAX_REGIMES)[number]

export const companyFiscalProfiles = pgTable(
  'company_fiscal_profiles',
  {
    companyId: uuid('company_id')
      .primaryKey()
      .references(() => companies.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    legalName: text('legal_name').notNull(),
    tradeName: text('trade_name').notNull(),
    displayNameMode: text('display_name_mode')
      .$type<CompanyDisplayNameMode>()
      .notNull()
      .default(DEFAULT_COMPANY_DISPLAY_NAME_MODE),
    cnpj: text().notNull(),
    stateRegistration: text('state_registration').notNull(),
    municipalRegistration: text('municipal_registration').notNull(),
    taxRegime: text('tax_regime').$type<TaxRegime>().notNull(),
    rntrc: text().notNull(),
    street: text().notNull(),
    number: text().notNull(),
    complement: text().notNull(),
    district: text().notNull(),
    city: text().notNull(),
    state: text().notNull(),
    postalCode: text('postal_code').notNull(),
    cityIbgeCode: text('city_ibge_code').notNull(),
    phone: text().notNull(),
    email: text().notNull(),
    environment: text().$type<FiscalEnvironment>().notNull().default('homologation'),
    mdfeInsuranceResponsibility: text('mdfe_insurance_responsibility')
      .$type<MdfeInsuranceResponsibility | ''>()
      .notNull()
      .default(''),
    mdfeInsurerName: text('mdfe_insurer_name').notNull().default(''),
    mdfeInsurerTaxId: text('mdfe_insurer_tax_id').notNull().default(''),
    mdfeInsurancePolicy: text('mdfe_insurance_policy').notNull().default(''),
    mdfePaymentBankCode: text('mdfe_payment_bank_code').notNull().default(''),
    mdfePaymentBankBranch: text('mdfe_payment_bank_branch').notNull().default(''),
    mdfePaymentPixKey: text('mdfe_payment_pix_key').notNull().default(''),
    /**
     * ADR-0046 §3: **nasce desligado**, e é o único jeito honesto de nascer. Emissão fiscal
     * automática é ação irreversível contra órgão público — cancelar MDF-e tem janela e regra
     * própria —, e ligar isso por padrão para todo cliente é decidir pelo cliente algo que custa
     * dinheiro dele quando erra. Quem liga, liga sabendo, e a trilha grava quem ligou.
     */
    automaticMdfeOnCompletion: boolean('automatic_mdfe_on_completion').notNull().default(false),
    billingBankName: text('billing_bank_name').notNull().default(''),
    billingBankCode: text('billing_bank_code').notNull().default(''),
    billingBankBranch: text('billing_bank_branch').notNull().default(''),
    billingBankAccount: text('billing_bank_account').notNull().default(''),
    billingPixKey: text('billing_pix_key').notNull().default(''),
    billingObservations: text('billing_observations').notNull().default(''),
    activationChannel: text('activation_channel')
      .$type<ActivationChannel>()
      .notNull()
      .default(DEFAULT_ACTIVATION_CHANNEL),
    cteRetryMaxAttempts: integer('cte_retry_max_attempts')
      .notNull()
      .default(CTE_RETRY_DEFAULT_MAX_ATTEMPTS),
    cteRetryBackoffSeconds: integer('cte_retry_backoff_seconds')
      .array()
      .notNull()
      .default([...CTE_RETRY_DEFAULT_BACKOFF_SECONDS]),
    nfseRetryMaxAttempts: integer('nfse_retry_max_attempts')
      .notNull()
      .default(NFSE_RETRY_DEFAULT_MAX_ATTEMPTS),
    nfseRetryBackoffSeconds: integer('nfse_retry_backoff_seconds')
      .array()
      .notNull()
      .default([...NFSE_RETRY_DEFAULT_BACKOFF_SECONDS]),
    /**
     * Quem emite a NFS-e da empresa (spec 345, ADR 0117). `nacional` assina com o certificado A1 e fala
     * direto com o Sistema Nacional; `nota_rp` usa o intermediário. O padrão é `nacional`.
     */
    nfseProvider: text('nfse_provider')
      .$type<NfseIssuanceProvider>()
      .notNull()
      .default(DEFAULT_NFSE_ISSUANCE_PROVIDER),
    version: bigint({ mode: 'bigint' }).notNull().default(1n),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('company_fiscal_profiles_cnpj_unique').on(table.cnpj),
    // Único índice de CEP sem `where`: aqui a coluna é notNull e o endereço do emitente sempre existe
    index('company_fiscal_profiles_company_postal_code_idx').on(table.companyId, table.postalCode),
    check(
      'company_fiscal_profiles_activation_channel_check',
      sql`${table.activationChannel} in (${ACTIVATION_CHANNEL_LIST})`,
    ),
    check(
      'company_fiscal_profiles_display_name_mode_check',
      sql`${table.displayNameMode} in (${COMPANY_DISPLAY_NAME_MODE_LIST})`,
    ),
    check(
      'company_fiscal_profiles_billing_bank_code_check',
      sql`length(${table.billingBankCode}) = 0 or ${table.billingBankCode} ~ '^[0-9]{3}$'`,
    ),
    check(
      'company_fiscal_profiles_billing_bank_branch_check',
      sql`length(${table.billingBankBranch}) = 0 or ${table.billingBankBranch} ~ '^[0-9]{1,10}$'`,
    ),
    check(
      'company_fiscal_profiles_billing_observations_check',
      sql`length(${table.billingObservations}) <= ${sql.raw(String(BILLING_OBSERVATIONS_MAX_LENGTH))}`,
    ),
    check('company_fiscal_profiles_cnpj_check', sql`${table.cnpj} ~ '^[A-Z0-9]{12}[0-9]{2}$'`),
    check(
      'company_fiscal_profiles_cte_retry_backoff_check',
      sql`array_length(${table.cteRetryBackoffSeconds}, 1) between 1 and ${sql.raw(String(CTE_RETRY_BACKOFF_STEPS_LIMIT))} and 0 < all(${table.cteRetryBackoffSeconds})`,
    ),
    check(
      'company_fiscal_profiles_cte_retry_max_attempts_check',
      sql`${table.cteRetryMaxAttempts} between 1 and ${sql.raw(String(CTE_RETRY_MAX_ATTEMPTS_LIMIT))}`,
    ),
    check(
      'company_fiscal_profiles_nfse_provider_check',
      sql`${table.nfseProvider} in ('nacional', 'nota_rp')`,
    ),
    check(
      'company_fiscal_profiles_nfse_retry_backoff_check',
      sql`array_length(${table.nfseRetryBackoffSeconds}, 1) between 1 and ${sql.raw(String(NFSE_RETRY_BACKOFF_STEPS_LIMIT))} and 0 < all(${table.nfseRetryBackoffSeconds})`,
    ),
    check(
      'company_fiscal_profiles_nfse_retry_max_attempts_check',
      sql`${table.nfseRetryMaxAttempts} between 1 and ${sql.raw(String(NFSE_RETRY_MAX_ATTEMPTS_LIMIT))}`,
    ),
    check(
      'company_fiscal_profiles_environment_check',
      sql`${table.environment} in ('homologation', 'production')`,
    ),
    check(
      'company_fiscal_profiles_mdfe_insurance_responsibility_check',
      sql`length(${table.mdfeInsuranceResponsibility}) = 0 or ${table.mdfeInsuranceResponsibility} in ('1', '2')`,
    ),
    check(
      'company_fiscal_profiles_mdfe_insurer_tax_id_check',
      sql`length(${table.mdfeInsurerTaxId}) = 0 or ${table.mdfeInsurerTaxId} ~ '^[0-9]{11}$|^[A-Z0-9]{12}[0-9]{2}$'`,
    ),
    check(
      'company_fiscal_profiles_rntrc_check',
      sql`length(${table.rntrc}) = 0 or ${table.rntrc} ~ ${sql.raw(`'${RNTRC_INPUT_PATTERN}'`)}`,
    ),
    check('company_fiscal_profiles_tax_regime_check', sql`${table.taxRegime} in ('1', '2', '3')`),
    check('company_fiscal_profiles_version_check', sql`${table.version} > 0`),
  ],
)
