/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 */

/** Chave de acesso fictícia: série `001`, número `000000001`. */
export const SYNTHETIC_CORRECTION_LETTER_ACCESS_KEY = '35260712345678000199550010000000011000000013'

export type SyntheticCorrectionLetterXmlOptions = {
  readonly environment?: '1' | '2'
  /** `false` é o XML do evento avulso, sem o retorno da SEFAZ. */
  readonly envelope?: boolean
  readonly namespace?: boolean
  readonly sequence?: number
  readonly text?: string
}

/** Uma CC-e mínima (`procEventoNFe`), com o que o DACCE imprime e nada além. */
export function buildSyntheticCorrectionLetterXml(
  options: SyntheticCorrectionLetterXmlOptions = {},
): string {
  const sequence = options.sequence ?? 1
  const namespace = options.namespace === false ? '' : ' xmlns="http://www.portalfiscal.inf.br/nfe"'
  const text =
    options.text ?? 'Onde se le Transportadora Errada Ltda, leia-se Transportadora Certa Ltda.'
  const event = `<evento versao="1.00"${namespace}>
    <infEvento Id="ID110110${SYNTHETIC_CORRECTION_LETTER_ACCESS_KEY}${String(sequence).padStart(2, '0')}">
      <cOrgao>35</cOrgao>
      <tpAmb>${options.environment ?? '1'}</tpAmb>
      <CNPJ>12345678000199</CNPJ>
      <chNFe>${SYNTHETIC_CORRECTION_LETTER_ACCESS_KEY}</chNFe>
      <dhEvento>2026-12-01T10:30:00-03:00</dhEvento>
      <tpEvento>110110</tpEvento>
      <nSeqEvento>${sequence}</nSeqEvento>
      <verEvento>1.00</verEvento>
      <detEvento versao="1.00">
        <descEvento>Carta de Correcao</descEvento>
        <xCorrecao>${text}</xCorrecao>
        <xCondUso>A Carta de Correcao e disciplinada pelo paragrafo 1o-A do art. 7o do Convenio S/N, de 15 de dezembro de 1970.</xCondUso>
      </detEvento>
    </infEvento>
  </evento>`
  if (options.envelope === false) return `<?xml version="1.0" encoding="UTF-8"?>\n${event}`

  return `<?xml version="1.0" encoding="UTF-8"?>
<procEventoNFe versao="1.00"${namespace}>
  ${event}
  <retEvento versao="1.00">
    <infEvento>
      <tpAmb>${options.environment ?? '1'}</tpAmb>
      <cStat>135</cStat>
      <xMotivo>Evento registrado e vinculado a NF-e</xMotivo>
      <chNFe>${SYNTHETIC_CORRECTION_LETTER_ACCESS_KEY}</chNFe>
      <tpEvento>110110</tpEvento>
      <nSeqEvento>${sequence}</nSeqEvento>
      <dhRegEvento>2026-12-01T10:31:07-03:00</dhRegEvento>
      <nProt>135260000000777</nProt>
    </infEvento>
  </retEvento>
</procEventoNFe>`
}
