/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState, type FormEvent } from 'react'

import { useAddressChange, useRequestAddressChange } from './queries/portal.query'
import {
  ADDRESS_CHANGE_BLOCK_MESSAGES,
  ADDRESS_CHANGE_STATUS_LABELS,
  BRAZILIAN_STATES,
  EMPTY_ADDRESS_CHANGE_FORM,
  formatPostalCode,
  toAddressChangeInput,
  validateAddressChangeForm,
  type AddressChangeForm,
  type AddressChangeFormErrors,
} from './shared/addressChangeForm.validation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { PortalRequestError, type PortalClient } from '@/modules/shared/portalClient.service'
import type { AddressChangeRequest } from '@/modules/shared/portal.types'

import styles from './AddressChangeSection.module.css'

type AddressChangeSectionProps = Readonly<{ accessKey: string; client: PortalClient }>

const STATE_OPTIONS = BRAZILIAN_STATES.map((state) => ({ label: state, value: state }))

/** O servidor recobra a janela; a frase do erro diz o que aconteceu entre abrir e enviar. */
function describeError(error: unknown): string {
  if (error instanceof PortalRequestError) {
    if (error.code === 'ADDRESS_CHANGE_ALREADY_PENDING')
      return 'Já existe um pedido aguardando a transportadora para esta nota.'
    if (error.code === 'ADDRESS_CHANGE_NOT_ALLOWED')
      return 'A situação da nota mudou e o endereço não pode mais ser alterado por aqui.'
  }
  return 'Não foi possível enviar o pedido agora. Tente de novo em instantes.'
}

function formatRequestAddress(request: AddressChangeRequest): string {
  const street = [request.street, request.number].join(', ')
  const complement = request.complement === null ? '' : ` - ${request.complement}`
  const district = request.district === null ? '' : ` - ${request.district}`
  return `${street}${complement}${district}, ${request.city}/${request.state} · CEP ${formatPostalCode(request.postalCode)}`
}

const STATUS_BADGE = { confirmed: 'success', pending: 'info', refused: 'warning' } as const

function RequestSummary({ request }: Readonly<{ request: AddressChangeRequest }>) {
  return (
    <div className={styles.form}>
      <div className={styles.header}>
        <span className="panel__label">Pedido de novo endereço</span>
        <Badge variant={STATUS_BADGE[request.status]}>
          {ADDRESS_CHANGE_STATUS_LABELS[request.status]}
        </Badge>
      </div>
      <p className={styles.text}>{formatRequestAddress(request)}</p>
      {request.decisionNote !== null && request.decisionNote !== '' && (
        <p className="panel__label">Observação da transportadora: {request.decisionNote}</p>
      )}
    </div>
  )
}

type FieldProps = Readonly<{
  error: string | undefined
  label: string
  name: keyof AddressChangeForm
  onChange: (value: string) => void
  value: string
  inputMode?: 'numeric'
  maxLength: number
  placeholder?: string
}>

function TextField({ error, label, name, onChange, value, ...rest }: FieldProps) {
  const id = `address-change-${name}`
  return (
    <label className="field" htmlFor={id}>
      <span className="field__label">{label}</span>
      <Input
        aria-invalid={error !== undefined}
        id={id}
        name={name}
        onChange={(event) => onChange(event.target.value)}
        value={value}
        {...rest}
      />
      {error !== undefined && <span className={styles.error}>{error}</span>}
    </label>
  )
}

/**
 * Spec 348 T4c (D23): a contratante pede outro endereço de entrega enquanto a carga não embarcou.
 * Quem decide a janela é o servidor (`eligibility`), nunca o status da lista; quem aplica é a
 * transportadora, em Pendências. O XML da nota não muda.
 */
