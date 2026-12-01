/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */
import { randomBytes, randomInt } from 'node:crypto'

import type { RateLimitWindowStorePort } from '../../http/rate-limit-window.port.js'
import {
  issueLoginChallenge,
  LOGIN_CHALLENGE_MAX_NUMBER,
  LOGIN_CHALLENGE_TTL_SECONDS,
  verifyLoginChallengeProof,
  type LoginChallenge,
  type LoginChallengeProof,
} from '../domain/login-challenge.policy.js'

/** O balde de "já usado". O escopo não colide com nenhum teto de rota. */
export const LOGIN_CHALLENGE_SPENT_SCOPE = 'login-challenge-spent'

/**
 * A janela do "já usado" é o dobro da validade: o `salt` só vale `TTL` segundos, então uma janela
 * fixa desse tamanho cobre a vida inteira dele em no máximo duas janelas. O pior caso é a mesma
 * solução valer duas vezes quando a virada da janela cai no meio — o trabalho já foi pago uma vez
 * e o teto por IP e por identificador segue contando.
 */
const SPENT_WINDOW_SECONDS = LOGIN_CHALLENGE_TTL_SECONDS * 2

export type LoginChallengeRedemption = 'accepted' | 'rejected'

export type LoginChallengeService = {
  issue(): LoginChallenge
  /** Verifica e marca como gasto, nesta ordem: solução inválida nunca toca o banco. */
  redeem(proof: LoginChallengeProof): Promise<LoginChallengeRedemption>
}

type Dependencies = {
  readonly key: Uint8Array
  /** Só a chave opaca do `salt` chega ao banco, nunca o `salt` em claro. */
  readonly spentSubjectKey: (salt: string) => string
  readonly spentWindows: RateLimitWindowStorePort
  readonly now?: () => number
}

export function createLoginChallengeService({
  key,
  now = Date.now,
  spentSubjectKey,
  spentWindows,
}: Dependencies): LoginChallengeService {
  return {
    issue() {
      return issueLoginChallenge({
        key,
        nowSeconds: now() / 1000,
        randomHex: randomBytes(12).toString('hex'),
        secretNumber: randomInt(0, LOGIN_CHALLENGE_MAX_NUMBER + 1),
      })
    },
    async redeem(proof) {
      const verdict = verifyLoginChallengeProof({ key, nowSeconds: now() / 1000, proof })
      if (verdict !== 'valid') return 'rejected'

      const outcome = await spentWindows.consume({
        maxRequests: 1,
        scope: LOGIN_CHALLENGE_SPENT_SCOPE,
        subjectKey: spentSubjectKey(proof.salt),
        windowSeconds: SPENT_WINDOW_SECONDS,
      })
      return outcome.allowed ? 'accepted' : 'rejected'
    },
  }
}
