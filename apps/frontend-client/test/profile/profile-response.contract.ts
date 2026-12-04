import { describe, expect, test } from 'bun:test'

import {
  toPortalProfile,
  toWhatsAppPhoneState,
  toWhatsAppVerification,
} from '../../src/modules/shared/portalResponse.validation'

describe('a resposta do perfil é entrada não confiável (spec 348 T10)', () => {
  test('lê empresas e estado do chat; chat ausente é desconhecido', () => {
    const profile = toPortalProfile({
      data: { companies: [{ displayName: 'A', taxId: '1' }], extra: 'x' },
    })
    expect(profile.chatAuthorized).toBeNull()
    expect(profile.companies).toEqual([{ displayName: 'A', taxId: '1' }])
    expect(toPortalProfile({ data: { chatAuthorized: true, companies: [] } }).chatAuthorized).toBe(
      true,
    )
  })

  test('forma inesperada é erro, não perfil vazio', () => {
    expect(() => toPortalProfile({})).toThrow('PROFILE_RESPONSE_INVALID')
    expect(() => toPortalProfile({ data: { companies: 'x' } })).toThrow()
  })

  test('o estado do WhatsApp aceita só os quatro status e nunca expõe o código', () => {
    expect(
      toWhatsAppPhoneState({
        data: { phone: '5516999990001', registeredPhone: '5511988887777', status: 'verified' },
      }),
    ).toEqual({
      expiresAt: undefined,
      phone: '5516999990001',
      registeredPhone: '5511988887777',
      status: 'verified',
      verifiedAt: undefined,
    })
    expect(() => toWhatsAppPhoneState({ data: { status: 'outro' } })).toThrow()
  })

  test('o pedido de verificação exige código, número da empresa e validade', () => {
    expect(
      toWhatsAppVerification({
        data: { code: 'ABC123', companyNumber: '5516000000000', expiresAt: '2026-12-01T15:00:00Z' },
      }).code,
    ).toBe('ABC123')
    expect(() => toWhatsAppVerification({ data: { code: 'ABC123' } })).toThrow()
  })
})
