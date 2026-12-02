# Evidência — Spec 352

Ambiente local: Bun 1.4.5 (o projeto fixa 1.3.14) — falhas de bigint-como-string em integração, se aparecerem, são do ambiente.

## T1.1 / T1.4 — regra e HTTP

- `bun --env-file=../../.env.test test ./test/fleet-domain.contract.test.ts` → 168 pass / 0 fail (inclui `driver-score-gains.contract.ts`).
- `./test/fleet-http.contract.test.ts` → 149 pass / 0 fail (`gains` na ficha).

## T1.2 — migration

- `test/database-migration/driver-score-gains.static.contract.ts` (aditiva, nomes de constraint ≤ 63, rollback espelha a migration).
- `DRIZZLE_TEST_DATABASE_URL` apontando o Postgres de teste: `bun test ./test/database-migration.contract.test.ts` → 262 pass / 0 fail
  (aplica, restringe, desfaz e reaplica). A 1ª tentativa falhou por nome errado de constraint no rollback; corrigido.
  `make migration-test` não rodou (sobe o Postgres de dev, que o Bun local 1.4.5 recusa); o equivalente foi `db:test` com o Postgres de teste.

## T1.3 — SQL

- `test/integration/driver-score.integration.ts` → 18 pass / 0 fail (5 novos: fluxo na ordem por SQL, foto sem posição, compensação,
  WhatsApp, só WhatsApp = null).

## Gates

- `bun run typecheck` (raiz) → 0 erros.
- API `bun --env-file=../../.env.test run test` → 16323 pass / 26 skip, 1 fail (lista de migrations, corrigida depois; reexecutado o arquivo: verde).
- eslint nos arquivos tocados (API e painel) → 0 erros (3 avisos antigos em `FreightRegion*`).
- `frontend-transportada`: `bun test ./test/fleet.contract.test.ts ./test/trip.contract.test.ts` → 3960 pass / 0 fail; `bun run test` → 0 fail.
- `frontend-driver`: `bun run test` → 2411 pass / 0 fail.
- Integração dos 29 arquivos que tocam nota/configuração: ver abaixo.

## Integração (29 arquivos que tocam nota/configuração)

- 1ª rodada: 204 pass / 5 fail. As 5 eram expectativas numéricas de nota sem ganho (4 testes de isolamento de prazo/feriado/consultas
  zerados nos ganhos, e `me-trip` ajustado para `95 + ganhos`) e uma regressão real: os dois `exists` de `buildFlowInOrderSql` eram
  criados por `database.select`, que o contador de consultas conta (+2). Trocado por `QueryBuilder` (não executa, não passa pelo
  `database`); custo fixo de consultas voltou (`driver-current-trip-query-count`, `driver-holiday-independence` verdes).
- Reexecutados após os ajustes: `driver-score` + `delivery-deadline-driver-independence` 19 pass / 0 fail; `driver-holiday-independence`,
  `driver-current-trip-query-count`, `driver-current-trip-holiday-warnings` 12 pass / 0 fail; `me-trip -t "registro tardio"` verde.
- Nenhuma falha de bigint-como-string do Bun 1.4.5 apareceu nesses arquivos.
