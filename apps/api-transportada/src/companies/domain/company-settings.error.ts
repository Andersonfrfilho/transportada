/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { ApiError } from '../../shared/api.error.js'

export class CompanyFiscalProfileConflictError extends ApiError {
  public constructor() {
    super({
      code: 'FISCAL_SETTINGS_CONFLICT',
      message: 'Company fiscal settings conflict',
      status: 409,
    })
  }
}

export class CompanySettingsVersionConflictError extends ApiError {
  public constructor() {
    super({
      code: 'FISCAL_SETTINGS_VERSION_CONFLICT',
      message: 'Company fiscal settings version conflict',
      status: 409,
    })
  }
}

export class FiscalSequenceLockedError extends ApiError {
  public constructor() {
    super({
      code: 'FISCAL_SEQUENCE_LOCKED',
      message: 'Fiscal sequence is locked',
      status: 409,
    })
  }
}

export class InvalidCompanySettingsError extends ApiError {
  public constructor() {
    super({
      code: 'INVALID_COMPANY_SETTINGS',
      message: 'Company fiscal settings are invalid',
      status: 400,
    })
  }
}

export class CompanyProfileCertificateCnpjMismatchError extends ApiError {
  public constructor() {
    super({
      code: 'FISCAL_PROFILE_CERTIFICATE_CNPJ_MISMATCH',
      message: 'Company fiscal profile CNPJ must match the active digital certificate',
      status: 409,
    })
  }
}

/** Sem perfil fiscal não há onde guardar o provedor da NFS-e (spec 345). */
export class CompanyFiscalProfileMissingError extends ApiError {
  public constructor() {
    super({
      code: 'COMPANY_FISCAL_PROFILE_MISSING',
      message: 'Company fiscal profile is required before choosing the NFS-e provider',
      status: 409,
    })
  }
}
