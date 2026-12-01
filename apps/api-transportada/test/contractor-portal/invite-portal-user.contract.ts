/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { describe, expect, test } from 'bun:test'

import type { ContractorPortalBinding } from '../../src/contractor-portal/application/contractor-portal-binding.port.js'
import { createInviteContractorPortalUserUseCase } from '../../src/contractor-portal/application/invite-contractor-portal-user.use-case.js'
import { COMPANY_CONTEXT } from '../fixtures/freight-region-http.fixture.js'

const CONTRACTOR_ID = '00000000-0000-4000-8000-000000000901'
const MEMBERSHIP_ID = '00000000-0000-4000-8000-000000000902'

const BINDING: ContractorPortalBinding = {
  contractorId: CONTRACTOR_ID,
  conversationEnabled: false,
  email: 'contas@spani.test',
  id: '00000000-0000-4000-8000-000000000903',
  invitationExpiresAt: '2026-12-08T12:00:00.000Z',
  membershipId: MEMBERSHIP_ID,
  name: 'Maria',
  phone: '',
  status: 'invited',
  userId: '00000000-0000-4000-8000-000000000904',
}

describe('dar acesso ao portal (spec 348 T9, D25)', () => {
  test('confere o contratante, convida com papel contractor por e-mail e amarra a membership nova', async () => {
    const steps: string[] = []
    const invites: unknown[] = []
    const binds: unknown[] = []
    const useCase = createInviteContractorPortalUserUseCase({
      bindPortalUser: {
        async execute(input) {
          steps.push('bind')
          binds.push(input)
          return BINDING
        },
      },
      inviteUser: {
        async execute(input) {
          steps.push('invite')
          invites.push(input)
          return { membershipId: MEMBERSHIP_ID }
        },
      },
      requireContractor: {
        async execute() {
          steps.push('contractor')
          return []
        },
      },
    })

    const result = await useCase.execute({
      context: COMPANY_CONTEXT,
      contractorId: CONTRACTOR_ID,
      email: 'contas@spani.test',
      name: 'Maria',
    })

    expect(result).toEqual(BINDING)
    expect(steps).toEqual(['contractor', 'invite', 'bind'])
    expect(invites).toEqual([
      {
        channel: 'email',
        contact: 'contas@spani.test',
        context: COMPANY_CONTEXT,
        email: 'contas@spani.test',
        name: 'Maria',
        roles: ['contractor'],
      },
    ])
    expect(binds).toEqual([
      { context: COMPANY_CONTEXT, contractorId: CONTRACTOR_ID, membershipId: MEMBERSHIP_ID },
    ])
  })

  test('contratante inexistente para antes do convite: ninguém nasce no Keycloak', async () => {
    const steps: string[] = []
    const useCase = createInviteContractorPortalUserUseCase({
      bindPortalUser: {
        async execute() {
          steps.push('bind')
          return BINDING
        },
      },
      inviteUser: {
        async execute() {
          steps.push('invite')
          return { membershipId: MEMBERSHIP_ID }
        },
      },
      requireContractor: {
        async execute() {
          throw new Error('CONTRACTOR_NOT_FOUND')
        },
      },
    })

    await expect(
      useCase.execute({
        context: COMPANY_CONTEXT,
        contractorId: CONTRACTOR_ID,
        email: 'contas@spani.test',
        name: 'Maria',
      }),
    ).rejects.toThrow('CONTRACTOR_NOT_FOUND')
    expect(steps).toEqual([])
  })
})
