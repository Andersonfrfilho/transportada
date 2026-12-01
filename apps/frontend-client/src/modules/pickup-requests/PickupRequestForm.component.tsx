/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'
import type { ReactNode } from 'react'

import { useCreatePickupRequest } from './queries/pickupRequest.query'
import {
  buildPickupRequestInput,
  EMPTY_PICKUP_FORM,
  type AddressForm,
  type PickupFormErrors,
  type PickupRequestForm,
} from './pickupRequestForm.validation'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import type { PortalClient } from '@/modules/shared/portalClient.service'

type PickupRequestFormProps = Readonly<{
  client: PortalClient
  onDone: () => void
  today: string
}>

type FieldProps = Readonly<{
  error: string | undefined
  label: string
  onChange: (value: string) => void
  type?: string
  value: string
}>

function Field({ error, label, onChange, type, value }: FieldProps): ReactNode {
  return (
    <label>
      <span className="panel__label">{label}</span>
      <Input
        aria-invalid={error !== undefined}
        onChange={(event) => onChange(event.target.value)}
        type={type ?? 'text'}
        value={value}
      />
      {error !== undefined && <span className="panel__label">{error}</span>}
    </label>
  )
}

type AddressFieldsProps = Readonly<{
  errors: PickupFormErrors
  onChange: (next: AddressForm) => void
  prefix: string
  title: string
  value: AddressForm
}>

function AddressFields({ errors, onChange, prefix, title, value }: AddressFieldsProps): ReactNode {
  const set = (key: keyof AddressForm) => (next: string) => onChange({ ...value, [key]: next })
  return (
    <fieldset className="panel">
      <legend className="panel__label">{title}</legend>
      <Field
        error={errors[`${prefix}.postalCode`]}
        label="CEP"
        onChange={set('postalCode')}
        value={value.postalCode}
      />
      <Field
        error={errors[`${prefix}.street`]}
        label="Rua"
        onChange={set('street')}
        value={value.street}
      />
      <Field
        error={errors[`${prefix}.number`]}
        label="Número"
        onChange={set('number')}
        value={value.number}
      />
      <Field
        error={undefined}
        label="Complemento (opcional)"
        onChange={set('complement')}
        value={value.complement}
      />
      <Field
        error={errors[`${prefix}.district`]}
        label="Bairro"
        onChange={set('district')}
        value={value.district}
      />
      <Field
        error={errors[`${prefix}.city`]}
        label="Cidade"
        onChange={set('city')}
        value={value.city}
      />
      <Field
        error={errors[`${prefix}.state`]}
        label="UF"
        onChange={set('state')}
        value={value.state}
      />
    </fieldset>
  )
}

/**
 * Spec 339: o cliente pede coleta ou entrega. A chave de idempotência nasce com o formulário: reenviar (duplo toque, rede
 * ruim) devolve o mesmo pedido em vez de criar outro. Nenhuma consulta de CEP de terceiro (ADR-0050).
 */
export function PickupRequestFormComponent({
  client,
  onDone,
  today,
}: PickupRequestFormProps): ReactNode {
  const create = useCreatePickupRequest(client)
  const [form, setForm] = useState<PickupRequestForm>(EMPTY_PICKUP_FORM)
  const [errors, setErrors] = useState<PickupFormErrors>({})
  const [idempotencyKey] = useState(() => `portal-${crypto.randomUUID()}`)
  const update =
    <K extends keyof PickupRequestForm>(key: K) =>
    (value: PickupRequestForm[K]) =>
      setForm((current) => ({ ...current, [key]: value }))

  function submit(): void {
    const result = buildPickupRequestInput(form, { idempotencyKey, today })
    if (result.input === null) {
      setErrors(result.errors)
      return
    }
    setErrors({})
    create.mutate(result.input, { onSuccess: onDone })
  }

  return (
    <article className="panel">
      <div className="nav">
        <Button
          variant={form.kind === 'pickup' ? 'default' : 'secondary'}
          onClick={() => update('kind')('pickup')}
          type="button"
        >
          Pedir coleta
        </Button>
        <Button
          variant={form.kind === 'delivery' ? 'default' : 'secondary'}
          onClick={() => update('kind')('delivery')}
          type="button"
        >
          Pedir entrega
        </Button>
      </div>
      <AddressFields
        errors={errors}
        onChange={update('origin')}
        prefix="origin"
        title="Onde retirar"
        value={form.origin}
      />
      <Field
        error={errors.originContactName}
        label="Contato na retirada (opcional)"
        onChange={update('originContactName')}
        value={form.originContactName}
      />
      <Field
        error={errors.originContactPhone}
        label="Telefone do contato na retirada (opcional)"
        onChange={update('originContactPhone')}
        value={form.originContactPhone}
      />
      <AddressFields
        errors={errors}
        onChange={update('destination')}
        prefix="destination"
        title="Onde entregar"
        value={form.destination}
      />
      <Field
        error={errors.destinationContactName}
        label="Contato na entrega (opcional)"
        onChange={update('destinationContactName')}
        value={form.destinationContactName}
      />
      <Field
        error={errors.destinationContactPhone}
        label="Telefone do contato na entrega (opcional)"
        onChange={update('destinationContactPhone')}
        value={form.destinationContactPhone}
      />
      <Field
        error={errors.accessNotes}
        label="Horário e restrições de acesso (opcional)"
        onChange={update('accessNotes')}
        value={form.accessNotes}
      />
      <Field
        error={errors.cargoValue}
        label="Valor da mercadoria em R$ (opcional)"
        onChange={update('cargoValue')}
        value={form.cargoValue}
      />
      <Field
        error={errors.cargoDescription}
        label="O que será transportado"
        onChange={update('cargoDescription')}
        value={form.cargoDescription}
      />
      <Field
        error={errors.volumes}
        label="Volumes"
        onChange={update('volumes')}
        value={form.volumes}
      />
      <Field
        error={errors.weightKg}
        label="Peso total (kg)"
        onChange={update('weightKg')}
        value={form.weightKg}
      />
      <Field
        error={errors.windowStart}
        label="A partir de"
        onChange={update('windowStart')}
        type="date"
        value={form.windowStart}
      />
      <Field
        error={errors.windowEnd}
        label="No máximo até"
        onChange={update('windowEnd')}
        type="date"
        value={form.windowEnd}
      />
      <Field
        error={errors.requesterName}
        label="Seu nome"
        onChange={update('requesterName')}
        value={form.requesterName}
      />
      <Field
        error={errors.requesterEmail}
        label="E-mail para o retorno"
        onChange={update('requesterEmail')}
        type="email"
        value={form.requesterEmail}
      />
      <Field
        error={errors.requesterPhone}
        label="WhatsApp para o retorno (com DDD)"
        onChange={update('requesterPhone')}
        value={form.requesterPhone}
      />
      <Field
        error={undefined}
        label="Observação (opcional)"
        onChange={update('note')}
        value={form.note}
      />
      {create.isError && (
        <p className="panel__label">
          Não foi possível enviar o pedido. Confira os dados e tente de novo.
        </p>
      )}
      <div className="nav">
        <Button disabled={create.isPending} onClick={submit} type="button">
          Enviar pedido
        </Button>
        <Button variant="secondary" onClick={onDone} type="button">
          Voltar
        </Button>
      </div>
    </article>
  )
}
