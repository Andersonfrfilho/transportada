import { describe, expect, test } from 'bun:test'

/**
 * A barra de navegação não quebrava linha: em 390px o "Sair" terminava fora da tela e o documento
 * inteiro ganhava rolagem horizontal (`scrollWidth` 424, medido em 25/09/2026 na primeira tela).
 * Esta app não tem teste de tela, então o que se prende é o CSS que impede a volta do defeito.
 */

const STYLESHEET_PATH = new URL('../../src/styles/index.css', import.meta.url).pathname
const MAIN_PATH = new URL('../../src/main.tsx', import.meta.url).pathname

function readRule(stylesheet: string, selector: string): string {
  const ruleStart = stylesheet.indexOf(`${selector} {`)
  if (ruleStart === -1) return ''
  return stylesheet.slice(ruleStart, stylesheet.indexOf('}', ruleStart))
}

const HEADER_PATH = new URL('../../src/components/PortalHeader.component.tsx', import.meta.url)
  .pathname

describe('navegação do portal no celular', () => {
  test('as abas rolam dentro da própria faixa em vez de empurrar a página para o lado', async () => {
    const stylesheet = await Bun.file(STYLESHEET_PATH).text()
    const rule = readRule(stylesheet, '.portal-header__tabs')

    expect(rule).toContain('display: flex')
    expect(rule).toContain('overflow-x: auto')
  })

  test('o "Sair" fica no grupo da conta, separado das abas, sem esconder item nenhum', async () => {
    const [stylesheet, main, header] = await Promise.all([
      Bun.file(STYLESHEET_PATH).text(),
      Bun.file(MAIN_PATH).text(),
      Bun.file(HEADER_PATH).text(),
    ])

    expect(readRule(stylesheet, '.portal-header__bar')).toContain('justify-content: space-between')
    expect(readRule(stylesheet, '.portal-header__name')).toContain('text-overflow: ellipsis')
    expect(main).toContain('<PortalHeader')
    expect(header).toContain('className="portal-header__account"')
    expect(stylesheet).not.toMatch(/\.portal-header[\w-]*\s*\{[^}]*display:\s*none/u)
  })

  test('responsividade só acrescenta por min-width, nunca remove por max-width', async () => {
    const stylesheet = await Bun.file(STYLESHEET_PATH).text()

    expect(stylesheet).not.toMatch(/@media[^{]*max-width/u)
  })
})
