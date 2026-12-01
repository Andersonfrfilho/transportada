/* Copyright (c) 2026 Ada Technology. MIT License. */
import type {
  AddressChangeBlockReason,
  AddressChangeInput,
  AddressChangeStatus,
} from '@/modules/shared/portal.types'

/** Spec 348 T4c: o formulário do novo endereço, campo a campo como a contratante digita. */
export type AddressChangeForm = Readonly<{
  city: string
  complement: string
  district: string
  number: string
  postalCode: string
  reason: string
  state: string
  street: string
}>

export type AddressChangeFormErrors = Readonly<Partial<Record<keyof AddressChangeForm, string>>>

export const EMPTY_ADDRESS_CHANGE_FORM: AddressChangeForm = {
  city: '',
  complement: '',
  district: '',
  number: '',
  postalCode: '',
  reason: '',
  state: '',
  street: '',
}

export const BRAZILIAN_STATES: readonly string[] =
  'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ')

/**
 * Spec 348 D23: o motivo do bloqueio em palavras da contratante. A lista é fechada (o servidor
 * decide a janela) e cada frase diz o que fazer, não só o que aconteceu.
 */
export const ADDRESS_CHANGE_BLOCK_MESSAGES: Readonly<Record<AddressChangeBlockReason, string>> = {
  delivered: 'A nota já foi entregue; o endereço não muda mais.',
  in_transit: 'A carga já saiu; fale com a transportadora.',
  loaded: 'A carga já foi embarcada; fale com a transportadora.',
  returned: 'A nota foi devolvida; fale com a transportadora.',
  trip_closed: 'A viagem desta nota já foi encerrada; fale com a transportadora.',
}

export const ADDRESS_CHANGE_STATUS_LABELS: Readonly<Record<AddressChangeStatus, string>> = {
  confirmed: 'Confirmado pela transportadora',
  pending: 'Aguardando a transportadora',
  refused: 'Recusado pela transportadora',
}

function digits(value: string): string {
  return value.replace(/\D/gu, '')
}

/** `14160000` → `14160-000`, enquanto digita. Mais de oito dígitos são cortados. */
export function formatPostalCode(value: string): string {
  const only = digits(value).slice(0, 8)
  return only.length > 5 ? `${only.slice(0, 5)}-${only.slice(5)}` : only
}

export function validateAddressChangeForm(form: AddressChangeForm): AddressChangeFormErrors {
  const errors: Partial<Record<keyof AddressChangeForm, string>> = {}
  if (digits(form.postalCode).length !== 8) errors.postalCode = 'Informe o CEP com 8 dígitos.'
  if (form.street.trim() === '') errors.street = 'Informe a rua.'
  if (form.number.trim() === '') errors.number = 'Informe o número (ou S/N).'
  if (form.city.trim() === '') errors.city = 'Informe a cidade.'
  if (!BRAZILIAN_STATES.includes(form.state)) errors.state = 'Escolha o estado.'
  return errors
}

/** O corpo que a API aceita (`.strict()`); opcional vazio a API grava como nulo. */
export function toAddressChangeInput(
  accessKey: string,
  form: AddressChangeForm,
): AddressChangeInput {
  return {
    accessKey,
    city: form.city.trim(),
    complement: form.complement.trim(),
    district: form.district.trim(),
    number: form.number.trim(),
    postalCode: digits(form.postalCode),
    reason: form.reason.trim(),
    state: form.state,
    street: form.street.trim(),
  }
}
