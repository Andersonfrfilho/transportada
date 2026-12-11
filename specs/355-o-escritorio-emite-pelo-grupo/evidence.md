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

## 11/12/2026 — T1.3 um grupo, um dono, três tabelas

- A trava `lockWhatsappGroupIdentity` já é por `(empresa, grupo)` e vale para qualquer escritor; o "um dono" mora nos
  `find…Owner` que cada escritor chama depois dela. Novo: `findWhatsappGroupOfficeOwner` e `findWhatsappGroupNonOfficeOwner`
  (motorista ou contratante; é o que o cadastro do escritório da T2.2 chama depois da trava). O cadastro de motorista
  (`FleetDriverWhatsappGroupTakenByOfficeError`, 409 `FLEET_DRIVER_WHATSAPP_GROUP_TAKEN_BY_OFFICE`) e o canal da contratante
  (`ContractorOccurrenceGroupTakenError('office')`, mesmo código `CONTRACTOR_OCCURRENCE_GROUP_TAKEN`) passam a recusar o
  grupo do escritório. Texto do locale do painel (pt/en) cita o escritório.
- Teste: `test/integration/whatsapp-group-identity.integration.ts` (na lista do `package.json`): escritório→motorista e
  →contratante recusados; motorista e contratante→escritório recusados; remover libera; disputa simultânea dos três
  (`['ok','taken','taken']`). ⚠️ Escritório→outros usa uma transação de teste idêntica à do futuro cadastro (o repositório
  só nasce na T2.2): o teste do repositório real (`drizzle-office-whatsapp-group.repository`) precisa repetir os dois sentidos.
- `bun --env-file=… test` nos 3 arquivos de grupo (whatsapp-group-identity, driver-whatsapp-group-repository,
  contractor-occurrence-group), contra o Postgres local com `.env`: 14 pass, 0 fail (os 3 novos rodaram, não foram skipped).
- `bun run typecheck`: exit 0. `bun run lint` (api): exit 0. `bun run test` (api): 16837 pass, 35 skip, 0 fail. O comando
  cru `bun --env-file=../../.env.test test --timeout 120000` dá 10 fail alheios (9 de "toll booth catalog repository" e 1 de
  "planilha hostil", fora da lista do script e sem o banco do `.env.test`); nenhum toca esta task.
- Integração completa (`test:integration`) não rodou aqui: o `.env.test` aponta para a infra dedicada (65432, imagem
  privada do MinIO) e a suíte inteira leva horas na máquina carregada; a CI a roda em 8 shards.

## T2.1 — Contratos do cadastro do grupo do escritório

- Arquivos: `apps/api-transportada/test/office-whatsapp-groups.contract.test.ts` (entrypoint fino),
  `test/office-whatsapp-groups/office-whatsapp-group.{routes,use-case}.contract.ts` e o dublê
  `test/fixtures/office-whatsapp-groups.fixture.ts` (repositório em memória com duas empresas, auditoria gravada, roteador
  que pode recusar a autenticação).
- Cobertura: 401 e 403 (`settings.manage`) nas cinco rotas sem tocar nada; `.strict()` (inclui `companyId` no corpo) → 400;
  `groupJid` fora de `@g.us` → 400; 201 no POST com `companyId`/`createdByUserId` do contexto; 409 com dono motorista,
  contratante ou outro escritório; 422 `OFFICE_GROUP_RESPONSIBLE_INVALID` no POST e no PATCH; PATCH `enabled:false` desliga sem
  apagar; DELETE 204; tenant negativo (PATCH/DELETE de grupo de outra empresa e de id inexistente → 404 sem vazar o `@g.us`);
  auditoria `office_whatsapp_group.created|updated|deleted` com ator/empresa/linha e sem telefone; leitura e recusa não auditam.
- **Contrato que a T2.2 deve honrar (nomes)**: `src/office-whatsapp-groups/application/office-whatsapp-group.use-case.ts`
  exporta `createOfficeWhatsappGroupUseCase({ audit: { record }, listEvolutionGroups, repository })` (métodos `list`,
  `listAvailable`, `create`, `update`, `remove`) e os tipos `OfficeWhatsappGroupRepositoryPort` (`create`, `findOwner` →
  `'driver'|'contractor'|'office'|null`, `isEligibleResponsible`, `list`, `remove`/`update` → view ou `null`),
  `OfficeWhatsappGroupView` e `OfficeWhatsappGroupAuditEvent` (`action`, `actorUserId`, `companyId`, `entityId`);
  `presentation/office-whatsapp-group.routes.ts` exporta `createOfficeWhatsappGroupRoutes({ useCase })`.
- Falha esperada (módulo de produção ausente): `bun test ./test/office-whatsapp-groups.contract.test.ts` →
  `Cannot find module '../../src/office-whatsapp-groups/application/office-whatsapp-group.use-case.js'`, 0 pass, 1 error.
  `bun run typecheck` falha só por esses imports ausentes (esperado).
- Lista do `package.json`: **não** alterada. O entrypoint vermelho de propósito quebraria o script `test` inteiro; a T2.2
  o adiciona à lista no mesmo commit que o deixa verde.

