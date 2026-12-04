/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 354 T4.8: a rotina diária apaga só a pergunta tratada há mais de 180 dias, em lotes e com teto, e o log leva só
 * contagens.
 */
import { describe, expect, test } from 'bun:test'

import type { JobRoutineContext } from '../../src/job-run/application/job-routine.port.js'
import { createContractorAssistantQuestionPurgeRoutine } from '../../src/contractor-assistant-question-purge/application/contractor-assistant-question-purge.routine.js'
import {
  CONTRACTOR_ASSISTANT_QUESTION_PURGE_BATCH_SIZE,
  CONTRACTOR_ASSISTANT_QUESTION_PURGE_MAX_BATCHES,
  CONTRACTOR_ASSISTANT_QUESTION_RETENTION_DAYS,
  resolveContractorAssistantQuestionPurgeCutoff,
} from '../../src/contractor-assistant-question-purge/domain/contractor-assistant-question-purge.constant.js'

const NOW = new Date('2026-12-03T12:00:00.000Z')
const DAY_MS = 86_400_000

function context(isStopRequested = () => false): JobRoutineContext {
  return {
    correlationId: 'c',
    executionId: 'e',
    isStopRequested,
    job: 'contractor-assistant-question.purge',
    origin: 'schedule',
  }
}

function build(removals: readonly number[]) {
  const calls: { before: Date; limit: number }[] = []
  const logs: unknown[] = []
  const logger = {
    debug: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
    error: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
    info: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
    warn: (message: string, metadata?: unknown) => logs.push({ message, metadata }),
  }
  let index = 0
  const routine = createContractorAssistantQuestionPurgeRoutine({
    logger: logger as never,
    now: () => NOW,
    purge: async (input) => {
      calls.push({ ...input })
      const removed = removals[index] ?? 0
      index += 1
      return removed
    },
  })
  return { calls, logs, routine }
}

describe('expurgo das perguntas do portal tratadas (spec 354 T4.8)', () => {
  test('o corte é exatamente 180 dias antes de agora', () => {
    expect(CONTRACTOR_ASSISTANT_QUESTION_RETENTION_DAYS).toBe(180)
    expect(resolveContractorAssistantQuestionPurgeCutoff(NOW).getTime()).toBe(
      NOW.getTime() - 180 * DAY_MS,
    )
  })

  test('apaga em lotes até o lote vazio e informa só contagens', async () => {
    const { calls, logs, routine } = build([500, 120, 0])
    const result = await routine.run(context())
    expect(result).toEqual({ counters: { batches: 2, deleted: 620 }, outcome: 'succeeded' })
    expect(calls).toHaveLength(3)
    expect(calls[0]).toEqual({
      before: new Date(NOW.getTime() - 180 * DAY_MS),
      limit: CONTRACTOR_ASSISTANT_QUESTION_PURGE_BATCH_SIZE,
    })
    expect(JSON.stringify(logs)).toContain('contractor_assistant_question_purge_cycle_finished')
    expect(JSON.stringify(logs)).not.toContain('text')
  })

  test('respeita o teto de lotes e o pedido de parada', async () => {
    const endless = build(Array.from({ length: 500 }, () => 1))
    const capped = await endless.routine.run(context())
    expect(capped.counters.batches).toBe(CONTRACTOR_ASSISTANT_QUESTION_PURGE_MAX_BATCHES)
    const stopped = build([5, 5])
    const result = await stopped.routine.run(context(() => true))
    expect(result.counters.batches).toBe(0)
    expect(stopped.calls).toEqual([])
  })
})
