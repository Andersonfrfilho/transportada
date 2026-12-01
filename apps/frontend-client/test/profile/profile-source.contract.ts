import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'

const PAGE = readFileSync('src/modules/profile/Profile.page.tsx', 'utf8')
/** Sem comentários: a explicação da regra pode citar o que a regra proíbe. */
const PICTURE = readFileSync('src/modules/profile/ProfilePicture.component.tsx', 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
)

describe('a página Meu perfil usa o padrão do portal (spec 348 T10)', () => {
  test('nenhum campo ou botão com estilo próprio', () => {
    expect(PAGE).not.toMatch(/<select\b/)
    expect(PAGE).not.toMatch(/<button\b/)
    expect(PAGE).not.toMatch(/<textarea\b/)
    /** O único `<input` cru é o seletor de arquivo, escondido; o campo visível é o `Input` do design system. */
    expect(PAGE.match(/<input\b/g)?.length).toBe(1)
    expect(PAGE).toContain('type="file"')
  })

  test('a foto é desenhada num canvas, sem blob: no img-src', () => {
    expect(PICTURE).toContain('createImageBitmap')
    expect(PICTURE).not.toMatch(/<img\b/)
    expect(PICTURE).not.toContain('createObjectURL')
  })

  test('a troca de senha vai ao provedor de login, nunca por campo nesta tela', () => {
    expect(PAGE).toContain('changePassword()')
    expect(PAGE).not.toMatch(/type="password"/)
  })

  test('nenhuma URL de terceiro na página', () => {
    expect(PAGE).not.toContain('https://')
    expect(PICTURE).not.toContain('https://')
  })
})
