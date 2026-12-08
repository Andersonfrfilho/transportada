/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import type { SavedProofFilter } from '@/modules/deliveries/shared/proofExportAdvancedFilter.service'
import styles from './proofExportFilterFields.module.css'

type SavedFiltersProps = Readonly<{
  error: string | null
  isSaving: boolean
  onApply: (filter: SavedProofFilter) => void
  onDelete: (id: string) => void
  onSave: (name: string) => void
  saved: readonly SavedProofFilter[]
  selectedId: string
}>

/** Filtros salvos do usuário: escolher um aplica na tela; salvar guarda o que está na tela sob um nome. */
export function ProofExportSavedFilters(props: SavedFiltersProps) {
  const { error, isSaving, onApply, onDelete, onSave, saved, selectedId } = props
  const [name, setName] = useState('')
  const selected = saved.find((filter) => filter.id === selectedId)
  return (
    <div className={styles.saved}>
      {saved.length > 0 && (
        <div className="field">
          <span className="field__label">Filtros salvos</span>
          <div className={styles.savedPick}>
            <Select
              ariaLabel="Filtros salvos"
              onChange={(value) => {
                const filter = saved.find((item) => item.id === value)
                if (filter !== undefined) onApply(filter)
              }}
              options={saved.map((filter) => ({ label: filter.name, value: filter.id }))}
              placeholder="Escolher um filtro salvo"
              value={selectedId}
            />
            <Button
              aria-label="Excluir filtro salvo"
              disabled={selected === undefined || isSaving}
              onClick={() => selected !== undefined && onDelete(selected.id)}
              type="button"
              variant="secondary"
            >
              <Icon name="trash" size="sm" />
            </Button>
          </div>
        </div>
      )}
      <div className="field">
        <label className="field__label" htmlFor="proofs-saved-name">
          Salvar este filtro como
        </label>
        <div className={styles.savedPick}>
          <Input
            id="proofs-saved-name"
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ex.: Franca acima de 1.000"
            value={name}
          />
          <Button
            disabled={name.trim() === '' || isSaving}
            onClick={() => {
              onSave(name)
              setName('')
            }}
            type="button"
            variant="secondary"
          >
            <Icon name="save" size="sm" />
            Salvar filtro
          </Button>
        </div>
      </div>
      {error !== null && (
        <p className={styles.savedError} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
