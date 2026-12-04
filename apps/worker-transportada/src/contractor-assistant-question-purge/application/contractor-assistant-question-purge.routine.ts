/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import type {
  JobRoutine,
  JobRoutineContext,
  JobRoutineResult,
} from '../../job-run/application/job-routine.port.js'
import { safeLogInfo } from '../../logging/safe-logger.service.js'
import type { JobOutcome } from '../../shared/job-catalog.constant.js'
import type { WorkerLogger } from '../../shared/worker.types.js'
import {
  CONTRACTOR_ASSISTANT_QUESTION_PURGE_BATCH_SIZE,
  CONTRACTOR_ASSISTANT_QUESTION_PURGE_MAX_BATCHES,
  resolveContractorAssistantQuestionPurgeCutoff,
} from '../domain/contractor-assistant-question-purge.constant.js'
import type { PurgeHandledContractorAssistantQuestions } from './contractor-assistant-question-purge.port.js'

const COMPLETED_OUTCOME: JobOutcome = 'succeeded'

export type ContractorAssistantQuestionPurgeRoutineDependencies = {
  readonly logger: WorkerLogger
  readonly now: () => Date
  readonly purge: PurgeHandledContractorAssistantQuestions
}

/**
 * Spec 354 T4.8: mesmo desenho das outras varreduras de retenção — lotes, teto e parada no limite do lote. A trava
 * consultiva é a do relógio de rotinas (uma execução aberta por job). Só contagens no log: nenhum texto, id nem empresa.
 */
export function createContractorAssistantQuestionPurgeRoutine(
  dependencies: ContractorAssistantQuestionPurgeRoutineDependencies,
): JobRoutine {
  return { run: (context) => runCycle({ context, dependencies }) }
}

async function runCycle(input: {
  readonly context: JobRoutineContext
  readonly dependencies: ContractorAssistantQuestionPurgeRoutineDependencies
}): Promise<JobRoutineResult> {
  const { context, dependencies } = input
  const before = resolveContractorAssistantQuestionPurgeCutoff(dependencies.now())
  let deleted = 0
  let batches = 0

  while (batches < CONTRACTOR_ASSISTANT_QUESTION_PURGE_MAX_BATCHES && !context.isStopRequested()) {
    const removed = await dependencies.purge({
      before,
      limit: CONTRACTOR_ASSISTANT_QUESTION_PURGE_BATCH_SIZE,
    })
    if (removed === 0) break
    deleted += removed
    batches += 1
  }

  safeLogInfo({
    logger: dependencies.logger,
    message: 'contractor_assistant_question_purge_cycle_finished',
    metadata: {
      batches,
      correlationId: context.correlationId,
      deleted,
      executionId: context.executionId,
      exhausted: batches >= CONTRACTOR_ASSISTANT_QUESTION_PURGE_MAX_BATCHES,
    },
  })

  return { counters: { batches, deleted }, outcome: COMPLETED_OUTCOME }
}
