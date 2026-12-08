/* Copyright (c) 2026 Ada Technology. MIT License. */
import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import {
  ADVANCED_FIELD_LABEL,
  ADVANCED_FIELD_TYPE,
  ADVANCED_MAX_CONDITIONS,
  ADVANCED_MAX_CONDITIONS_PER_GROUP,
  ADVANCED_MAX_GROUPS,
  ADVANCED_OPERATOR_LABEL,
  BRAZILIAN_STATES,
  addDraftCondition,
  addDraftGroup,
  advancedFieldsAvailable,
  countDraftConditions,
  operatorsForField,
  removeDraftCondition,
  setDraftGroupConnector,
  updateDraftCondition,
} from '@/modules/deliveries/shared/proofExportAdvancedFilter.service'
import type {
  AdvancedFilterConnector,
  AdvancedFilterDraft,
  AdvancedFilterDraftCondition,
  AdvancedFilterField,
  AdvancedFilterOperator,
  SimpleFilterValues,
} from '@/modules/deliveries/shared/proofExportAdvancedFilter.service'
import type { ProfileCompany } from './portal.types'
import styles from './proofExportFilterFields.module.css'

export type FilterMode = 'advanced' | 'simple'

const AMOUNT_OPERATORS: readonly AdvancedFilterOperator[] = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte']

const CONNECTOR_OPTIONS = [
  { label: 'E (todas as condições)', value: 'and' },
  { label: 'OU (qualquer condição)', value: 'or' },
] as const

function stateOptions() {
  return [
    { label: 'Todas', value: '' },
    ...BRAZILIAN_STATES.map((state) => ({ label: state, value: state })),
  ]
}

function companyOptions(companies: readonly ProfileCompany[]) {
  return [
    { label: 'Todos', value: '' },
    ...companies.map((company) => ({
      label: `${company.displayName} · ${company.taxId}`,
      value: company.taxId.replace(/\D/gu, ''),
    })),
  ]
}

type FieldsProps = Readonly<{
  /** Vínculos da conta; com um só, o select de contratantes nem aparece. */
  companies: readonly ProfileCompany[]
  draft: AdvancedFilterDraft
  mode: FilterMode
  onDraftChange: (draft: AdvancedFilterDraft) => void
  onModeChange: (mode: FilterMode) => void
  onSimpleChange: (values: SimpleFilterValues) => void
  simple: SimpleFilterValues
}>

/** Filtros do PDF no desenho do filtro de notas do painel: modo simples e avançado (grupos E/OU). */
export function ProofExportFilterFields(props: FieldsProps) {
  const { companies, mode, onModeChange } = props
  const hasSeveralContractors = companies.length > 1
  return (
    <div className={styles.root}>
      <div className="field">
        <span className="field__label">Filtros</span>
        <Select
          ariaLabel="Tipo de filtro"
          onChange={(value) => onModeChange(value === 'advanced' ? 'advanced' : 'simple')}
          options={[
            { label: 'Simples', value: 'simple' },
            { label: 'Avançado (E / OU)', value: 'advanced' },
          ]}
          value={mode}
        />
      </div>
      {mode === 'simple' ? (
        <SimpleFields {...props} hasSeveralContractors={hasSeveralContractors} />
      ) : (
        <AdvancedFields {...props} hasSeveralContractors={hasSeveralContractors} />
      )}
    </div>
  )
}