export function AddressChangeSection({ accessKey, client }: AddressChangeSectionProps) {
  const state = useAddressChange(client, { accessKey, enabled: true })
  const submit = useRequestAddressChange(client)
  const [isEditing, setIsEditing] = useState(false)
  const [form, setForm] = useState<AddressChangeForm>(EMPTY_ADDRESS_CHANGE_FORM)
  const [errors, setErrors] = useState<AddressChangeFormErrors>({})

  if (state.data === undefined) return null
  const { blockReason, request } = state.data
  const isPending = request?.status === 'pending'
  const allowed = blockReason === null

  function update(name: keyof AddressChangeForm, value: string): void {
    setForm((current) => ({ ...current, [name]: value }))
  }

  function cancel(): void {
    setIsEditing(false)
    setForm(EMPTY_ADDRESS_CHANGE_FORM)
    setErrors({})
    submit.reset()
  }

  function send(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const found = validateAddressChangeForm(form)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    submit.mutate(toAddressChangeInput(accessKey, form), {
      onSuccess: () => {
        setIsEditing(false)
        setForm(EMPTY_ADDRESS_CHANGE_FORM)
      },
    })
  }

  return (
    <section aria-labelledby={`address-change-title-${accessKey}`} className={styles.section}>
      <div className={styles.header}>
        <h3 className={styles.title} id={`address-change-title-${accessKey}`}>
          Novo endereço
        </h3>
        {/* Com pedido aberto, o selo do pedido logo abaixo já diz a situação: "Permitido" ao lado de
            um botão desabilitado se contradiria. */}
        {!isPending && (
          <Badge variant={allowed ? 'secondary' : 'warning'}>
            {allowed ? 'Permitido' : 'Bloqueado'}
          </Badge>
        )}
      </div>

      {request !== null && <RequestSummary request={request} />}

      {!allowed && (
        <>
          <p className={styles.text}>{ADDRESS_CHANGE_BLOCK_MESSAGES[blockReason]}</p>
          <div className={styles.actions}>
            <Button disabled type="button" variant="secondary">
              <Icon name="edit" />
              Alterar endereço
            </Button>
          </div>
        </>
      )}

      {allowed && !isEditing && (
        <>
          <p className={styles.text}>
            {isPending
              ? 'A transportadora ainda vai confirmar o pedido acima.'
              : 'Você pode pedir a mudança até a carga ser embarcada. A transportadora confirma o pedido.'}
          </p>
          <div className={styles.actions}>
            <Button
              disabled={isPending}
              onClick={() => setIsEditing(true)}
              type="button"
              variant="secondary"
            >
              <Icon name="edit" />
              Alterar endereço
            </Button>
          </div>
        </>
      )}

      {allowed && isEditing && (
        <form className={styles.form} noValidate onSubmit={send}>
          <p className={styles.text}>
            Você pode pedir a mudança até a carga ser embarcada. A transportadora confirma o pedido.
          </p>
          <div className={styles.grid}>
            <TextField
              error={errors.postalCode}
              inputMode="numeric"
              label="CEP"
              maxLength={9}
              name="postalCode"
              onChange={(value) => update('postalCode', formatPostalCode(value))}
              placeholder="00000-000"
              value={form.postalCode}
            />
            <TextField
              error={errors.street}
              label="Rua"
              maxLength={160}
              name="street"
              onChange={(value) => update('street', value)}
              value={form.street}
            />
            <TextField
              error={errors.number}
              label="Número"
              maxLength={20}
              name="number"
              onChange={(value) => update('number', value)}
              value={form.number}
            />
            <TextField
              error={errors.complement}
              label="Complemento (opcional)"
              maxLength={120}
              name="complement"
              onChange={(value) => update('complement', value)}
              value={form.complement}
            />
            <TextField
              error={errors.district}
              label="Bairro (opcional)"
              maxLength={120}
              name="district"
              onChange={(value) => update('district', value)}
              value={form.district}
            />
            <TextField
              error={errors.city}
              label="Cidade"
              maxLength={120}
              name="city"
              onChange={(value) => update('city', value)}
              value={form.city}
            />
            <div className="field">
              <span className="field__label">Estado</span>
              <Select
                ariaLabel="Estado"
                onChange={(value) => update('state', value)}
                options={STATE_OPTIONS}
                placeholder="Escolha"
                value={form.state}
              />
              {errors.state !== undefined && <span className={styles.error}>{errors.state}</span>}
            </div>
            <TextField
              error={errors.reason}
              label="Motivo (opcional)"
              maxLength={500}
              name="reason"
              onChange={(value) => update('reason', value)}
              placeholder="Ex.: loja mudou de endereço"
              value={form.reason}
            />
          </div>
          <div className={styles.actions}>
            <Button disabled={submit.isPending} type="submit">
              <Icon name="send" />
              {submit.isPending ? 'Enviando…' : 'Enviar pedido'}
            </Button>
            <Button disabled={submit.isPending} onClick={cancel} type="button" variant="secondary">
              Cancelar
            </Button>
          </div>
          {submit.isError && <p className={styles.error}>{describeError(submit.error)}</p>}
        </form>
      )}
    </section>
  )
}
