/* Copyright (c) 2026 Ada Technology. MIT License. */
/**
 * Spec 348 D27: o captcha do passo do identificador é uma prova de trabalho da nossa API, no formato
 * do Altcha — nenhum script nem origem de terceiro, e nada a clicar. O navegador pede um desafio,
 * acha o número cujo SHA-256 é o publicado e devolve a solução junto com o identificador. Sem a
 * solução o servidor não resolve CPF, CNPJ nem telefone (o e-mail segue entrando pelo Keycloak).
 *
 * Mesmo arquivo nas três apps que têm o login por identificador (painel, portal e motorista), cópia
 * por valor: nenhuma app importa código de outra.
 */
export type LoginChallengeProof = {
  readonly number: number
  readonly salt: string
  readonly signature: string
}

type LoginChallenge = {
  readonly challenge: string
  readonly maxNumber: number
  readonly salt: string
  readonly signature: string
}

/** Teto de segurança do lado do navegador: um desafio maior que isso não é nosso. */
const MAX_ACCEPTED_NUMBER = 1_000_000
/** Hashes em paralelo por rodada: o `digest` é assíncrono e o navegador os espalha. */
const BATCH_SIZE = 256

/** `undefined` quando o desafio não chega ou não fecha: o login segue sem prova, como antes. */
export async function solveLoginChallenge(
  apiBaseUrl: string,
): Promise<LoginChallengeProof | undefined> {
  try {
    const response = await fetch(`${apiBaseUrl}/login-challenges`, { method: 'POST' })
    if (!response.ok) return undefined

    const challenge = readChallenge(await response.json())
    if (challenge === undefined) return undefined

    const number = await findNumber(challenge)
    return number === undefined
      ? undefined
      : { number, salt: challenge.salt, signature: challenge.signature }
  } catch {
    return undefined
  }
}

async function findNumber(challenge: LoginChallenge): Promise<number | undefined> {
  const encoder = new TextEncoder()
  for (let start = 0; start <= challenge.maxNumber; start += BATCH_SIZE) {
    const end = Math.min(start + BATCH_SIZE - 1, challenge.maxNumber)
    const candidates = Array.from({ length: end - start + 1 }, (_, index) => start + index)
    const hashes = await Promise.all(
      candidates.map((number) =>
        crypto.subtle.digest('SHA-256', encoder.encode(`${challenge.salt}${number}`)),
      ),
    )
    const found = hashes.findIndex((hash) => toHex(hash) === challenge.challenge)
    if (found !== -1) return candidates[found]
  }
  return undefined
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function readChallenge(payload: unknown): LoginChallenge | undefined {
  if (typeof payload !== 'object' || payload === null || !('data' in payload)) return undefined
  const data: unknown = payload.data
  if (
    typeof data !== 'object' ||
    data === null ||
    !('challenge' in data) ||
    !('maxNumber' in data) ||
    !('salt' in data) ||
    !('signature' in data) ||
    typeof data.challenge !== 'string' ||
    typeof data.maxNumber !== 'number' ||
    typeof data.salt !== 'string' ||
    typeof data.signature !== 'string' ||
    !Number.isInteger(data.maxNumber) ||
    data.maxNumber < 0 ||
    data.maxNumber > MAX_ACCEPTED_NUMBER
  ) {
    return undefined
  }
  return {
    challenge: data.challenge,
    maxNumber: data.maxNumber,
    salt: data.salt,
    signature: data.signature,
  }
}
