/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T3.1b (defeito D-a): o responsável do grupo precisa das mesmas permissões que a confirmação cobra
 * (`CTE_ISSUANCE_PERMISSIONS`), não só `cte.submit`.
 */
import { describe, expect, test } from 'bun:test'

import { canBeOfficeResponsible } from '../../src/office-whatsapp-groups/domain/office-responsible.policy.js'
import { resolveCompanyPermissions } from '../../src/identity/domain/authorization.policy.js'
import { CTE_ISSUANCE_PERMISSIONS } from '../../src/whatsapp-commands/domain/issuance-confirmation.policy.js'

describe('quem pode ser responsável do grupo do escritório (spec 355 D2)', () => {
  test('só cte.submit não basta', () => {
    expect(canBeOfficeResponsible(new Set(['cte.submit']))).toBe(false)
  })

  test('só cte.manage não basta', () => {
    expect(canBeOfficeResponsible(new Set(['cte.manage']))).toBe(false)
  })

  test('cte.manage e cte.submit bastam', () => {
    expect(canBeOfficeResponsible(new Set(['cte.manage', 'cte.submit']))).toBe(true)
  })

  test('nenhuma permissão: recusa', () => {
    expect(canBeOfficeResponsible(new Set())).toBe(false)
  })

  test('acompanha a lista que a confirmação cobra', () => {
    expect(canBeOfficeResponsible(new Set(CTE_ISSUANCE_PERMISSIONS))).toBe(true)
    for (const missing of CTE_ISSUANCE_PERMISSIONS) {
      const rest = CTE_ISSUANCE_PERMISSIONS.filter((permission) => permission !== missing)
      expect(canBeOfficeResponsible(new Set(rest))).toBe(false)
    }
  })

  test('o papel que só transmite (sem cte.manage) é recusado; quem tem as duas por papel passa', () => {
    expect(
      canBeOfficeResponsible(resolveCompanyPermissions({ granted: ['cte.submit'], roles: [] })),
    ).toBe(false)
    expect(canBeOfficeResponsible(resolveCompanyPermissions(['operator']))).toBe(true)
  })
})
