/* Copyright (c) 2026 Ada Technology. MIT License. */
import { useEffect, useState } from 'react'

import type { NfeXmlOutboxItem } from '../shared/nfeXml.types'
import { getNfeXmlRuntime } from '../shared/nfeXmlInstance.service'

/** Os envios desta nota que ainda esperam sinal (`queued`) ou foram recusados (`failed`). */
export function useNfeXmlPending(documentId: string): readonly NfeXmlOutboxItem[] {
  const [items, setItems] = useState<readonly NfeXmlOutboxItem[]>([])

  useEffect(() => {
    const { outbox } = getNfeXmlRuntime()
    let isActive = true
    function refresh(): void {
      outbox
        .listPending()
        .then((pending) => {
          if (isActive) setItems(pending.filter((item) => item.request.documentId === documentId))
        })
        .catch(() => undefined)
    }
    refresh()
    const unsubscribe = outbox.subscribe(refresh)
    return () => {
      isActive = false
      unsubscribe()
    }
  }, [documentId])

  return items
}
