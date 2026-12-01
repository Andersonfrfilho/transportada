# Tasks

- [x] T001 Contrato com JWKS RSA + Ed25519 — `test/service-token.contract.test.ts` — EdDSA aceito para serviço e pessoa; `kid` trocado é 401
- [x] T002 `ACCEPTED_ACCESS_TOKEN_ALGORITHMS = ['RS256', 'EdDSA']` — `keycloak-jwt.gateway.ts`, `test/authentication.contract.test.ts`
- [x] T003 `@adatechnology/keycloak-jwt` 0.2.0 — `apps/api-transportada/package.json`, `bun.lock`
- [x] T004 Deploy em staging e roteiro de validação (login, refresh, worker com service account)
- [x] T005 P2: `eddsa-generated` + `defaultSignatureAlgorithm` pelo reconcile, por ambiente em `realm/signature-algorithm.json` (staging `EdDSA`, produção `RS256`) — `.github/scripts/keycloak-reconcile.sh`, `test/deploy/keycloak-realm.contract.ts`
- [ ] T006 P2 em produção (aprovação humana): `"production": "EdDSA"` em `realm/signature-algorithm.json`, num PR depois que a API com #1013 já estiver em produção (o reconcile roda antes do deploy da API no mesmo job). `rsa-generated` segue no JWKS
- [ ] T007 P3: remover `rsa-generated` e `RS256` da lista
