/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton'
import { useAuthMeQuery } from '@/modules/identity/queries/useAuthMe.query'

import {
  PortalQuestionActionDialog,
  type PortalQuestionAction,
} from '../components/PortalQuestionActionDialog.component'
import { PortalQuestionGroupsTable } from '../components/PortalQuestionGroupsTable.component'
import { PortalQuestionsBulkBar } from '../components/PortalQuestionsBulkBar.component'
import { PortalQuestionsExportBar } from '../components/PortalQuestionsExportBar.component'
import { PortalQuestionsFilters } from '../components/PortalQuestionsFilters.component'
import { PortalQuestionsTable } from '../components/PortalQuestionsTable.component'
import {
  usePortalQuestionsActions,
  usePortalQuestionsQuery,
} from '../hooks/usePortalQuestions.hook'
import type {
  PortalQuestionsFilter,
  PortalQuestionsListQuery,
} from '../shared/portalQuestionsClient.service'
import {
  PORTAL_QUESTIONS_PERMISSION,
  type PortalQuestionBulkItem,
  type PortalQuestionGroup,
  type PortalQuestionRow,
  type PortalQuestionView,
} from '../shared/portalQuestions.types'
import {
  collectGroupPendingIds,
  PORTAL_QUESTIONS_PAGE_SIZE,
  portalQuestionsPageCount,
  summarizePortalQuestionBulk,
} from '../shared/portalQuestionsPanel.service'
import styles from '../styles/portalQuestions.module.css'

const INITIAL_FILTER: PortalQuestionsFilter = { from: '', search: '', status: 'pending', to: '' }

