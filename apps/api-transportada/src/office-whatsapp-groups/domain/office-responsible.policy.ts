/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 D2 / T3.1b: o responsável do grupo do escritório emite por procuração, e a confirmação cobra as duas
 * permissões do CT-e (`CTE_ISSUANCE_PERMISSIONS`); conferir só `cte.submit` aceitaria quem depois não confirma.
 */
import { CTE_ISSUANCE_PERMISSIONS } from '../../shared/cte-issuance-permissions.constant.js'

export function canBeOfficeResponsible(permissions: ReadonlySet<string>): boolean {
  return CTE_ISSUANCE_PERMISSIONS.every((permission) => permissions.has(permission))
}
