/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type { CompanyPermission } from '../identity/domain/authorization.policy.js'

/** Criar o lote é `cte.manage`, transmiti-lo é `cte.submit`: a confirmação faz as duas coisas. */
export const CTE_ISSUANCE_PERMISSIONS = [
  'cte.manage',
  'cte.submit',
] as const satisfies readonly CompanyPermission[]
