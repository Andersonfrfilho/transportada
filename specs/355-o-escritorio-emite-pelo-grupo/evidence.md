# Evidência — Feature 355

## 11/12/2026 — Spec redigida

- Levantamento do código: o fluxo de emissão da 144 só é registrado no hook da Meta (`main.ts:2656–2665`). O Evolution
  recebe só as ações de despesa (`main.ts:2698–2703`). A entrada de grupo reconhece só `fleet_driver_whatsapp_groups`
  (`drizzle-driver-whatsapp-group.repository.ts:62`). A 147 não está implementada. Não existe grupo de escritório.
- Decisões do Anderson na conversa: qualquer pessoa do grupo pede (D1), comando numa mensagem só (D5), fatura oferecida
  no fim do lote (D6), com as três travas (D2–D4).
- Nenhuma task executada.

## 11/12/2026 — T1.1 teste de migration primeiro

- Convenção do repo: teste de migration mora em `apps/api-transportada/test/database-migration/` (contrato estático
  `office-whatsapp-groups.static.contract.ts` + asserção contra Postgres `office-whatsapp-groups.assertion.ts`, ligada em
  `database-migration.integration.ts`, que o `db:test` roda), não em `test/integration/`. A asserção é a cabeça da cadeia
  de rollback (o rollback do "bound only" da 354 chama o dela primeiro). Tabelas esperadas em `support.ts`
  (`OFFICE_WHATSAPP_GROUP_TABLES`) e nome da migration na lista de `static-migration.contract.ts`.
- Cobre: `office_whatsapp_groups` (CHECK `@g.us`, único `(company_id, group_jid)`, FK composta do responsável, membership
  de outra empresa recusada), colunas novas do pedido (todas anuláveis, `channel` com padrão), CHECK de canal, telefone
  (só dígitos, 10–15), código de 4 caracteres, oferta; `evolution_group` exige grupo e telefone; índice parcial do código
  curto (aberto = `previewed|confirming|dispatched` ou oferta `offered`; livre em `expired` e `settled` com oferta
  vencida); rollback recusa com dado, desfaz e é idempotente.
- Vermelho antes da migration: `bun test ./test/database-migration.contract.test.ts` →
  `3 fail` (`office_whatsapp_groups migration is required` ×2 e a lista de migrations), 272 pass.
- Este commit fica vermelho de propósito; o verde é o T1.2.

## 11/12/2026 — T1.2 migration aditiva + schema Drizzle

- Migration `20261211191146_office_whatsapp_groups` (gerada por `drizzle-kit generate`, com `snapshot.json`; `rollback.sql`
  manual recusa com dado gravado). Schema: `src/database/office-whatsapp-group.schema.ts` (exportado em `database.schema.ts`)
  e colunas novas em `whatsapp-command.schema.ts`. Teste de colunas de `whatsapp_command_requests`
  (`test/whatsapp-command-schema/schema.contract.ts`) atualizado. `deploy/staging-refresh/prune-source.sql`: política
  `empty` para a tabela nova (o contrato do spec 291 quebrava sem ela). O espelho do worker não muda (só lê colunas da liquidação).
- `make migration-test BUN_VERSION=1.4.5` (o Makefile trava em Bun 1.3.14 e a máquina tem 1.4.5): 318 pass, 0 fail
  (migration + rollback + reapply; antes 317 pass, 1 fail por CHECK de `confirmed_at` no próprio teste, corrigido).
- `bun run typecheck` (raiz): exit 0. `bun run lint` (api): exit 0, 0 warnings.
- `bun run test` (api, script): 16837 pass, 35 skip, 0 fail.
- Integração: `.env.test` aponta para a infra dedicada (porta 65432, não está de pé e o MinIO é imagem privada); rodar
  `test:integration` com ele falha o banco inteiro (1844 fail por conexão, não por código). Rodado contra o Postgres local
  (`.env`, como faz a CI) após `make migrate`: whatsapp-command-repository, whatsapp-issuance-preview/confirm,
  whatsapp-command-settlement, whatsapp-command-driver, driver-whatsapp-group-repository,
  contractor-occurrence-group, migration-completeness → 30 pass, 3 skip (já skipados), 0 fail. A suíte inteira fica para a CI
  (8 shards).
