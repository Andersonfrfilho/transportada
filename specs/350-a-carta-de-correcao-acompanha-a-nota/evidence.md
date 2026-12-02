# Evidência — Spec 350

## T1.1 — Consulta da carta vigente, rotas e selo (api-transportada)

Contrato antes do código: `test/nfe-correction-letters.contract.test.ts` (na lista do `test` do `package.json`) e
`test/integration/nfe-correction-letter.integration.ts` (na lista do `test:integration`).

- `bunx tsc --noEmit` (apps/api-transportada) → sem erros.
- `bun run lint` (apps/api-transportada) → `--max-warnings=0`, sem saída.
- `bun --env-file=../../.env.test test ./test/nfe-correction-letters.contract.test.ts` → 28 pass, 0 fail (mapper do XML, caso de uso
  CA02/CA06, rotas e cabeçalhos, 404 de outra viagem CA04, selo do motorista).
- `bun --env-file=../../.env.test test --timeout 120000` (contrato, suíte inteira) → 16270 pass, 26 skip, 1 fail:
  `cargo-preview-workbook-dos.contract.ts` (teto de memória medido com a suíte toda em paralelo); isolado, 10 pass / 0 fail.
- `bun --env-file=../../.env.test test --timeout 120000 ./test/integration/nfe-correction-letter.integration.ts` (Postgres local) →
  3 pass, 0 fail: CA03 (sequência 2 vence a 1 na consulta, no selo por id, no selo por chave e na listagem), isolamento por
  empresa, evento de outro tipo (`110111`) não vira carta, consulta do motorista pela nota da viagem.
- `./test/integration/nfe-document-output.integration.ts` (listagem de NF-e, regressão) → 1 pass.

Observação: este repositório não tem documento OpenAPI gerado nem teste "toda rota aparece no documento" (nenhum `openapi` em
`src/` ou `test/`); as seis rotas novas são cobertas pelo contrato de rotas acima (caminhos, método, política).

## T1.2 — DACCE em PDF

`domain/dacce-layout.policy.ts` + `infrastructure/dacce-pdf.gateway.ts` sobre `drawFiscalSheet`, ligado às rotas `/pdf`
(substitui o stub da T1.1). Teste: `test/nfe-correction-letters/dacce-pdf.contract.ts` (fixture sintética, CNPJ fictício).

- `bunx tsc --noEmit` e `bun run lint` (apps/api-transportada) → limpos.
- `bun --env-file=../../.env.test test ./test/nfe-correction-letters.contract.test.ts` → 36 pass, 0 fail (28 da T1.1 + 8 do layout e
  do PDF: folha, sigla, chave formatada, protocolo, correção e condições de uso, legenda de homologação, 1 página, código de barras,
  texto desenhado no papel, recusa de XML que não é carta).
- `bun --env-file=../../.env.test test --timeout 120000` (suíte de contrato inteira) → 16278 pass, 26 skip, 1 fail: o mesmo
  `cargo-preview-workbook-dos.contract.ts` (teto de memória sob suíte paralela; isolado passa, 10/10).
- PDF renderizado e conferido a olho (1 página A4): sigla DACCE, CNPJ do autor, chave e código de barras, protocolo do evento,
  número/série/sequência/data, texto da correção com quebra de linha e condições de uso.
