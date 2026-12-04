/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Select } from '@/components/ui/select'
import { saveArchiveFile } from '@/modules/shared/archiveDownload.service'
import { useSpreadsheetExport } from '@/modules/shared/spreadsheet/useSpreadsheetExport.hook'

import { getPortalQuestionsClient } from '../shared/portalQuestionsClient.provider'
import type { PortalQuestionsListQuery } from '../shared/portalQuestionsClient.service'
import type {
  PortalQuestionGroup,
  PortalQuestionRow,
  PortalQuestionView,
} from '../shared/portalQuestions.types'
import {
  buildPortalQuestionGroupsTable,
  buildPortalQuestionRowsTable,
  buildPortalQuestionsCsv,
  fetchAllPortalQuestionGroups,
  PORTAL_QUESTIONS_CSV_MEDIA_TYPE,
  PORTAL_QUESTIONS_EXPORT_MAX_ROWS,
  type PortalQuestionExportLabels,
  type PortalQuestionExportTable,
} from '../shared/portalQuestionsExport.service'
import styles from '../styles/portalQuestions.module.css'

type PortalQuestionsExportBarProps = Readonly<{
  items: readonly (PortalQuestionGroup | PortalQuestionRow)[]
  query: PortalQuestionsListQuery
  total: number
  view: PortalQuestionView
}>

const CSV_FILE_NAME = 'perguntas-do-portal.csv'
const EXCEL_FILE_NAME = 'perguntas-do-portal.xlsx'

function isGroupList(
  view: PortalQuestionView,
  items: readonly (PortalQuestionGroup | PortalQuestionRow)[],
): items is readonly PortalQuestionGroup[] {
  return view === 'groups' && items.every((item) => 'signature' in item)
}

/** CSV e Excel, "todos do filtro" (até o teto do servidor) e "só esta página". */
export function PortalQuestionsExportBar({
  items,
  query,
  total,
  view,
}: PortalQuestionsExportBarProps) {
  const { t } = useTranslation('portalQuestions')
  const spreadsheetExport = useSpreadsheetExport()
  const [format, setFormat] = useState<'csv' | 'excel'>('csv')
  const [state, setState] = useState<'error' | 'idle' | 'running'>('idle')
  const labels: PortalQuestionExportLabels = {
    columnHeader: (column) => t(`export.column.${column}`),
    status: (status) => t(`statusValue.${status}`),
  }

  async function buildTable(scope: 'all' | 'page'): Promise<PortalQuestionExportTable> {
    if (view === 'groups') {
      const groups =
        scope === 'page' && isGroupList(view, items)
          ? items
          : await fetchAllPortalQuestionGroups({
              list: (next) => getPortalQuestionsClient().listGroups(next),
              query,
            })
      return buildPortalQuestionGroupsTable({ groups, labels })
    }
    const rows =
      scope === 'page'
        ? (items as readonly PortalQuestionRow[])
        : (await getPortalQuestionsClient().exportAll(query)).rows
    return buildPortalQuestionRowsTable({ labels, rows })
  }

  async function runExport(scope: 'all' | 'page'): Promise<void> {
    setState('running')
    try {
      const table = await buildTable(scope)
      if (format === 'excel') {
        await spreadsheetExport.exportSpreadsheet({
          columns: table.columns,
          fileName: EXCEL_FILE_NAME,
          rows: table.rows,
          sheetName: t('export.sheetName'),
          title: t('title'),
        })
      } else {
        saveArchiveFile({
          blob: new Blob([buildPortalQuestionsCsv(table)], {
            type: PORTAL_QUESTIONS_CSV_MEDIA_TYPE,
          }),
          fileName: CSV_FILE_NAME,
        })
      }
      setState('idle')
    } catch {
      setState('error')
    }
  }

  return (
    <>
      <div className={styles.actions}>
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('export.format')}</span>
          <Select
            ariaLabel={t('export.format')}
            onChange={(value) => setFormat(value === 'excel' ? 'excel' : 'csv')}
            options={[
              { label: t('export.csv'), value: 'csv' },
              { label: t('export.excel'), value: 'excel' },
            ]}
            value={format}
          />
        </div>
        <Button
          disabled={total === 0 || state === 'running'}
          onClick={() => void runExport('all')}
          type="button"
          variant="secondary"
        >
          <Icon name={state === 'running' ? 'spinner' : 'download'} />
          {state === 'running' ? t('export.pending') : t('export.all')}
        </Button>
        <Button
          disabled={items.length === 0 || state === 'running'}
          onClick={() => void runExport('page')}
          type="button"
          variant="secondary"
        >
          <Icon name="download" />
          {t('export.page')}
        </Button>
      </div>
      {state === 'error' ? (
        <p className={styles.hint} role="alert">
          {t('export.error')}
        </p>
      ) : null}
      {total > PORTAL_QUESTIONS_EXPORT_MAX_ROWS ? (
        <p className={styles.hint}>
          {t('export.truncated', { count: PORTAL_QUESTIONS_EXPORT_MAX_ROWS })}
        </p>
      ) : null}
    </>
  )
}
