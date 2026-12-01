# Evidence — 347

## T001–T003 (2026-12-01)

- `@adatechnology/keycloak-jwt` 0.2.0 publicado (`npm view @adatechnology/keycloak-jwt dist-tags` → `latest: 0.2.0`), com `EdDSA` em `KEYCLOAK_JWT_ALGORITHMS` (adatechnology-packages#71).
- `bun test ./test/service-token.contract.test.ts ./test/authentication.contract.test.ts`: **57 pass, 0 fail** (3 testes novos: serviço e pessoa com EdDSA, `kid` trocado é 401).
- Com o `keycloak-jwt` 0.1.1 (sem EdDSA) o mesmo contrato falha inteiro: o verificador recusa a configuração `['RS256', 'EdDSA']`. Prova de que a dependência é necessária.
- `bun run test` da API com `.env.example`: 15.925 pass, 9 fail; as 9 falhas são `toll-booth-catalog-repository.integration.ts`, que precisa de Postgres (falha igual sem esta mudança).
- `bun run typecheck`, `eslint` dos arquivos alterados e `prettier --check`: limpos.

## T005 (2026-12-01)

- Contrato `test/deploy/keycloak-realm.contract.ts`: **31 pass, 0 fail**, 9 novos em "assinatura EdDSA" (cria a chave acima da RSA e troca o padrão; idempotente; nunca DELETE; produção não muda; volta a RS256; PUT que não grava reprova; chave fora do JWKS reprova; ambiente sem declaração reprova antes de escrever). Com o script de `staging` antes da mudança, 6 dos 9 falham.
- **Keycloak 26.5.2 real** (distribuição do Maven Central, `start-dev`, realm importado de `deploy/keycloak/realm.json`, `sslRequired` relaxado só nessa cópia descartável), rodando o script de verdade com `railway` de mentira:
  - 1ª execução em `staging`: cria `eddsa-generated`, `RS256 → EdDSA`, a tela de login segue com o tema. 2ª execução: nenhuma escrita.
  - `production` (RS256) volta o padrão sem remover a chave Ed25519; `staging` de novo reaproveita a chave existente.
  - Token de senha, refresh de um token emitido em RS256, e `client_credentials` do `transportada-worker`: todos saem `alg: EdDSA` depois da troca.
  - JWKS depois da troca: `OKP/Ed25519/sig`, `RSA/RS256/sig` e `RSA/RSA-OAEP/enc`.
  - `@adatechnology/keycloak-jwt` 0.2.0 contra o JWKS real, audiência `transportada-api`: com `['RS256', 'EdDSA']` o token do worker emitido antes da troca (RS256) e o de depois (EdDSA) são válidos; com só `['RS256']` (a API sem #1013) o EdDSA é recusado com `TOKEN_ALGORITHM_REJECTED`. Por isso a troca de cada ambiente vem depois do deploy da API.
- `bun run typecheck` e `eslint` do contrato: limpos.

## T004 (2026-12-01)

- Deploy de staging do #1016 (run 46558550840, verde). O passo "Reconciliar realm" registrou: `criando a chave eddsa-generated (Ed25519)`, `defaultSignatureAlgorithm 'RS256' → 'EdDSA'`, `assina com EdDSA` (com o JWKS conferido no ar) e o tema de login intacto.
- O log HTTP da API de staging (Railway) mostra o `/health/ready` em 200. O worker recebe 401 a cada 5 min em `/driver-stop-reminders/*` e `/trips/*/proof/review/automatic`, **igual antes da troca** (desde pelo menos 01:05 UTC). Não é desta spec e ficou registrado para investigar à parte.

## T006 (2026-12-01)

- Aprovado pelo Anderson em duas etapas: (1) a API com EdDSA na `main` (#1017, cherry-pick do #1013) e (2) `"production": "EdDSA"` depois de a API estar no ar.
- O contrato do reconcile passa a exercitar a volta a RS256 por um arquivo próprio (`KEYCLOAK_SIGNATURE_ALGORITHM_FILE`), sem depender do que os ambientes declaram: 31 pass.