## T2.2 — Cadastro do grupo do escritório (domínio, repositório, casos de uso e rotas)

- Módulo `apps/api-transportada/src/office-whatsapp-groups/`: `domain/office-whatsapp-group.error.ts` (409
  `OFFICE_WHATSAPP_GROUP_TAKEN` com `owner`, 422 `OFFICE_GROUP_RESPONSIBLE_INVALID`, 404 `OFFICE_WHATSAPP_GROUP_NOT_FOUND`),
  `application/office-whatsapp-group.use-case.ts` (`createOfficeWhatsappGroupUseCase`: `list`, `listAvailable`, `create`,
  `update`, `remove`), `infrastructure/drizzle-office-whatsapp-group.repository.ts` (`DrizzleOfficeWhatsappGroupRepository`:
  trava de identidade, motorista/contratante e `unique` na mesma transação do insert; `cte.submit` via
  `DrizzleMembershipRepository` + `resolveCompanyPermissions`), `presentation/office-whatsapp-group.{routes,schema}.ts`.
- Rotas em `/v1/office-whatsapp-groups*` (o contrato da T2.1 e o plan usam o prefixo `/v1`; as rotas do `main.ts` ainda não o
  usam, ver nota abaixo). Itens `:id` com `pathParameterFormat: 'raw'`, senão o roteador responde 404 para id que não é uuid em
  vez do 400 que o contrato pede.
- Contrato da T2.1 verde: `bun test ./test/office-whatsapp-groups.contract.test.ts` → 31 pass, 0 fail (antes: módulo ausente).
  Entrypoint incluído na lista `test` do `package.json`.
- Teste de integração contra o Postgres real (`test/integration/whatsapp-group-identity.integration.ts`, na lista): o
  `registerOffice` deixou de ser uma cópia da transação e passa a chamar `DrizzleOfficeWhatsappGroupRepository.create`. Cobre
  escritório→motorista, escritório→contratante, motorista→escritório, contratante→escritório, remover libera e disputa simultânea
  (`['ok','taken','taken']`).
  `bun --env-file=../../.env test --timeout 120000` nos 3 arquivos de grupo (whatsapp-group-identity,
  driver-whatsapp-group-repository, contractor-occurrence-group) → 14 pass, 0 fail, 0 skip. Postgres: container
  `transportada-local-postgres-1` (127.0.0.1:55432), tabela `office_whatsapp_groups` presente.
- Ajustes no dublê da T2.1 (sem mudar nenhum caso): `OfficeWhatsappGroupView` sem `readonly` (o dublê atualiza `enabled` e
  `responsibleUserId` nas linhas em memória; erro de tipo `TS2540`); `strip` sem variável não usada (lint
  `no-unused-vars`).
- Gates: `bun run typecheck` (raiz) → exit 0. `bun run lint` (api) → exit 0. `bunx prettier --write` nos arquivos alterados.
  `bun run test` (api, script do `package.json`) → 16903 tests em 239 arquivos, 9 fail, todos em "toll booth catalog repository
  (spec 154, T201)", o mesmo grupo alheio de T1.3 (depende do banco do `.env.test`, não tocado aqui).
- Pendência para a T4 (painel): o contrato fixa `/v1/office-whatsapp-groups`. Nenhuma outra rota do `main.ts` tem `/v1`, e o
  cliente do painel monta a base sem ele: a tela de cadastro precisa chamar com `/v1` (ou o prefixo sai do contrato).

## T2.3 — Injeção em `main.ts` e auditoria `office_whatsapp_group.*`

- `main.ts`: `createOfficeWhatsappGroupRoutes({ useCase: createOfficeWhatsappGroupUseCase({ audit, listEvolutionGroups:
whatsappEvolution.listGroups, repository: new DrizzleOfficeWhatsappGroupRepository(database) }) })`, ao lado do canal da
  contratante (mesma fonte de grupos do Evolution).
- Auditoria: `infrastructure/drizzle-office-whatsapp-group-audit.gateway.ts` grava em `audit_logs` com
  `action` = `office_whatsapp_group.created|updated|deleted`, `entityType`/`targetType` = `office_whatsapp_group`,
  `permission` = `settings.manage`, ator, empresa, correlation id e a linha. Sem telefone, sem `groupJid`. A auditoria é
  gravada depois do commit do repositório (não na mesma transação): um corte entre os dois perde o registro, não o grupo.
- Teste: `whatsapp-group-identity.integration.ts` → "a auditoria do escritório grava office_whatsapp_group.\* ..." (grava e lê
  a linha de `audit_logs` do Postgres).
- Contrato T2.1 (auditoria do caso de uso, sem telefone, leitura e recusa sem auditoria): 31 pass, 0 fail.
- Gates: `bun --env-file=../../.env test --timeout 120000 ./test/integration/whatsapp-group-identity.integration.ts` → 4 pass,
  0 fail. `bun run typecheck` → exit 0. `bun run lint` (api) → exit 0. Prettier aplicado nos arquivos alterados.
