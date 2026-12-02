# Evidência — 353

- API contrato: `bun --env-file=../../.env.test test --timeout 120000` — 16323 pass, 26 skip, 1 fail (teste de tempo
  `cargo-preview-workbook-dos`, alheio, passa isolado: `cargo-receiving.contract.test.ts` 427 pass / 0 fail).
- API integração: `contractor-portal`, `contractor-portal-end-to-end`, `contractor-portal-summary` — 10 pass / 0 fail.
- Portal: `bun run test` em `apps/frontend-client` — 186 pass / 0 fail; eslint limpo.
- Pendente: conferência em staging com volume real (T6).
- Revisão: cursor com `CHAVE_PATTERN` (caso alfanumérico no contrato); `issued_at` sem default no banco, sem escrita sub-milissegundo.
