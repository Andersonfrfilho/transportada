# Evidence — 347

## T001–T003 (2026-12-01)

- `@adatechnology/keycloak-jwt` 0.2.0 publicado (`npm view @adatechnology/keycloak-jwt dist-tags` → `latest: 0.2.0`), com `EdDSA` em `KEYCLOAK_JWT_ALGORITHMS` (adatechnology-packages#71).
- `bun test ./test/service-token.contract.test.ts ./test/authentication.contract.test.ts`: **57 pass, 0 fail** (3 testes novos: serviço e pessoa com EdDSA, `kid` trocado é 401).
- Com o `keycloak-jwt` 0.1.1 (sem EdDSA) o mesmo contrato falha inteiro: o verificador recusa a configuração `['RS256', 'EdDSA']`. Prova de que a dependência é necessária.
- `bun run test` da API com `.env.example`: 15.925 pass, 9 fail; as 9 falhas são `toll-booth-catalog-repository.integration.ts`, que precisa de Postgres (falha igual sem esta mudança).
- `bun run typecheck`, `eslint` dos arquivos alterados e `prettier --check`: limpos.
