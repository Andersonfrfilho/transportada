/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 T5.1: o bloco "Grupo do escritório no WhatsApp" montado de verdade. O cliente HTTP é trocado uma vez;
 * cada teste reconfigura `fakes`. Dados sintéticos: nenhum telefone nem JID real.
 */
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'

import { renderWithQueryClient, settle, waitFor, type RenderedComponent } from './renderHook.helper'

import '../../src/modules/shared/i18n/i18n.service'
import { OfficeWhatsappGroupPanel } from '../../src/modules/company-settings/components/OfficeWhatsappGroupPanel.component'
import {
  OfficeWhatsappGroupRequestError,
  type OfficeWhatsappGroupClient,
} from '../../src/modules/company-settings/shared/officeWhatsappGroupClient.service'
import type {
  AvailableOfficeGroup,
  OfficeGroupCandidate,
  OfficeWhatsappGroup,
} from '../../src/modules/company-settings/shared/officeWhatsappGroup.validation'

const GROUP: OfficeWhatsappGroup = {
  createdAt: '2026-12-11T10:00:00.000Z',
  enabled: true,
  groupJid: '120363000000000001@g.us',
  groupName: 'Escritório Fiscal',
  id: '11111111-1111-4111-8111-111111111111',
  responsibleUserId: '22222222-2222-4222-8222-222222222222',
  updatedAt: '2026-12-11T10:00:00.000Z',
}
const CANDIDATES: readonly OfficeGroupCandidate[] = [
  { maskedEmail: 'a***@exemplo.test', name: 'Ana Responsável', userId: GROUP.responsibleUserId },
  { maskedEmail: null, name: 'Beto Operador', userId: '33333333-3333-4333-8333-333333333333' },
]
const AVAILABLE: readonly AvailableOfficeGroup[] = [
  { groupJid: '120363000000000009@g.us', name: 'Grupo Livre', owner: null },
  { groupJid: '120363000000000008@g.us', name: 'Grupo dos Motoristas', owner: { kind: 'driver' } },
]
const VISIBLE_ANCHOR_RECT = {
  bottom: 130,
  height: 30,
  left: 100,
  right: 300,
  top: 100,
  width: 200,
  x: 100,
  y: 100,
  toJSON: () => ({}),
} as DOMRect

const fakes: {
  calls: string[]
  create: () => Promise<OfficeWhatsappGroup>
  list: () => Promise<readonly OfficeWhatsappGroup[]>
  remove: () => Promise<void>
  update: () => Promise<OfficeWhatsappGroup>
} = {
  calls: [],
  create: () => Promise.resolve(GROUP),
  list: () => Promise.resolve([GROUP]),
  remove: () => Promise.resolve(),
  update: () => Promise.resolve(GROUP),
}

const client: OfficeWhatsappGroupClient = {
  create: (body) => {
    fakes.calls.push(`create:${JSON.stringify(body)}`)
    return fakes.create()
  },
  list: () => {
    fakes.calls.push('list')
    return fakes.list()
  },
  listAvailable: () => {
    fakes.calls.push('available')
    return Promise.resolve(AVAILABLE)
  },
  listCandidates: () => {
    fakes.calls.push('candidates')
    return Promise.resolve(CANDIDATES)
  },
  remove: (id) => {
    fakes.calls.push(`remove:${id}`)
    return fakes.remove()
  },
  update: (id, patch) => {
    fakes.calls.push(`update:${id}:${JSON.stringify(patch)}`)
    return fakes.update()
  },
}

void mock.module('@/modules/company-settings/shared/officeWhatsappGroupClient.provider', () => ({
  getOfficeWhatsappGroupClient: () => client,
}))

let rendered: RenderedComponent | undefined
const originalRect = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getBoundingClientRect')

async function mountPanel(canManage = true): Promise<void> {
  rendered = await renderWithQueryClient(createElement(OfficeWhatsappGroupPanel, { canManage }))
  await settle()
}

function text(): string {
  return document.body.textContent ?? ''
}

function buttonByText(label: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === label,
  )
  if (found === undefined) throw new Error(`BUTTON_NOT_FOUND:${label}`)
  return found
}

async function click(element: HTMLElement): Promise<void> {
  await act(async () => {
    element.click()
    await Promise.resolve()
  })
  await settle()
}

async function choose(triggerLabel: string, optionText: string): Promise<void> {
  const trigger = document.querySelector<HTMLButtonElement>(`button[aria-label="${triggerLabel}"]`)
  if (trigger === null) throw new Error(`TRIGGER_NOT_FOUND:${triggerLabel}`)
  await act(async () => {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowDown' }))
    await Promise.resolve()
  })
  const option = [...document.querySelectorAll('[role="option"]')].find((candidate) =>
    candidate.textContent?.includes(optionText),
  )
  if (!(option instanceof HTMLElement)) throw new Error(`OPTION_NOT_FOUND:${optionText}`)
  await click(option)
}

