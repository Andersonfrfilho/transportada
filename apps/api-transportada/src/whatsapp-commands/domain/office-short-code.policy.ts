/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Spec 355 (D4): o código curto da prévia do grupo do escritório. Puro: o gerador de bytes é injetado (produção usa
 * `crypto.getRandomValues`), para o teste fixar o resultado e o repositório poder forçar colisão.
 */
import { OFFICE_SHORT_CODE_ALPHABET, OFFICE_SHORT_CODE_LENGTH } from './office-command.constant.js'

export type OfficeShortCodeRandom = (size: number) => Uint8Array

const ALPHABET_SIZE = OFFICE_SHORT_CODE_ALPHABET.length
/** Maior múltiplo do alfabeto que cabe num byte: acima dele o módulo favoreceria as primeiras letras. */
const UNBIASED_LIMIT = 256 - (256 % ALPHABET_SIZE)
const MAX_RANDOM_ROUNDS = 16
const SHORT_CODE_PATTERN = new RegExp(
  `^[${OFFICE_SHORT_CODE_ALPHABET}]{${OFFICE_SHORT_CODE_LENGTH}}$`,
)

export function generateOfficeShortCode(random: OfficeShortCodeRandom): string {
  let code = ''
  for (
    let round = 0;
    round < MAX_RANDOM_ROUNDS && code.length < OFFICE_SHORT_CODE_LENGTH;
    round += 1
  ) {
    for (const byte of random(OFFICE_SHORT_CODE_LENGTH * 2)) {
      if (byte >= UNBIASED_LIMIT) continue
      code += OFFICE_SHORT_CODE_ALPHABET[byte % ALPHABET_SIZE]
      if (code.length === OFFICE_SHORT_CODE_LENGTH) return code
    }
  }
  throw new Error('OFFICE_SHORT_CODE_RANDOM_UNUSABLE')
}

export function generateOfficeShortCodeFromCrypto(): string {
  return generateOfficeShortCode((size) => crypto.getRandomValues(new Uint8Array(size)))
}

/** O que o escritório digitou: maiúscula, sem espaço nas pontas; `undefined` se não é um código do alfabeto. */
export function normalizeOfficeShortCode(raw: string): string | undefined {
  const code = raw.trim().toUpperCase()
  return SHORT_CODE_PATTERN.test(code) ? code : undefined
}
