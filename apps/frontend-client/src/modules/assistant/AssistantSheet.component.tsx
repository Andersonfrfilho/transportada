/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Icon } from '@/components/ui/icon'
import { Input } from '@/components/ui/input'
import type { PortalTarget } from '@/components/PortalHeader.component'
import { PortalRequestError } from '@/modules/shared/portalClient.service'
import type { PortalClient } from '@/modules/shared/portalClient.service'

import { AssistantCard } from './AssistantCard.component'
import { AssistantQuestions } from './AssistantQuestions.component'
import locale from './assistant.locale.json'
import styles from './assistant.module.css'
import { SUGGESTION_LABEL } from './assistant.service'
import { ASSISTANT_QUESTION_MAX_LENGTH, ASSISTANT_SUGGESTION_IDS } from './assistant.types'
import type {
  AssistantQuestionInput,
  AssistantReply,
  AssistantSuggestionId,
} from './assistant.types'
import { useAskAssistant } from './queries/assistant.query'

type Exchange = Readonly<{
  failure: string | null
  id: number
  reply: AssistantReply | null
  text: string
}>

type AssistantSheetProps = Readonly<{
  client: PortalClient
  onClose: () => void
  onOpen: (target: PortalTarget) => void
  unreadCount: number
}>

function failureMessage(error: unknown): string {
  return error instanceof PortalRequestError && error.status === 429
    ? locale.rateLimited
    : locale.failed
}

function replyText(reply: AssistantReply): string | null {
  if (reply.outcome === 'unanswered') return locale.unanswered
  if (reply.intent === 'help') return locale.help
  return reply.cards.length === 0 ? locale.emptyAnswer : null
}

/** Folha do assistente: tela cheia no celular, painel lateral no computador. Fecha com Esc. */
export function AssistantSheet({ client, onClose, onOpen, unreadCount }: AssistantSheetProps) {
  const [view, setView] = useState<'ask' | 'mine'>('ask')
  const [draft, setDraft] = useState('')
  const [exchanges, setExchanges] = useState<readonly Exchange[]>([])
  const ask = useAskAssistant(client)
  const lastReply = [...exchanges].reverse().find((exchange) => exchange.reply !== null)?.reply
  const suggestions: readonly AssistantSuggestionId[] =
    lastReply === undefined || lastReply === null || lastReply.suggestions.length === 0
      ? ASSISTANT_SUGGESTION_IDS
      : lastReply.suggestions

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  function send(input: AssistantQuestionInput, label: string): void {
    const id = exchanges.length
    ask.mutate(input, {
      onError: (error) =>
        setExchanges((current) => [
          ...current,
          { failure: failureMessage(error), id, reply: null, text: label },
        ]),
      onSuccess: (reply) =>
        setExchanges((current) => [...current, { failure: null, id, reply, text: label }]),
    })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const text = draft.trim()
    if (text === '' || text.length > ASSISTANT_QUESTION_MAX_LENGTH || ask.isPending) return
    setDraft('')
    send({ text }, text)
  }

  function handleSuggestion(suggestionId: AssistantSuggestionId): void {
    if (ask.isPending) return
    send({ suggestionId }, SUGGESTION_LABEL[suggestionId])
  }

  function handleOpen(target: PortalTarget): void {
    onOpen(target)
    onClose()
  }

  return (
    <div aria-label={locale.title} aria-modal="true" className={styles.sheet} role="dialog">
      <header className={styles.sheetHeader}>
        <h2 className={styles.sheetTitle}>{locale.title}</h2>
        <Button aria-label={locale.close} onClick={onClose} size="sm" type="button" variant="ghost">
          <Icon name="close" />
        </Button>
      </header>
      <nav aria-label={locale.title} className={styles.viewTabs}>
        <button
          aria-current={view === 'ask' ? 'page' : undefined}
          onClick={() => setView('ask')}
          type="button"
        >
          {locale.tabs.ask}
        </button>
        <button
          aria-current={view === 'mine' ? 'page' : undefined}
          onClick={() => setView('mine')}
          type="button"
        >
          {locale.tabs.mine}
          {unreadCount > 0 && <span className={styles.tabBadge}>{unreadCount}</span>}
        </button>
      </nav>
      <div className={styles.sheetBody}>
        {view === 'mine' ? (
          <AssistantQuestions client={client} />
        ) : (
          <>
            <p className={styles.muted}>{locale.intro}</p>
            {exchanges.map((exchange) => (
              <section className={styles.exchange} key={exchange.id}>
                <p className={styles.bubble}>{exchange.text}</p>
                {exchange.failure !== null && <p role="alert">{exchange.failure}</p>}
                {exchange.reply !== null && replyText(exchange.reply) !== null && (
                  <p>{replyText(exchange.reply)}</p>
                )}
                {exchange.reply?.outcome === 'answered' &&
                  exchange.reply.cards.map((card, index) => (
                    <AssistantCard
                      card={card}
                      key={`${exchange.id}-${index}`}
                      onOpen={handleOpen}
                    />
                  ))}
              </section>
            ))}
            {ask.isPending && <p className={styles.muted}>{locale.sending}</p>}
            <div className={styles.suggestions}>
              {suggestions.map((id) => (
                <button
                  className={styles.suggestion}
                  disabled={ask.isPending}
                  key={id}
                  onClick={() => handleSuggestion(id)}
                  type="button"
                >
                  {SUGGESTION_LABEL[id]}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {view === 'ask' && (
        <form className={styles.composer} onSubmit={handleSubmit}>
          <Input
            aria-label={locale.placeholder}
            maxLength={ASSISTANT_QUESTION_MAX_LENGTH}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={locale.placeholder}
            value={draft}
          />
          <Button disabled={ask.isPending || draft.trim() === ''} type="submit">
            {locale.send}
          </Button>
        </form>
      )}
    </div>
  )
}