/** Spec 354 T4.6: a fila de perguntas que o assistente do portal não soube responder (`portal-questions.answer`). */
export function PortalQuestionsPage() {
  const { t } = useTranslation('portalQuestions')
  const auth = useAuthMeQuery()
  const [view, setView] = useState<PortalQuestionView>('questions')
  const [filter, setFilter] = useState<PortalQuestionsFilter>(INITIAL_FILTER)
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [action, setAction] = useState<PortalQuestionAction | null>(null)
  const [results, setResults] = useState<readonly PortalQuestionBulkItem[] | null>(null)
  const canAnswer = auth.data?.data.permissions.includes(PORTAL_QUESTIONS_PERMISSION) === true
  const query: PortalQuestionsListQuery = { ...filter, page, perPage: PORTAL_QUESTIONS_PAGE_SIZE }
  const list = usePortalQuestionsQuery({ enabled: canAnswer, query, view })
  const actions = usePortalQuestionsActions()

  if (auth.data !== undefined && !canAnswer) {
    return (
      <main className={styles.shell}>
        <p className={styles.hint} role="alert">
          {t('forbidden')}
        </p>
      </main>
    )
  }

  const items = list.data?.items ?? []
  const groups = view === 'groups' ? (items as readonly PortalQuestionGroup[]) : []
  const rows = view === 'questions' ? (items as readonly PortalQuestionRow[]) : []
  const selectedIds =
    view === 'groups'
      ? collectGroupPendingIds(groups.filter((group) => selected.has(group.signature)))
      : [...selected]
  const pageCount = portalQuestionsPageCount(list.data?.total ?? 0, PORTAL_QUESTIONS_PAGE_SIZE)
  const isBusy = actions.answer.isPending || actions.automate.isPending || actions.dismiss.isPending

  function resetSelection(): void {
    setSelected(new Set())
    setResults(null)
  }

  function handleFilterChange(patch: Partial<PortalQuestionsFilter>): void {
    setFilter((current) => ({ ...current, ...patch }))
    setPage(1)
    resetSelection()
  }

  function handleViewChange(next: PortalQuestionView): void {
    setView(next)
    setPage(1)
    resetSelection()
  }

  function handleToggle(key: string, checked: boolean): void {
    setSelected((current) => {
      const next = new Set(current)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }

  function handleSelectedAction(kind: PortalQuestionAction['kind']): void {
    const first =
      view === 'groups'
        ? groups.find((group) => selected.has(group.signature))?.sampleText
        : rows.find((row) => selected.has(row.id))?.text
    setAction({ ids: selectedIds, kind, sampleText: first ?? '' })
  }

  function handleDone(items: readonly PortalQuestionBulkItem[]): void {
    setResults(items)
    setAction(null)
    setSelected(new Set())
  }

  function handleConfirm(text: string): void {
    if (action === null) return
    if (action.kind === 'answer') {
      actions.answer.mutate({ answer: text, ids: action.ids }, { onSuccess: handleDone })
      return
    }
    actions.automate.mutate({ ids: action.ids, note: text }, { onSuccess: handleDone })
  }

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <h1>{t('title')}</h1>
        <p className={styles.hint}>{t('subtitle')}</p>
      </header>
      <PortalQuestionsFilters
        filter={filter}
        onChange={handleFilterChange}
        onViewChange={handleViewChange}
        view={view}
      />
      {list.isPending ? (
        <SkeletonGroup label={t('loading')}>
          <Skeleton height="2rem" width="60%" />
        </SkeletonGroup>
      ) : null}
      {list.isError ? (
        <div className={styles.block}>
          <p className={styles.hint} role="alert">
            {t('error')}
          </p>
          <Button onClick={() => void list.refetch()} type="button" variant="secondary">
            <Icon name="refresh" />
            {t('retryLoad')}
          </Button>
        </div>
      ) : null}
      {list.data === undefined ? null : (
        <section className={styles.block}>
          <p className={styles.resultCount}>{t('total', { count: list.data.total })}</p>
          <PortalQuestionsExportBar
            items={items}
            query={query}
            total={list.data.total}
            view={view}
          />
          {items.length === 0 ? <p className={styles.hint}>{t('empty')}</p> : null}
          {view === 'questions' && rows.length > 0 ? (
            <PortalQuestionsTable
              onAnswer={(row) => setAction({ ids: [row.id], kind: 'answer', sampleText: row.text })}
              onToggle={handleToggle}
              rows={rows}
              selected={selected}
            />
          ) : null}
          {view === 'groups' && groups.length > 0 ? (
            <PortalQuestionGroupsTable
              groups={groups}
              onAnswer={(group) =>
                setAction({
                  ids: group.pendingQuestionIds,
                  kind: 'answer',
                  sampleText: group.sampleText,
                })
              }
              onToggle={handleToggle}
              selected={selected}
            />
          ) : null}
          <PortalQuestionsBulkBar
            hasError={actions.automate.isError || actions.dismiss.isError || actions.answer.isError}
            isBusy={isBusy}
            onAnswer={() => handleSelectedAction('answer')}
            onAutomate={() => handleSelectedAction('automate')}
            onDismiss={() => actions.dismiss.mutate(selectedIds, { onSuccess: handleDone })}
            selectedCount={selectedIds.length}
            summary={results === null ? null : summarizePortalQuestionBulk(results)}
          />
          {pageCount <= 1 ? null : (
            <nav aria-label={t('pageOf', { count: pageCount, page })} className={styles.pagination}>
              <Button
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                type="button"
                variant="ghost"
              >
                <Icon name="page-previous" />
                {t('previousPage')}
              </Button>
              <p>{t('pageOf', { count: pageCount, page })}</p>
              <Button
                disabled={page >= pageCount}
                onClick={() => setPage(page + 1)}
                type="button"
                variant="ghost"
              >
                {t('nextPage')}
                <Icon name="page-next" />
              </Button>
            </nav>
          )}
        </section>
      )}
      {action === null ? null : (
        <PortalQuestionActionDialog
          action={action}
          isBusy={isBusy}
          onCancel={() => setAction(null)}
          onConfirm={handleConfirm}
        />
      )}
    </main>
  )
}
