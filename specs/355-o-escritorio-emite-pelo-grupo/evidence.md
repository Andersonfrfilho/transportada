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
