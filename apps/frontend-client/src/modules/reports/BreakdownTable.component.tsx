/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { breakdownToCsv } from './breakdownCsv.service'
import type { BreakdownTableData } from './breakdownTables.service'

export function downloadBreakdownCsv(table: BreakdownTableData) {
  const blob = new Blob(['﻿', breakdownToCsv(table)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${table.fileName}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

/** Cada bloco do relatório é um expansível: o título abre e fecha, a planilha fica sempre à mão. */
export function BreakdownTable({ table }: Readonly<{ table: BreakdownTableData }>) {
  const [isOpen, setIsOpen] = useState(false)
  const bodyId = useId()

  return (
    <section aria-label={table.title} className="panel">
      <div className="map-panel__head">
        <h2 className="panel__title">
          <Button
            aria-controls={bodyId}
            aria-expanded={isOpen}
            onClick={() => setIsOpen((open) => !open)}
            type="button"
            variant="ghost"
          >
            <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} size="sm" />
            <span>{table.title}</span>
          </Button>
        </h2>
        <Button
          disabled={table.rows.length === 0}
          onClick={() => downloadBreakdownCsv(table)}
          type="button"
          variant="secondary"
        >
          Exportar planilha
        </Button>
      </div>
      <div hidden={!isOpen} id={bodyId}>
        {table.rows.length === 0 ? (
          <p className="map-panel__empty">Nada a mostrar no período.</p>
        ) : (
          <div className="ui-table-scroll">
            <table className="ui-table ui-table--cards">
              <thead>
                <tr>
                  {table.columns.map((column) => (
                    <th key={column} scope="col">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row) => (
                  <tr key={row.join('|')}>
                    {row.map((cell, index) => (
                      <td data-label={table.columns[index]} key={table.columns[index]}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {table.note !== undefined && <p className="map-panel__empty">{table.note}</p>}
      </div>
    </section>
  )
}