function SimpleFields(props: FieldsProps & Readonly<{ hasSeveralContractors: boolean }>) {
  const { companies, hasSeveralContractors, onSimpleChange, simple } = props
  const set = (change: Partial<SimpleFilterValues>) => onSimpleChange({ ...simple, ...change })
  return (
    <div className={styles.grid}>
      {hasSeveralContractors && (
        <div className={`field ${styles.wide}`}>
          <span className="field__label">Contratante</span>
          <Select
            ariaLabel="Contratante"
            onChange={(value) => set({ contractor: value })}
            options={companyOptions(companies)}
            value={simple.contractor}
          />
        </div>
      )}
      <div className={`field ${styles.wide}`}>
        <span className="field__label">Valor da nota</span>
        <div className={styles.amount}>
          <Select
            ariaLabel="Comparação do valor"
            onChange={(value) => set({ amountOperator: value as AdvancedFilterOperator })}
            options={AMOUNT_OPERATORS.map((operator) => ({
              label: ADVANCED_OPERATOR_LABEL[operator],
              value: operator,
            }))}
            value={simple.amountOperator}
          />
          <Input
            aria-label="Valor da nota"
            inputMode="decimal"
            onChange={(event) => set({ amountValue: event.target.value })}
            placeholder="Ex.: 1500,00"
            value={simple.amountValue}
          />
        </div>
      </div>
      <div className="field">
        <label className="field__label" htmlFor="proofs-recipient-name">
          Destinatário
        </label>
        <Input
          id="proofs-recipient-name"
          onChange={(event) => set({ recipientName: event.target.value })}
          placeholder="Nome contém…"
          value={simple.recipientName}
        />
      </div>
      <div className="field">
        <label className="field__label" htmlFor="proofs-recipient-city">
          Cidade do destinatário
        </label>
        <Input
          id="proofs-recipient-city"
          onChange={(event) => set({ recipientCity: event.target.value })}
          placeholder="Cidade contém…"
          value={simple.recipientCity}
        />
      </div>
      <div className="field">
        <span className="field__label">UF do destinatário</span>
        <Select
          ariaLabel="UF do destinatário"
          onChange={(value) => set({ recipientState: value })}
          options={stateOptions()}
          value={simple.recipientState}
        />
      </div>
      <div className={styles.dates}>
        <div className="field">
          <label className="field__label" htmlFor="proofs-issued-from">
            Emitida de
          </label>
          <Input
            id="proofs-issued-from"
            onChange={(event) => set({ issuedFrom: event.target.value })}
            type="date"
            value={simple.issuedFrom}
          />
        </div>
        <div className="field">
          <label className="field__label" htmlFor="proofs-issued-to">
            Emitida até
          </label>
          <Input
            id="proofs-issued-to"
            onChange={(event) => set({ issuedTo: event.target.value })}
            type="date"
            value={simple.issuedTo}
          />
        </div>
      </div>
      <div className="field">
        <label className="field__label" htmlFor="proofs-emitter-name">
          Emitente
        </label>
        <Input
          id="proofs-emitter-name"
          onChange={(event) => set({ emitterName: event.target.value })}
          placeholder="Nome contém…"
          value={simple.emitterName}
        />
      </div>
      <div className="field">
        <label className="field__label" htmlFor="proofs-emitter-tax-id">
          CNPJ do emitente
        </label>
        <Input
          id="proofs-emitter-tax-id"
          inputMode="numeric"
          onChange={(event) => set({ emitterTaxId: event.target.value })}
          placeholder="Somente números"
          value={simple.emitterTaxId}
        />
      </div>
    </div>
  )
}

function ConditionValue(
  props: Readonly<{
    companies: readonly ProfileCompany[]
    condition: AdvancedFilterDraftCondition
    onChange: (value: string) => void
  }>,
) {
  const { companies, condition, onChange } = props
  const type = ADVANCED_FIELD_TYPE[condition.field]
  const label = `Valor de ${ADVANCED_FIELD_LABEL[condition.field]}`
  if (type === 'state') {
    return (
      <Select
        ariaLabel={label}
        onChange={onChange}
        options={stateOptions().slice(1)}
        placeholder="UF"
        value={condition.value}
      />
    )
  }
  if (type === 'taxId') {
    return (
      <Select
        ariaLabel={label}
        onChange={onChange}
        options={companyOptions(companies).slice(1)}
        placeholder="Contratante"
        value={condition.value}
      />
    )
  }
  if (type === 'date') {
    return (
      <Input
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        type="date"
        value={condition.value}
      />
    )
  }
  return (
    <Input
      aria-label={label}
      inputMode={type === 'text' ? 'text' : type === 'amount' ? 'decimal' : 'numeric'}
      onChange={(event) => onChange(event.target.value)}
      placeholder={
        type === 'amount' ? 'Ex.: 1500,00' : type === 'cnpj' ? 'Somente números' : 'Valor'
      }
      value={condition.value}
    />
  )
}

