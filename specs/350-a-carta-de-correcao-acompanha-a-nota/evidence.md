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
