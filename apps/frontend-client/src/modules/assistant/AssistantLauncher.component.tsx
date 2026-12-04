/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { CountBadge } from '@/components/ui/count-badge'
import { Icon } from '@/components/ui/icon'
import type { PortalTarget } from '@/components/PortalHeader.component'
import type { PortalClient } from '@/modules/shared/portalClient.service'

import { AssistantSheet } from './AssistantSheet.component'
import locale from './assistant.locale.json'
import { countUnreadAnswers } from './assistant.service'
import { useAssistantQuestions } from './queries/assistant.query'

type AssistantLauncherProps = Readonly<{
  client: PortalClient
  onOpen: (target: PortalTarget) => void
}>

/** Botão do cabeçalho com o selo de respostas novas. Só é montado quando a empresa ligou o assistente. */
export function AssistantLauncher({ client, onOpen }: AssistantLauncherProps) {
  const [isOpen, setIsOpen] = useState(false)
  const questions = useAssistantQuestions(client, { enabled: true })
  const unreadCount = countUnreadAnswers(questions.data ?? [])
  const label =
    unreadCount > 0
      ? `${locale.launcher} (${unreadCount} ${locale.mine.unread.toLowerCase()})`
      : locale.launcher

  return (
    <>
      <Button
        aria-expanded={isOpen}
        aria-label={label}
        onClick={() => setIsOpen(true)}
        size="sm"
        type="button"
        variant="ghost"
      >
        <Icon name="message" />
        {locale.launcher}
        <CountBadge count={unreadCount} />
      </Button>
      {isOpen && (
        <AssistantSheet
          client={client}
          onClose={() => setIsOpen(false)}
          onOpen={onOpen}
          unreadCount={unreadCount}
        />
      )}
    </>
  )
}