function AdvancedFields(props: FieldsProps & Readonly<{ hasSeveralContractors: boolean }>) {
  const { companies, draft, hasSeveralContractors, onDraftChange } = props
  const fields = advancedFieldsAvailable(hasSeveralContractors)
  const total = countDraftConditions(draft)
  return (
    <div className={styles.advanced}>
      {draft.groups.length > 1 && (
        <div className="field">
          <span className="field__label">Entre os grupos</span>
          <Select
            ariaLabel="Ligação entre os grupos"
            onChange={(value) =>
              onDraftChange({ ...draft, connector: value as AdvancedFilterConnector })
            }
            options={CONNECTOR_OPTIONS}
            value={draft.connector}
          />
        </div>
      )}
      {draft.groups.map((group, groupIndex) => (
        <fieldset className={styles.group} key={group.id}>
          <legend className={styles.legend}>Grupo {groupIndex + 1}</legend>
          {group.conditions.length > 1 && (
            <div className="field">
              <span className="field__label">Dentro do grupo</span>
              <Select
                ariaLabel={`Ligação entre as condições do grupo ${groupIndex + 1}`}
                onChange={(value) =>
                  onDraftChange(
                    setDraftGroupConnector(draft, group.id, value as AdvancedFilterConnector),
                  )
                }
                options={CONNECTOR_OPTIONS}
                value={group.connector}
              />
            </div>
          )}
          {group.conditions.map((condition) => (
            <div className={styles.condition} key={condition.id}>
              <Select
                ariaLabel="Campo"
                onChange={(value) =>
                  onDraftChange(
                    updateDraftCondition(draft, group.id, condition.id, {
                      field: value as AdvancedFilterField,
                    }),
                  )
                }
                options={fields.map((field) => ({
                  label: ADVANCED_FIELD_LABEL[field],
                  value: field,
                }))}
                value={condition.field}
              />
              <Select
                ariaLabel="Operador"
                onChange={(value) =>
                  onDraftChange(
                    updateDraftCondition(draft, group.id, condition.id, {
                      operator: value as AdvancedFilterOperator,
                    }),
                  )
                }
                options={operatorsForField(condition.field).map((operator) => ({
                  label: ADVANCED_OPERATOR_LABEL[operator],
                  value: operator,
                }))}
                value={condition.operator}
              />
              <ConditionValue
                companies={companies}
                condition={condition}
                onChange={(value) =>
                  onDraftChange(updateDraftCondition(draft, group.id, condition.id, { value }))
                }
              />
              <Button
                aria-label="Remover condição"
                onClick={() => onDraftChange(removeDraftCondition(draft, group.id, condition.id))}
                size="sm"
                type="button"
                variant="ghost"
              >
                <Icon name="close" />
              </Button>
            </div>
          ))}
          <div>
            <Button
              disabled={
                total >= ADVANCED_MAX_CONDITIONS ||
                group.conditions.length >= ADVANCED_MAX_CONDITIONS_PER_GROUP
              }
              onClick={() => onDraftChange(addDraftCondition(draft, group.id))}
              size="sm"
              type="button"
              variant="secondary"
            >
              Adicionar condição
            </Button>
          </div>
        </fieldset>
      ))}
      <div>
        <Button
          disabled={draft.groups.length >= ADVANCED_MAX_GROUPS || total >= ADVANCED_MAX_CONDITIONS}
          onClick={() => onDraftChange(addDraftGroup(draft))}
          size="sm"
          type="button"
          variant="secondary"
        >
          Adicionar grupo
        </Button>
      </div>
    </div>
  )
}
