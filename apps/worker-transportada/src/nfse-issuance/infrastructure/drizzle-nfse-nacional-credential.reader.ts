/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * A credencial da NFS-e nacional é o certificado A1 `cte` ativo e dentro da validade da empresa — o
 * mesmo que assina o CT-e (spec 345). O envelope segue selado: quem o abre é o gateway, na chamada.
 */
import type { createDrizzleProvider } from '@adatechnology/drizzle-provider'
import { and, eq, gt, inArray, sql } from 'drizzle-orm'

import { digitalCertificates } from '../../database/cte-issuance-execution.schema.js'
import type { NfseFiscalEnvironment } from '../../database/nfse-issuance-execution.schema.js'
import { companyFiscalProfiles } from '../../database/nfe.schema.js'
import type { NfseNacionalCredential } from './nfse-nacional.resolver.js'

type Database = ReturnType<typeof createDrizzleProvider>['db']

const CERTIFICATE_PURPOSE = 'cte'
const ACTIVE_CERTIFICATE_STATUS = 'active'

/**
 * `opSimpNac` da DPS pelo regime da empresa (`tax_regime` é o CRT): 1 e 2 são Simples Nacional, e na DPS
 * isso é "3 — optante ME/EPP"; 3 é regime normal, "1 — não optante". Regime desconhecido não chuta.
 */
export function resolveSimplesOption(taxRegime: string): '1' | '3' | undefined {
  if (taxRegime === '1' || taxRegime === '2') return '3'
  if (taxRegime === '3') return '1'
  return undefined
}

export async function listNationalCertificateCredentials(input: {
  readonly companyIds: readonly string[]
  readonly db: Database
  readonly fiscalEnvironment: NfseFiscalEnvironment
}): Promise<
  ReadonlyMap<string, NfseNacionalCredential & { readonly municipalRegistration: string }>
> {
  if (input.companyIds.length === 0) return new Map()
  const rows = await input.db
    .select({
      companyId: digitalCertificates.companyId,
      credentialId: digitalCertificates.id,
      envelope: digitalCertificates.secretEnvelope,
      taxId: digitalCertificates.validatedCnpj,
      taxRegime: companyFiscalProfiles.taxRegime,
    })
    .from(digitalCertificates)
    .leftJoin(
      companyFiscalProfiles,
      eq(companyFiscalProfiles.companyId, digitalCertificates.companyId),
    )
    .where(
      and(
        inArray(digitalCertificates.companyId, [...input.companyIds]),
        eq(digitalCertificates.purpose, CERTIFICATE_PURPOSE),
        eq(digitalCertificates.status, ACTIVE_CERTIFICATE_STATUS),
        gt(digitalCertificates.expiresAt, sql`now()`),
      ),
    )

  const byCompany = new Map<
    string,
    NfseNacionalCredential & { readonly municipalRegistration: string }
  >()
  for (const row of rows) {
    if (row.envelope === null) continue
    const simplesOption = resolveSimplesOption(row.taxRegime ?? '')
    byCompany.set(row.companyId, {
      companyId: row.companyId,
      credentialId: row.credentialId,
      envelope: row.envelope,
      fiscalEnvironment: input.fiscalEnvironment,
      municipalRegistration: '',
      taxId: row.taxId,
      ...(simplesOption === undefined ? {} : { simplesOption }),
    })
  }
  return byCompany
}
