# Tasks

- [x] T001 Contrato com JWKS RSA + Ed25519 — `test/service-token.contract.test.ts` — EdDSA aceito para serviço e pessoa; `kid` trocado é 401
- [x] T002 `ACCEPTED_ACCESS_TOKEN_ALGORITHMS = ['RS256', 'EdDSA']` — `keycloak-jwt.gateway.ts`, `test/authentication.contract.test.ts`
- [x] T003 `@adatechnology/keycloak-jwt` 0.2.0 — `apps/api-transportada/package.json`, `bun.lock`
- [ ] T004 Deploy em staging e roteiro de validação (login, refresh, worker com service account)
- [ ] T005 P2: `eddsa-generated` no `deploy/keycloak/realm.json` + reconcile, staging primeiro
- [ ] T006 P2 em produção (aprovação humana); `rsa-generated` passivo por 24 h
- [ ] T007 P3: remover `rsa-generated` e `RS256` da lista