describe('bloco do grupo do escritório (spec 355 T5.1)', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => VISIBLE_ANCHOR_RECT,
    })
    fakes.calls = []
    fakes.create = () => Promise.resolve(GROUP)
    fakes.list = () => Promise.resolve([GROUP])
    fakes.remove = () => Promise.resolve()
    fakes.update = () => Promise.resolve(GROUP)
  })

  afterEach(async () => {
    rendered?.unmount()
    rendered = undefined
    await settle()
    if (originalRect !== undefined) {
      Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', originalRect)
    }
  })

  it('mostra sempre o aviso de que quem está no grupo pode pedir a emissão, em destaque', async () => {
    fakes.list = () => Promise.resolve([])
    await mountPanel()

    const warning = document.querySelector('[role="note"]')
    expect(warning?.textContent).toContain('Quem estiver neste grupo pode pedir a emissão de CT-e.')
    expect(warning?.textContent).toContain('Adicione ao grupo só quem pode emitir.')
    expect(warning?.textContent).toContain('em nome do responsável escolhido')
  })

  it('lista vazia: diz que nenhum grupo está cadastrado', async () => {
    fakes.list = () => Promise.resolve([])
    await mountPanel()

    expect(text()).toContain('Nenhum grupo do escritório cadastrado.')
  })

  it('com grupos: mostra nome, responsável e o estado; nunca o JID', async () => {
    await mountPanel()

    expect(text()).toContain('Escritório Fiscal')
    expect(text()).toContain('Ana Responsável')
    expect(text()).not.toContain('@g.us')
    expect(text()).not.toContain('120363')
    const toggle = document.querySelector<HTMLInputElement>('input[type="checkbox"]')
    expect(toggle?.checked).toBe(true)
    expect(toggle?.closest('label')?.textContent).toContain('Ligado')
  })

  it('desligar chama o PATCH com { enabled: false } na hora', async () => {
    fakes.update = () => Promise.resolve({ ...GROUP, enabled: false })
    await mountPanel()

    const toggle = document.querySelector<HTMLInputElement>('input[type="checkbox"]')
    if (toggle === null) throw new Error('TOGGLE_NOT_FOUND')
    await click(toggle)

    expect(fakes.calls).toContain(`update:${GROUP.id}:{"enabled":false}`)
  })

  it('remover pede confirmação e só chama o DELETE depois dela', async () => {
    await mountPanel()

    await click(buttonByText('Remover'))
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    expect(fakes.calls.some((call) => call.startsWith('remove:'))).toBe(false)

    await click(buttonByText('Cancelar'))
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(fakes.calls.some((call) => call.startsWith('remove:'))).toBe(false)

    await click(buttonByText('Remover'))
    await click(buttonByText('Remover grupo'))
    expect(fakes.calls).toContain(`remove:${GROUP.id}`)
  })

  it('cadastrar manda grupo, nome e responsável escolhidos', async () => {
    fakes.list = () => Promise.resolve([])
    await mountPanel()

    await choose('Grupo do WhatsApp', 'Grupo Livre')
    await choose('Responsável', 'Beto Operador')
    await click(buttonByText('Cadastrar grupo'))

    expect(fakes.calls).toContain(
      'create:{"groupJid":"120363000000000009@g.us","groupName":"Grupo Livre","responsibleUserId":"33333333-3333-4333-8333-333333333333"}',
    )
  })

  it('grupo que já tem dono aparece com a explicação e não deixa cadastrar', async () => {
    fakes.list = () => Promise.resolve([])
    await mountPanel()

    await choose('Grupo do WhatsApp', 'Grupo dos Motoristas')
    await choose('Responsável', 'Beto Operador')

    expect(text()).toContain('já é de um motorista')
    expect(buttonByText('Cadastrar grupo').disabled).toBe(true)
  })

  it('409 mostra o texto do locale, em role=alert', async () => {
    fakes.list = () => Promise.resolve([])
    fakes.create = () =>
      Promise.reject(new OfficeWhatsappGroupRequestError('OFFICE_WHATSAPP_GROUP_TAKEN'))
    await mountPanel()

    await choose('Grupo do WhatsApp', 'Grupo Livre')
    await choose('Responsável', 'Beto Operador')
    await click(buttonByText('Cadastrar grupo'))

    await waitFor(() => expect(document.querySelector('[role="alert"]')).not.toBeNull())
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      'Este grupo já está em uso',
    )
  })

  it('422 de responsável sem permissão de emitir mostra o texto do locale', async () => {
    fakes.list = () => Promise.resolve([])
    fakes.create = () =>
      Promise.reject(new OfficeWhatsappGroupRequestError('OFFICE_GROUP_RESPONSIBLE_INVALID'))
    await mountPanel()

    await choose('Grupo do WhatsApp', 'Grupo Livre')
    await choose('Responsável', 'Beto Operador')
    await click(buttonByText('Cadastrar grupo'))

    await waitFor(() => expect(document.querySelector('[role="alert"]')).not.toBeNull())
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      'O responsável precisa estar ativo e poder emitir CT-e',
    )
  })

  it('erro de leitura avisa com role=alert e oferece tentar de novo', async () => {
    fakes.list = () => Promise.reject(new OfficeWhatsappGroupRequestError('REQUEST_FAILED'))
    await mountPanel()

    expect(document.querySelector('[role="alert"]')).not.toBeNull()
    expect(text()).toContain('Tentar de novo')
  })

  it('sem settings.manage: o bloco não aparece e nada é pedido à API', async () => {
    await mountPanel(false)

    expect(document.querySelector('section')).toBeNull()
    expect(text()).not.toContain('Grupo do escritório')
    expect(fakes.calls).toEqual([])
  })
})
