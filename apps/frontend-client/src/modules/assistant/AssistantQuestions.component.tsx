/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useRef } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import type { PortalClient } from '@/modules/shared/portalClient.service'
import { formatShortDateTime } from '@/modules/shared/reportFormat.service'

import locale from './assistant.locale.json'
import styles from './assistant.module.css'
import { fillTemplate, isUnreadAnswer } from './assistant.service'
import { useAssistantQuestions, useMarkAssistantAnswerRead } from './queries/assistant.query'

type AssistantQuestionsProps = Readonly<{ client: PortalClient }>

/** "Minhas perguntas": abrir a aba é ler. A resposta nova marca como lida uma vez, mas segue destacada na visita. */
export function AssistantQuestions({ client }: AssistantQuestionsProps) {
  const questions = useAssistantQuestions(client, { enabled: true })
  const markRead = useMarkAssistantAnswerRead(client)
  const markRequested = useRef(new Set<string>())
  const freshIds = useRef(new Set<string>())
  const { mutate } = markRead

  useEffect(() => {
    for (const question of questions.data ?? []) {
      if (!isUnreadAnswer(question) || markRequested.current.has(question.id)) continue
      markRequested.current.add(question.id)
      freshIds.current.add(question.id)
      mutate(question.id)
    }
  }, [questions.data, mutate])

  if (questions.isLoading) return <Skeleton />
  if (questions.isError) return <p role="alert">{locale.mine.failed}</p>
  const rows = questions.data ?? []
  if (rows.length === 0) return <p className={styles.muted}>{locale.mine.empty}</p>

  return (
    <ul className="assistant-questions">
      {rows.map((question) => (
        <li key={question.id}>
          <p className={styles.questionText}>{question.text}</p>
          <p className={styles.muted}>
            {fillTemplate(locale.mine.asked, { date: formatShortDateTime(question.askedAt) })}
            {' · '}
            {locale.mine.status[question.status]}
            {freshIds.current.has(question.id) && (
              <strong className={styles.unread}> · {locale.mine.unread}</strong>
            )}
          </p>
          {question.answer !== null && (
            <p className={styles.answer}>
              {question.answer}
              {question.answeredAt !== null && (
                <span className={styles.muted}>
                  {' '}
                  {fillTemplate(locale.mine.answeredAt, {
                    date: formatShortDateTime(question.answeredAt),
                  })}
                </span>
              )}
            </p>
          )}
          {question.status === 'closed' && question.answer === null && (
            <p className={styles.muted}>{locale.mine.closedNote}</p>
          )}
        </li>
      ))}
    </ul>
  )
}
