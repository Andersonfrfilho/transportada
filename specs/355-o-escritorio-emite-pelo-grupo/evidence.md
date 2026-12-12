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

## T3.1 🧠 — Desenho do despachante (architect, opus, 11/12/2026)

Decisões herdadas pelas T3.2–T4.4. Caminhos relativos a `apps/api-transportada/src/` salvo indicação.

1. **Entrada:** em `whatsapp/application/evolution-group-inbound.service.ts` (~752–755), depois de `groupJid === null` e
   **antes** de `findGroupDriver`, porta nova `findOfficeGroup({ companyId, groupJid })` → `{ enabled, responsibleUserId } | null`.
   Achou, segue por `receiveOffice(...)`; o grupo de motorista não é tocado. Extrair a identificação (bot, `@lid`,
   remetente, ~l.887–911) para função interna comum. **`decideGroupMessage` não muda** (`groupRegistered: true` já é
   passado). `requestOwner = sender` se há pedido aberto do escritório daquele remetente (`previewed` dentro do TTL, ou
   `billing_offer_status = 'offered'` dentro do prazo), senão `null`. Grupo desligado: `requestOwner = null`; só menção
   que o leitor entende responde "desligada". Mídia e áudio viram `no_text`.
2. **Reaproveitamento da 144:** sem critério novo em `DocumentSelection`. A T3.4 resolve número → id de documento (com
   emitente e série) e o despachante chama `classifySelectedDocuments(documentIds)` + `freezeIssuancePreview`, sem
   `resolveSelection`. **Não usar** `concludePreview` (exige `dueDays` com CT-e). `FreezeIssuancePreviewInput` ganha
   `origin?: { channel: 'evolution_group', groupJid, requesterPhone }` (Meta não passa e segue `meta_direct`). Antes de
   congelar, tirar as entradas `output === 'nfse'` e listá-las em "fora — NFS-e pelo painel"; `blocked` ficam. Prévia
   congela `dueDate: undefined`; em `supersede`, `channel === 'evolution_group'` devolve `restart` explícito. Não
   reaproveitar `issuance-answer`, `issuance-flow-context`, `register-issuance-flow-actions` (acoplados à sessão Meta).
3. **Ator:** `resolveHumanActor(tenantContext.resolveCompanyForUser({ companyId, userId: responsibleUserId, channel: 'whatsapp' }))`
   (molde de `settle-whatsapp-command.use-case.ts:373–383`; exportar). Revalidar em cada passo: prévia (o despachante
   autoriza `requiredIssuancePermissions`), confirmação (`canIssue`, l.103), retomada (l.182), fatura (`revalidateActor`, l.386).
   `ConfirmDocumentSelectionInput` ganha `requester?: { groupJid, phone }`; `findOwnRequest` (l.175–182) exige
   `actorUserId === userId` **e**, se `channel === 'evolution_group'`, o mesmo `groupJid` e `requesterPhone`; `requester`
   num pedido `meta_direct` → `not_found` (e o inverso). Ordem do `sim <código>`: grupo `enabled` → responsável resolvido →
   busca por `(company, group_jid, short_code)` (mais recente, qualquer status) → telefone diferente ("só quem pediu",
   pedido segue aberto) → `expired`/`superseded` ("prévia expirada") → `confirm`.
4. **Liquidação:** `settleDispatched` com `channel === 'evolution_group'` **nunca** chama `billAuthorizedCtes` (hoje
   lançaria `WHATSAPP_COMMAND_DUE_DATE_MISSING`, l.413); só oferece a fatura se há CT-e autorizado, o grupo existe e está
   `enabled` e o responsável tem `billing.create`; `markSettled` ganha `billingOffer?: { expiresAt: now + 24 h }` no mesmo
   UPDATE. A rota de liquidação (`whatsapp-command-settlement.routes.ts:54`) devolve `delivery: 'actor_meta' | 'none' | { group: groupJid }`;
   o worker (`whatsapp-command-settlement.routine.ts:156–170`) envia ao grupo pelo sender Evolution com pacer da 289 e
   **nunca** cai para a Meta. O worker precisa das colunas novas no espelho `worker-transportada/src/database/whatsapp-command.schema.ts` (T4.4).
   `faturar`: UPDATE condicional `offered → accepted` gravando `due_date = resolveDueDate(dias)` (dentro do prazo, mesmo
   telefone e grupo, `due_date is null`); fatura com as chaves `…:billing:<taker>`; repetição em `accepted` reexecuta com o
   `due_date` gravado e responde "já faturado". Exportar `readSnapshot` e `billAuthorizedCtes` com `dueDate` como parâmetro.
5. **Idempotência:** o webhook não deduplica; quem deduplica é `claimMessage` (`whatsapp-group-request.service.ts:348`,
   `whatsapp_group_request_messages (company_id, provider_message_id)`, `onConflictDoNothing`). Usar o mesmo `claimMessage`
   como primeira coisa do `receiveOffice` admitido. Substituir a prévia anterior numa transação em `createPreview` com
   `origin`: `pg_advisory_xact_lock(hashtext(company|group|phone))` → `UPDATE … SET status = 'expired' WHERE channel = 'evolution_group'
AND group_jid = ? AND requester_phone = ? AND status = 'previewed'` → INSERT com `short_code`. Código curto: 4 caracteres de
   `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, `crypto.getRandomValues` com gerador injetável, até 5 tentativas em 23505 no índice parcial.
   O índice é por empresa, então a busca por código filtra também o grupo.
6. **Defeitos achados e correções:**
   - **D-a (corrigir primeiro):** o cadastro confere só `cte.submit` (`office-whatsapp-groups/infrastructure/drizzle-office-whatsapp-group.repository.ts:128`),
     mas a confirmação exige `CTE_ISSUANCE_PERMISSIONS = ['cte.manage', 'cte.submit']` (`domain/issuance-confirmation.policy.ts:40`).
     Cadastro passa a conferir `CTE_ISSUANCE_PERMISSIONS`, com contrato. (Corrige a spec D2/plan, que diziam só `cte.submit`.)
   - **D-b:** a liquidação mandaria o resumo do grupo ao chat Meta pessoal do responsável → `delivery` acima.
   - **D-c:** a liquidação tentaria faturar sem vencimento → item 4.
   - **D-d (emitente por índice):** comando só com números ambíguos não abre pedido, então não há onde gravar o índice.
     Decisão: índice **determinístico** (emitentes dos números do comando, ordenados por CNPJ, mostrados com nome + 4 últimos
     dígitos) e recalculado no comando seguinte; `emitente`/`série` valem para o comando inteiro; ambiguidade = mais de uma
     candidata **pendente** (nota com CT-e não gera ambiguidade). **Default assumido; pede veto do Anderson.**
   - Ignorar eventos de edição/protocolo no `receiveOffice` (confirmar no payload); limitar prévias por remetente em memória
     (molde `takeTagHint`, l.351); `@lid` traduzido fora de 10–15 dígitos → `identity_unavailable` antes da prévia; o telefone em
     `whatsapp_group_request_messages.sender_number` é prática existente.
   - **Ordem de deploy:** a confirmação (T3.6) não liga em `main.ts` antes da T4.2.
7. **Ordem:** (1) correção D-a com contrato; (2) T3.2 → T3.3 → T3.4; (3) T3.5 (freeze com `origin`, lock, código curto) — **validar de
   novo com o architect** (transação única, digital sem NFS-e/`dueDate` vazio batendo na reclassificação da confirmação em
   teste de integração, "fora" igual ao que saiu das `entries`); (4) T3.6 sem ligar em `main.ts`; (5) T3.7; (6) T4.1–T4.2 antes de ligar o despachante;
   (7) T4.3 → T4.4.

## T3.1b — Responsável do grupo exige `CTE_ISSUANCE_PERMISSIONS` (11/12/2026)

- Defeito D-a corrigido: `canBeOfficeResponsible` (`office-whatsapp-groups/domain/office-responsible.policy.ts`) cobra todas as
  permissões de `CTE_ISSUANCE_PERMISSIONS`; o repositório Drizzle a usa em `isEligibleResponsible`. A constante foi para
  `shared/cte-issuance-permissions.constant.ts` e a policy da 144 a reexporta (sem importar `whatsapp-commands` de fora).
- Contrato `test/office-whatsapp-groups/office-responsible.policy.contract.ts` (na lista via `office-whatsapp-groups.contract.test.ts`):
  só `cte.submit` → recusa; só `cte.manage` → recusa; as duas → aceita. Com a policy no comportamento antigo (`has('cte.submit')`)
  falhou 3 testes; com a correção, 37 pass, 0 fail. O 422 `OFFICE_GROUP_RESPONSIBLE_INVALID` já era coberto no contrato de rotas
  (o dublê do repositório decide a elegibilidade; a regra real é a policy).
- Gates: `bun run typecheck` exit 0; `bun run lint` (api) exit 0; `bun run test` (api) 16874 pass, 35 skip, 0 fail (sem as falhas
  de toll booth nesta execução); integração `whatsapp-group-identity.integration.ts` contra o Postgres local (`.env`): 4 pass, 0 fail.

## T3.2 — Contratos das policies do escritório (11/12/2026)

- `test/whatsapp-commands/office-number-list-policy.contract.ts` (números, separadores, duplicatas, zeros, 9 dígitos, faixas inclusive
  com espaços e en/em dash, invertida, 500/501, total, vazio, token inválido, injeção) e `office-group-command-policy.contract.ts`
  (`emitir` com `série`/`emitente` em qualquer ordem e caixa, `sim`, `faturar` 7/15/30, `cancelar`, ajuda, texto livre, `emitir`
  repetido, injeção). Entram pela lista explícita via `test/whatsapp-commands.contract.test.ts`.
- Antes da implementação o contrato falha: `bun test ./test/whatsapp-commands.contract.test.ts` →
  `Cannot find module '../../src/whatsapp-commands/domain/office-command.constant.js'` (0 pass, 1 fail, 1 error).
- Decisões que o contrato fixa (a T3.7 usa): `sim` com código ausente/malformado → `confirm_without_code`; `faturar`/`cancelar` com
  código malformado → `help` (nunca age); `emitente` é índice de 1; razões extras de `emit_invalid`: `invalid_series`,
  `invalid_emitter`, `duplicate_keyword`.

## T3.3 — Policies do escritório implementadas (11/12/2026)

- `src/whatsapp-commands/domain/office-command.constant.ts` (`OFFICE_COMMAND_MAX_NUMBERS = 500`, alfabeto e tamanho do código,
  prazos 7/15/30), `office-number-list.policy.ts` (`parseOfficeNumberList`) e `office-group-command.policy.ts`
  (`parseOfficeGroupCommand`). Puras, sem rede nem banco; a faixa é contada antes de expandir (`1-999999999` não aloca).
- Contrato da T3.2 verde: `bun test ./test/whatsapp-commands.contract.test.ts` → 1020 pass, 0 fail (era 1 error de módulo ausente).
- Gates: `bun run typecheck` (raiz) exit 0; `bun run lint` (api) exit 0; `bun run test` (api) 16934 pass, 35 skip, 0 fail (nenhuma
  falha de toll booth nesta execução). Prettier aplicado.

## T3.4 — Resolução de números em notas do escritório (11/12/2026)

- Integração primeiro: `test/integration/office-number-resolution.integration.ts` (na lista `test:integration`) falhou com
  `Cannot find module '.../drizzle-office-number-resolution.repository.js'` (0 pass, 1 error). Commit vermelho separado.
- Depois do repositório: `bun --env-file=../../.env test --timeout 120000 ./test/integration/office-number-resolution.integration.ts`
  contra o Postgres local -> 10 pass, 0 fail, 0 skip (banco descartável por teste).
- Cenários: único pendente; dois emitentes -> `ambiguous` com opções; `emitterIndex` e `series` desfazem; um dos dois com CT-e ->
  não ambíguo; inexistente e NF-e cancelada -> `notFound`; lote não cancelado -> `alreadyIssued` (lote cancelado volta a pendente);
  outra empresa com o mesmo número ignorada (nem ambígua nem em `emitters`); ordem dos emitentes estável por documento e sem
  CNPJ/CPF inteiro na resposta; `emitterIndex` 0 ou fora da lista -> `OfficeEmitterIndexOutOfRangeError` (`emitter_index_out_of_range`).
- Decisões: uma consulta por comando (`nNF in (...)`, pendência calculada com `buildPendingDocumentFilters` da 144, agora
  também exportando `NUMERIC_DOCUMENT_NUMBER`); `emitters` = emitentes das NF-e autorizadas com os números do comando,
  antes do filtro de série, ordenados pelo documento normalizado; só NF-e `authorized` entra (cancelada/denegada = `notFound`);
  duas pendentes do mesmo emitente em séries diferentes também são ambíguas (candidatas trazem `series`).
- Gates: `bun run typecheck` (raiz) limpo; `bun run lint` (api) limpo; `bun run test` (api) 16934 pass, 35 skip pré-existentes, 0 fail.

## T3.5 🧠 — Prévia e pedido pelo grupo (11/12/2026)

- Contrato/integração primeiro, commit vermelho `15b7dd6b3`: `bun test ./test/whatsapp-commands.contract.test.ts` →
  `Cannot find module '.../office-group-preview.use-case.js'` (0 pass, 1 error); integração →
  `Cannot find module '.../office-short-code.error.js'` (0 pass, 1 error).
- Peças: `domain/office-short-code.policy.ts` (gerador injetável com descarte de byte ≥ 248, sem viés de módulo; `normalize`),
  `domain/office-short-code.error.ts` (`OfficeShortCodeExhaustedError`, 503, sem dado do pedido),
  `application/office-group-preview.use-case.ts` (`createOfficeGroupPreviewUseCase`), `FreezeIssuancePreviewInput.origin`
  repassado ao `createPreview`, `WhatsAppCommandRequest` com canal/grupo/telefone/código/oferta, repositório com
  `createOfficePreview` (transação única: `pg_advisory_xact_lock(hashtext(company|group|phone))` → `UPDATE … status='expired'`
  → `INSERT` com savepoint por tentativa, 5 tentativas em `23505` de `whatsapp_command_requests_open_short_code_idx`),
  `findByShortCode` (mais recente, qualquer status, filtra o grupo) e `findOpenOfficeRequestByRequester`
  (`previewed` dentro do TTL, ou `billing_offer_status = 'offered'` dentro do prazo). `resolveHumanActorForUser` exportado do settle
  (a antiga `resolveHumanActor` delega a ele; comportamento igual).
- Status da prévia anterior: `expired` (spec/plan: "expira a prévia aberta"); `superseded` é da 144 para "a nota mudou"
  (`markSuperseded`). Os dois liberam o código no índice parcial; a T3.6 trata ambos como "prévia expirada".
- Decisões: só `ambiguous` não vazio vira `needs_emitter` (emitentes >1 sem ambiguidade segue, D-d); índice de emitente fora da lista
  vira `invalid_emitter_index` tipado; NFS-e (depois de `classifySelectedDocuments`) vira `outside.nfse` com `reason:
'nfse_via_panel'`; bloqueada fica; sem CT-e depois do filtro → `nothing_to_issue` sem abrir pedido. `dueDate` e `period` vazios.
- Contrato: 1041 pass, 0 fail (`whatsapp-commands.contract.test.ts`). Integração
  `office-group-preview-request.integration.ts` (Postgres local, `.env`): 13 pass, 0 fail, 0 skip — expira a anterior; outra
  pessoa/grupo e pedido confirmado intactos; 6 comandos simultâneos → 1 `previewed`; colisão com retry; 5 colisões → erro tipado
  sem telefone e a prévia anterior da pessoa segue aberta (transação desfeita); `findByShortCode` filtra o grupo; TTL e oferta;
  sem `origin` → `meta_direct`. Integrações da 144 (repository, issuance-preview, issuance-confirm, settlement) + T3.4: 24 pass, 0 fail.
- Gates: `bun run typecheck` (raiz) exit 0; `bun run lint` (api) exit 0; `bun run test` (api) 16955 pass, 35 skip pré-existentes, 0 fail.
- Fora desta task (T3.6): `confirm-document-selection.use-case.ts` não mudou; a reclassificação da confirmação sobre uma
  seleção sem NFS-e e `dueDate` vazio ainda precisa de teste de integração com o hash (pedido do architect no T3.1 item 7).

### T3.5 — reparo do architect: NFS-e fora da classificação com bloqueio (11/12/2026)

- Defeito: `classifySelectedDocuments` roda `applyNfseBlocks`; sem credencial da Nota RP, com `ApiError` na prévia da NFS-e ou
  com a nota em `preview.blocked`, a NFS-e virava `block` e ficava em `entries`/`selection`/volumetria, fora de `outside.nfse`.
- Vermelho `test(355): T3.5 NFS-e com credencial faltando…`: dublê com `findNfseCredentialGap` devolvendo código ->
  `outside.nfse` recebido `[]` (14 pass, 1 fail).
- Correção: `describeSelectedDocuments` (classifica sem `applyNfseBlocks`); `classifySelectedDocuments` = ela + `applyNfseBlocks`
  (144 inalterada); o grupo usa a primeira e `previewNfseInvoices` nunca é chamada. Lock do `createPreview` agora
  `hashtextextended('office-preview:' || company|group|phone, 0)`.
- Gates: contrato `whatsapp-commands.contract.test.ts` 1042 pass, 0 fail; integração (Postgres local, `.env`) T3.4, T3.5 e 144
  (`whatsapp-command-*`, issuance-preview/confirm): 42 pass, 0 fail, 0 skip; typecheck e lint exit 0.

## T3.6 — Confirmação do pedido do grupo (11/12/2026)

- Contratos e integração primeiro, commit vermelho `1e40c3f2b`: `bun test ./test/whatsapp-commands.contract.test.ts` e a integração ->
  `Cannot find module '.../office-group-confirm.use-case.js'` (0 pass, 1 error).
- `confirm-document-selection.use-case.ts`: `ConfirmDocumentSelectionInput.requester?`; `findOwnRequest` (confirm e resume) exige
  `actorUserId === userId` e, no canal `evolution_group`, o mesmo `groupJid` e `requesterPhone`; `requester` em pedido `meta_direct`
  e pedido do grupo sem `requester` -> `not_found`. `supersede` do grupo devolve `{ superseded, next: { restart } }` logo depois de
  `markSuperseded`, antes de qualquer `freezeIssuancePreview` (nunca nasce prévia `meta_direct`). Canal Meta inalterado.
- `office-group-confirm.use-case.ts` (`createOfficeGroupConfirmUseCase`): ordem grupo `enabled` -> responsável com
  `CTE_ISSUANCE_PERMISSIONS` (`canIssueCte`, exportado da prévia) -> `findByShortCode` -> telefone (`not_requester`, pedido segue
  `previewed`) -> `expired`/`superseded`/TTL -> `responsible_changed` -> `confirm` com `requester`. Resultado tipado
  (`confirmed`, `already_confirmed`, `in_progress`, `changed`, `expired`, ...), sem texto e sem telefone. A porta `findGroup` é
  injetada; nada foi ligado em `main.ts` (a confirmação só liga depois da T4.2).
- Contrato `whatsapp-commands.contract.test.ts`: 1059 pass, 0 fail (office-group-confirm + regressão de `findOwnRequest` nos dois sentidos).
- Integração `office-group-confirm.integration.ts` (Postgres local, `.env`), 5 pass, 0 fail, 0 skip: ciclo real prévia do grupo ->
  `sim` (repositórios de número e pedido reais, classificação real, só criar/emitir lote de CT-e são dublês) com NFS-e fora e nota
  `no_profile` na seleção — o hash bate, o claim ocorre, pedido `dispatched`, journal `cte_batch issued`; duplo `sim` (sequencial e
  simultâneo) -> 1 lote; outro telefone -> `not_requester` e o pedido segue `previewed`; nota vira NFS-e entre prévia e `sim` -> `changed`
  (`superseded`, nenhuma linha `meta_direct`, nenhum lote); prévia vencida -> `expired`; responsável trocado -> `responsible_changed`.
- Gates: integrações da 144 (repository, issuance-preview, issuance-confirm, settlement) + T3.4 + T3.5 + T3.6: 42 pass, 0 fail;
  `bun run typecheck` (raiz) exit 0; `bun run lint` (api) exit 0; `bun run test` (api) 16973 pass, 35 skip pré-existentes, 0 fail.

## T3.7 — Textos do bot no grupo do escritório (11/12/2026)

- Contrato primeiro, commit vermelho `aa71f956b`: `bun test ./test/whatsapp-commands.contract.test.ts` -> `Cannot find module '.../office-group-speech.policy.js'` (0 pass, 1 error).
- `domain/office-group-speech.policy.ts` + `.constant.ts`: funções puras `speakOfficeGroupPreview` (preview, needs_emitter, nothing_to_issue,
  invalid_emitter_index, responsible_invalid), `speakOfficeGroupConfirm` (confirmed e as 9 recusas), `speakOfficeGroupCommandHint` (help,
  confirm_without_code, bill_invalid_days, emit_invalid por razão) e, para a Fase 4, `speakOfficeGroupSettlement`, `speakOfficeGroupBilled`,
  `speakOfficeGroupBillingRefusal` (tipos simples `OfficeGroupSettlementInput`/`OfficeGroupBilledInput`/`OfficeGroupBillingRefusal` documentados no
  arquivo; dinheiro em centavos `bigint` via `formatBrazilianAmount`). Todas devolvem `{ text, mentionRequester }` (só a `help` não marca).
- Reuso: `formatNextStep` (padrão 300), `interpolateBotSpeech`, rótulos de `whatsapp-issuance-labels.constant.ts`, TTL 15 min e corte de 10 números por motivo
  da 144. Falas ficam fora de `BOT_SPEECH_DEFAULTS` (grafo editável) de propósito: são contrato com o comando fechado do grupo.
- Dado de terceiro (nome do emitente, motivo da SEFAZ, trecho digitado, tomador) passa por `cleanThirdParty`: sem marcador, sem token com `@`, número de 9+ dígitos vira `…`, corte de tamanho.
  Passou de 1500 caracteres, a lista cai 10 -> 5 -> 3 -> 1 -> 0 números e, por fim, vira contagem; nunca duas mensagens.
- Contrato `office-group-speech.contract.ts` (43 casos, textos esperados à mão + propriedades: sem `+55`/`@lid`/11+ dígitos/`Error`/stack/UUID, <= 1500, "e mais K"):
  `whatsapp-commands.contract.test.ts` 1102 pass, 0 fail.
- Gates: `bun run typecheck` (raiz) exit 0; `bun run lint` (api) exit 0; `bun run test` (api) 17016 pass, 35 skip pré-existentes, 0 fail; prettier ok.

## T3.8 — Despachante e entrada do grupo do escritório (11/12/2026)

- Vermelho primeiro (commit `test(355): T3.8 …`): `whatsapp-commands.contract.test.ts` -> `Cannot find module '.../office-group-command.service.js'`
  (0 pass, 1 error); `whatsapp.contract.test.ts` -> 14 fail (o inbound ignorava `officeGroups`); integração -> 0 pass, 1 error.
  A fixture `test/fixtures/office-group-world.fixture.ts` foi extraída da integração da T3.6 sem mudar seus testes (5 pass antes e depois).
- `application/office-group-command.service.ts` (`createOfficeGroupCommandService`): emitir/sim/cancelar/faturar (`bill?` opcional, ausente = ajuda)/ajuda;
  grupo desligado só responde a comando reconhecido; limite de 5 `emitir` por remetente por minuto (resposta de "calma" uma vez, silêncio no resto);
  erro inesperado -> `reply: null` e log só com `errorName`. `cancelOfficePreview` novo no repositório de pedidos (update condicional `previewed`,
  mesmo telefone e grupo, dentro do TTL, com `code` opcional); falas `speakOfficeGroupCancel` e `speakOfficeGroupRateLimited` com contrato.
- `evolution-group-inbound.service.ts`: `officeGroups?` (`findOfficeGroup`, `claimMessage`, `command`, `findOpenOfficeRequestByRequester?`, `reply`) roda ANTES
  de `findGroupDriver`; a identificação de bot/`@lid`/remetente foi extraída para `identifyBotAndSender` (o caminho do motorista a usa, comportamento igual).
  `receiveOffice`: sem texto (mídia, áudio, edição e protocolo chegam sem texto no SDK) -> `no_text` sem chamar o Evolution; remetente fora de 10-15 dígitos ->
  `identity_unavailable`; `decideGroupMessage` inalterada; `claimMessage` só depois de admitida (conversa solta não vira linha); repetida -> novo desfecho
  `duplicate`. Nada ligado em `main.ts` (T4.5).
- Contratos: `whatsapp-commands.contract.test.ts` 1118 pass, `whatsapp.contract.test.ts` 1169 pass, 0 fail.
- Integração `office-group-inbound.integration.ts` (Postgres local, `.env`): 2 pass, 0 fail — ciclo `@bot emitir` -> prévia -> outro telefone recusado ->
  `sim` sem marca por quem pediu -> 1 lote, pedido com `channel`/`groupJid`/`requesterPhone` no banco, reentrega ignorada, claims M1..M3; cancelar só do dono.
- Gates: `bun run typecheck` (raiz) 0 erros; `bun run lint` (api) limpo; `bun run test` (api) 17050 pass, 35 skip pré-existentes, 0 fail; integrações 144
  (repository, settlement, issuance-preview/confirm) + T3.4-T3.6 + T3.8 + claim do grupo: 51 pass, 0 fail, 9 arquivos. Hooks do commit rodaram.

## T4.1 e T4.2 — Liquidação do pedido do grupo (11/12/2026)

- Vermelho primeiro (commit `d27e0947c`): `whatsapp-commands.contract.test.ts` -> `Export named 'billAuthorizedCtes' not found` (0 pass, 1 error);
  integração `office-group-settlement.integration.ts` -> 0 pass, 2 fail com `esperava settled, veio deferred`, o defeito D-c real:
  o pedido do grupo, sem vencimento congelado, lançava `WHATSAPP_COMMAND_DUE_DATE_MISSING` e entrava no recuo.
- `settleDispatched` com `channel === 'evolution_group'` vai para `settleOfficeGroupRequest` e nunca chama `billAuthorizedCtes`. Mesmo critério
  de estado final/2 h da 144 (`completed`/`timed_out`). Oferta (`billing_offer_status = 'offered'`, `billing_offer_expires_at = now + 24 h`) gravada
  no MESMO UPDATE do `markSettled` (`billingOffer?: { expiresAt }`) só com CT-e autorizado, grupo existente e `enabled` (novo dep opcional `officeGroups.findOfficeGroup`),
  responsável revalidado com `billing.create` e `shortCode`. Sem isso, o resumo diz "fatura pelo painel". Ator suspenso/de serviço: `actor_not_authorized`,
  `delivery: 'none'`, nada no grupo (T014b M2).
- Resposta da rota: `delivery: 'actor_meta' | 'none' | { group }` (sempre presente; `meta_direct` devolve `actor_meta` e o corpo antigo), `groupMessage { text, mentionRequester }`
  (texto de `speakOfficeGroupSettlement`) e `billingOffer { shortCode, count }`. No grupo `message` fica ausente: um worker antigo não manda o resumo ao chat Meta do responsável.
- Para a T4.3: `readSnapshot` e `billAuthorizedCtes` exportados; `billAuthorizedCtes` recebe `dueDate` como parâmetro (a Meta passa `request.dueDate`, mesma chamada de antes, coberto).
- Contratos `settle-office-group.contract.ts` (grupo ativo, sem autorizado, pendente/timed_out, desligado, removido/sem leitor, sem `billing.create`, suspenso, sem recuo,
  sem telefone/jid/número no texto e no log, `meta_direct` inalterado, `billAuthorizedCtes` com `dueDate` parâmetro) e três casos na `settlement-routes.contract.ts` (`actor_meta`, `{group}`, `none`):
  `whatsapp-commands.contract.test.ts` 1133 pass, 0 fail.
- Integração (Postgres local, `.env`): pedido do grupo com autorizado e rejeitado -> `settled`, `offered`, expira em 24 h, 0 faturas no banco, repetição `already_settled`;
  grupo desligado -> `delivery: 'none'`, sem oferta, 0 faturas. `meta_direct` segue provado pela `whatsapp-command-settlement.integration.ts` da 144 (4 pass, 0 fail, sem mudança).
- Gates: `bun run typecheck` (raiz) 0 erros; `bun run lint` (api) limpo; `bun run test` (api) 17065 pass, 35 skip pré-existentes, 0 fail; integrações 144 (repository 6,
  settlement 4, issuance-preview 1, issuance-confirm 3) + T3.x (number-resolution 10, preview-request 13, confirm 5, inbound 2) + settlement do grupo 2: 0 fail.
- Nada ligado em `main.ts` (T4.5) e o worker não foi tocado (T4.2b): o campo novo é aditivo.

## T4.3 — `faturar <código> <dias>` do grupo do escritório (11/12/2026)

- Vermelho primeiro (commit `bb408bc28`): `whatsapp-commands.contract.test.ts` e a integração `office-group-billing.integration.ts` ->
  `Cannot find module '.../office-group-billing.use-case.js'` (0 pass, 1 error cada).
- `application/office-group-billing.use-case.ts` (`createOfficeGroupBillingUseCase`): ordem grupo `enabled` -> responsável do cadastro com
  `billing.create` (`resolveHumanActorForUser` + `canBillAs`, mesmo caminho da liquidação) -> `findByShortCode` -> telefone (`not_requester`) ->
  oferta viva (`offer_expired`) -> responsável igual (`responsible_changed`) -> `acceptBillingOffer` -> fatura. Devolve resultado tipado
  (`billed`/`already_billed`/`partial`/`failed` + recusas); sem texto, sem telefone/jid/documento no resultado nem no log (`mode`, `invoices`, `failed`, ids).
- `acceptBillingOffer` (porta + `DrizzleWhatsAppCommandRepository`): UPDATE único `offered -> accepted` com `due_date`, condicionado a canal do grupo,
  mesmo grupo e telefone, `offered`, `billing_offer_expires_at > now` e `due_date is null`. Quem perde a corrida relê: se o outro aceitou, converge
  como repetição com o vencimento gravado; senão `offer_expired`.
- Repetição (`accepted`): reexecuta `billAuthorizedCtes` com o `due_date` JÁ gravado (ignora os dias novos); as chaves `…:billing:<tomador>` devolvem as
  faturas existentes -> `already_billed`. Convergência do crash entre aceitar e faturar coberta (pedido já `accepted` sem faturas).
- `settle-whatsapp-command.use-case.ts`: `readSnapshot`/`billAuthorizedCtes`/`billTaker` passam a pedir só o que usam (`BillingDeps`, `Pick`) e `canBillAs`
  é exportado; a liquidação da 144 não mudou (contratos dela verdes).
- Fala: `speakOfficeGroupBill` (billed, already_billed, partial com aviso "N tomadores não foram faturados", failed, recusas; as de conferência reaproveitam a do `sim`).
  O despachante chama `deps.bill` (agora `OfficeGroupBilling`, sem `responsibleUserId`) e fala o resultado; sem `bill` segue a ajuda. Nada ligado em `main.ts` (T4.5).
- Contratos (`office-group-billing.contract.ts` 16 casos: uma fatura por tomador, ordem, repetição não duplica e ignora dias novos, converge pós-crash, outra pessoa,
  oferta ausente/vencida/expirada/recusada, sem `billing.create`/suspenso, grupo desligado, código, responsável trocado, precedências, corrida, partial, failed,
  erro inesperado sobe sem telefone no log, sem dado pessoal no resultado) + fala + despachante: `whatsapp-commands.contract.test.ts` 1154 pass, 0 fail.
- Integração (Postgres local, `.env`) `office-group-billing.integration.ts`: 3 pass, 0 fail, nada skipped — do pedido liquidado com oferta até `faturar CÓDIGO 15`:
  UMA fatura para o tomador com os 2 CT-e autorizados e vencimento em 15 dias, banco com `billing_offer_status='accepted'` e `due_date`; `faturar CÓDIGO 30` ->
  `already_billed`, ainda 1 fatura e o mesmo `due_date`; outro telefone -> `not_requester` com a oferta `offered` e `due_date` nulo; oferta vencida -> `offer_expired`.
  Dublê só do caso de uso de faturamento (CT-e do mundo semeado não existem em `cte_documents`), idempotente pela chave como o real.
- Gates: `bun run typecheck` (raiz) 0 erros; `bun run lint` (api) limpo; `bun run test` (api) 17086 pass, 35 skip pré-existentes, 0 fail; integrações 144 (repository,
  settlement) + T3.x (number-resolution, preview-request, confirm, inbound) + settlement do grupo + billing: 49 pass, 0 fail, 0 skip, 10 arquivos. `prettier --check` limpo.

## T4.2b — o worker entrega o resumo no grupo (11/12/2026)

- Vermelho primeiro (commit `e339763d6`): `bun test ./test/whatsapp-command-settlement.contract.test.ts` no worker -> 28 pass, 10 fail (sete da rotina, três do gateway).
- Rotina (`whatsapp-command-settlement.routine.ts`): `delivery` ausente ou `actor_meta` segue idêntico (Meta, número verificado); `none` não envia e nem procura o número;
  `{ group }` envia `groupMessage.text` ao `@g.us` pelo sender Evolution (`createEvolutionClientDocumentSender` com o pacer da 289, montado em `main.ts` igual aos outros
  envios do worker) e **nunca** cai para a Meta; sem `groupMessage` não envia; destino que não termina em `@g.us` conta como não entregue e não sai.
- Falha de envio ao grupo: a política que a rotina já tem para o envio Meta (a liquidação já está gravada; conta em `summariesUndelivered`, loga e segue, sem nova tentativa) — não reinventei.
  Log só com `companyId`/`correlationId`/`requestId` e `error.name` (contrato: sem texto, telefone, jid nem mensagem do provedor).
- Gateway (`whatsapp-command-settlement-api.gateway.ts`): lê `delivery` e `groupMessage`; `delivery` presente e irreconhecível vira `none` (na dúvida ninguém recebe); ausente (API antiga) fica ausente.
- **Marcação do solicitante: não feita.** O sender Evolution do worker só tem `sendText(number, body)` (sem menções) e a resposta da rota não traz o telefone do solicitante;
  `mentionRequester` é lido e ignorado, o grupo recebe o texto sem marcação. Para marcar, a API teria de devolver o telefone e o sender ganhar `mentions` (decisão a tomar, fora desta task).
- Espelho `whatsapp-command.schema.ts` do worker: **nenhuma coluna nova na T4.2b** — a rotina lê só a resposta da API. (As colunas de oferta entram na T4.4.)
- Gates (worker): `tsc --noEmit` 0 erros; `bun run lint` limpo; `bun run test` 3373 pass, 5 fail — os 5 são `threaded canhoto barcode decoder`/`leitura do canhoto contra o original`
  (`canhoto decode thread exited with 13`, decodificador nativo em worker_thread desta máquina), arquivos que esta task não tocou; os 38 da liquidação passam.

## T4.4 — expirar ofertas de fatura vencidas (11/12/2026)

- Vermelho primeiro (commit `f46b78d6d`): worker 39 pass, 8 fail (rotina, gateway); API `settlement-routes.contract.ts` 3 fail e a integração `office-group-offer-expiry.integration.ts`
  `expireBillingOffers is not a function` (0 pass, 3 fail).
- Onde mora: **na rotina `whatsapp.command.settle` do worker** (mesma varredura, depois de liquidar; não roda se a parada foi pedida). A fonte lista as empresas com oferta `offered` vencida
  (`listCompaniesWithExpiredOffers`, espelho do worker ganha só `billing_offer_status` e `billing_offer_expires_at`) e a rotina chama a API **uma vez por empresa**:
  `POST /whatsapp-command-requests/billing-offers/expire`, token de máquina, `x-company-id`, permissão `whatsapp.settle` (só `automation`; admin leva 403). A empresa vem do contexto, nunca do corpo.
- API: `DrizzleWhatsAppCommandRepository.expireBillingOffers({ companyId, now })` — UPDATE único `offered -> expired` com `company_id`, `billing_offer_status = 'offered'` e
  `billing_offer_expires_at < now` (estrito: no limite exato a oferta ainda vale); `accepted`, `expired` e `meta_direct` (status nulo) não casam. Devolve a contagem; repetir devolve 0 e não mexe
  em `updated_at`. Sem mensagem a ninguém (contrato: nenhum sender é chamado). Efeito colateral bom: libera o código curto (o índice único parcial só vale para `offered`).
- Falha numa empresa: conta em `failed`, log só com `companyId`/`correlationId`/motivo do gateway (`whatsapp_command_offer_expiry_failed:<status>`), as outras seguem.
- Integração API (Postgres local, `.env`): `office-group-offer-expiry.integration.ts` 3 pass, 0 fail, 0 skip — vencida vira expired, viva/limite/accepted/expired/meta_direct intactas, pedido segue `settled`,
  segunda passada 0, tenant A não toca B. Integração do worker (`whatsapp-command-settlement.integration.test.ts`, Postgres local) 4 pass, incl. a fonte só devolver a empresa com `offered` vencida.
- Gates: `bun run typecheck` (raiz) 0 erros; `bun run lint` api e worker limpos; api `bun run test` 17124 pass, 35 skip pré-existentes, 0 fail; worker `bun run test` 3381 pass, 5 fail
  pré-existentes (decodificador de canhoto em worker_thread, `exited with 13`, arquivos não tocados) e o contrato do espelho de schema atualizado (`whatsapp-command-schema.contract.test.ts`);
  integrações API 144 + T3.x + T4.x (11 arquivos): 52 pass, 0 fail.
- Nada ligado em `main.ts` do despachante (T4.5); o `main.ts` da API só ganhou o dep `expireBillingOffers` da rota nova.

## T4.5 — ligar o grupo do escritório em `main.ts` (11/12/2026)

- Passo 0 (commit `72c3c3aaf`): as rotas do cadastro saíram em `/v1/office-whatsapp-groups*` e nenhuma outra rota do repo usa `/v1`. Agora `/office-whatsapp-groups*`
  (constantes em `api.constant.ts`, contratos, `plan.md`, `tasks.md`); a rota de origem da T5.2 será `/whatsapp-command-origins`. As menções a `/v1` mais acima neste arquivo (T2.2) são o histórico
  e ficam como foram escritas. Painel: nenhum cliente chamava a rota ainda.
- Vermelho primeiro (commit `d8867a3fc`): `composition.contract.test.ts` 3 fail (fiação em `main.ts` ausente) e `office-group-composition.integration.ts` não carregava (módulo `office-group-composition` ausente).
- Composição fora do `main.ts`: `whatsapp-commands/application/office-group-composition.ts` (`composeOfficeGroup` + `createOfficeGroupInboundPorts`), para o teste montar o mesmo que a produção.
  `main.ts` só a chama: `confirmation: whatsappSelectionConfirmation` (a MESMA instância do `confirm` da 144 / canal Meta), `preview: whatsappPreviewDependencies`, `billing: whatsappBilling`
  (o mesmo `createBillingUseCase` da liquidação, antes duplicado inline), `documents` e `resolveActor` iguais aos da liquidação. Nenhum segundo caminho de emissão.
- Ligações: (1) inbound do Evolution (`createEvolutionWebhook`, nova entrada `officeGroup`, só a instância anônima a recebe; a da rota do dono não): `officeGroups` com `claimMessage` do repositório de pedidos de
  grupo e `reply: groupReplies.send`, o MESMO sender de grupo com pacer da 289 do motorista; (2) `createSettleWhatsAppCommandUseCase({ officeGroups: whatsappOfficeGroup })`; (3) nenhuma chave de ambiente nova
  (o contrato `office-group-wiring.contract.ts` falha se surgir `OFFICE_GROUP*ENABLED`).
- Cadastro: `DrizzleOfficeWhatsappGroupRepository.findByGroup({ companyId, groupJid })` -> `{ enabled, groupName, responsibleUserId } | null`, sempre por `company_id` do contexto.
- Integração ponta a ponta (Postgres local, `.env`): `office-group-composition.integration.ts` 3 pass, 0 skip. `@bot emitir 1300-1301` -> pedido `evolution_group`/grupo/telefone/`previewed`, resposta marcando quem pediu; outra
  pessoa não confirma (segue `previewed`, 0 lotes); `sim CÓDIGO` do autor -> `dispatched`, 1 lote; liquidação -> `billing_offer_status = offered`; outra pessoa não fatura; `faturar CÓDIGO 15` do autor -> 1 fatura,
  `accepted`. Grupo desligado: só comando reconhecido ouve "desligada", nada é aberto; religado volta a valer. **Sem cadastro: `unknown_group`, `findGroupDriver` é consultado, nenhuma resposta, nenhum pedido.**
- Gates: `bun run typecheck` (raiz) 0 erros; api `bun run lint` limpo; `bunx prettier --check src test package.json` limpo; api `bun run test` 17098 pass, 26 skip pré-existentes, 4 fail, todos
  `toll booth catalog repository (spec 154)` por timeout de 5 s com a máquina em carga 28 (alheios; o arquivo, rodado com `--timeout 120000`, dá 9 pass).
  Integrações da 144 + T3.x + T4.x + a nova (14 arquivos, `--timeout 120000`): 72 pass, 0 fail, 0 skip. O script `test:integration` inteiro tem 408 arquivos e não termina em 30 min com a máquina carregada;
  a única falha vista antes de interromper foi `canhoto-pickup-schedule` (spec 321, não tocado). Worker não alterado.
- Dívida de ligação, não é desta task: o `claimMessage` e o `findOfficeGroup` somam uma consulta ao banco por mensagem de grupo; medir antes de ligar em produção se o volume de grupos for alto.

## T5.1 — Configurações → "Grupo do escritório" (painel)

- Vermelho (commit `test(355): T5.1 …`): `bun test ./test/company-settings.contract.test.ts` e `bun run test:hooks` caíam em
  `Cannot find module '…/officeWhatsappGroupClient.service'` (1 fail, 1 error em cada), pois o módulo não existia.
- Verde: aba nova `officeWhatsappGroup` (módulo `company-settings`, `settings.manage`), painel autocontido
  `OfficeWhatsappGroupPanel` + diálogo de remoção, cliente `officeWhatsappGroupClient.service.ts` (`/office-whatsapp-groups*`),
  locales pt e en. Aviso do D1 fixo em `role="note"`. JID só vai para a API (nunca renderizado; contrato lê o fonte).
- Testes: contrato (cliente, caminhos contra `api.constant.ts`, locales pt/en, aviso do D1) em
  `test/company-settings/office-whatsapp-group-panel.contract.ts` (lista `company-settings.contract.test.ts`, já no script `test`);
  tela montada (11 casos: lista vazia/cheia, PATCH ao ligar/desligar, remover com confirmação e DELETE, cadastrar, grupo com dono,
  409, 422, erro de leitura, sem `settings.manage`) em `test/trip-hooks/office-whatsapp-group-panel.contract.ts` (lista
  `trip-hooks.contract.test.ts`, rodada por `test:hooks`, parte do script `test`).
- Gates (cwd `apps/frontend-transportada`, exceto typecheck na raiz): `bun run typecheck` 0 erros; `bun run lint` 0 erros (17 avisos
  antigos, nenhum em arquivo novo); `bun run test` → 9145 pass / 0 fail + hooks 1513 pass / 0 fail; `bun run build` ok.
- Decisões/limites: (1) responsável escolhido na lista de `GET /company-settings/occurrence-watchers/candidates` (`settings.manage`,
  e-mail mascarado) — não há listagem de `settings.manage` filtrada por `cte.manage`+`cte.submit`; a API recusa com 422 e a tela mostra
  o texto. Lista de `/company-users` exige `users.manage`, por isso não foi usada. (2) O design system não tem `Switch`; o
  liga/desliga usa o `Checkbox` do DS (como a transcrição de áudios). (3) Trocar o responsável de um grupo já cadastrado (PATCH
  `responsibleUserId`) não tem UI: remover e cadastrar de novo. (4) Sem prints (decisão do dono); prova visual fica para o fim.

## T5.2 — Rota de origem e linha "Pedido pelo WhatsApp…"

- Vermelho (commit `test(355): T5.2 …`): `bun test ./test/whatsapp-command-origin.contract.test.ts` (api) caía em
  `Cannot find module '…/whatsapp-command-origin.use-case.js'` (1 fail, 1 error). Só a API teve vermelho registrado antes do código; os testes
  do painel (`test/trip-hooks/whatsapp-origin-note.contract.ts`) foram escritos junto da implementação do painel, sem vermelho próprio.
- Verde, API: `GET /whatsapp-command-origins?kind=cte_batch|billing_invoice&id=<uuid>` (sem `/v1`). Política `anyPermission [cte.read, billing.read]`
  - o `handle` exige a do `kind` (`cte_batch` → `cte.read`, `billing_invoice` → `billing.read`, senão 403). `companyId` só do contexto; query `.strict()`
    (400 para `kind` inválido, `id` não-uuid, faltando, extra, repetido). Devolve `{ channel, groupName, requesterPhone, requestedAt }` ou 404
    (`WHATSAPP_COMMAND_ORIGIN_NOT_FOUND`, igual para pedido da Meta, documento sem pedido e documento de outra empresa). Mais de um pedido para o
    mesmo documento: vale o de `created_at` mais recente. `groupName` vem de `office_whatsapp_groups` pelo jid da empresa (left join); sem cadastro
    é "grupo do WhatsApp"; o jid nunca sai. O telefone só está na resposta (nenhum log/auditoria novo).
    Arquivos: `whatsapp-command-origin.use-case.ts`, `drizzle-whatsapp-command-origin.repository.ts`, `whatsapp-command-origin.routes.ts`
    (em `src/whatsapp-commands/`), `API_WHATSAPP_COMMAND_ORIGINS_PATH`, registro em `main.ts` ao lado das rotas do grupo.
    Contrato: `whatsapp-command-origin.contract.test.ts` (8 casos) e integração `test/integration/whatsapp-command-origin.integration.ts`
    (Postgres local, `--env-file=../../.env`: 2 pass, 0 skip: lote e fatura do grupo, Meta, sem pedido, outra empresa, fatura x lote trocados, pedido
    mais recente, cadastro removido). Ambos na lista explícita do `package.json` da API.
- Verde, painel: cliente `whatsappCommandOriginClient.service.ts` (404 → `null`, não é erro), hook `useWhatsappCommandOrigin.hook.ts`,
  `WhatsappOriginNote.component.tsx` (`role="note"`, locales pt/en `whatsappOrigin`) em `src/modules/shared/`; encaixado em
  `CteBatchItemsPanel` (lote) e `BillingInvoiceDetail` (fatura). Telefone `+55 (11) 91111-0001`; sem origem, carregando, erro ou sem permissão
  não renderiza nada nem alerta. 8 testes (cliente + componente) em `test/trip-hooks/whatsapp-origin-note.contract.ts` (importado por
  `trip-hooks.contract.test.ts`, que já está no script `test`).
- Gates: `bun run typecheck` (raiz) 0 erros; api `bun run lint` limpo, `prettier --check` limpo, `bun run test` 17101 pass / 35 skip / 0 fail;
  integrações da T5.2 (2 pass) rodadas com `--timeout 120000`. Painel: `bun run lint` 0 erros (17 avisos antigos), `bun run test` 9145 pass / 2 skip /
  0 fail + hooks 1518 pass / 0 fail, `bun run build` ok. As integrações da T3.x/T4.x não foram rodadas de novo: esta task não toca nada delas.
- Limites: sem prints (decisão do dono; T5.3). A linha não cobre o lote aberto fora do painel de itens (não há outra tela de detalhe do lote).

## T5.3 — Locales e testes de tela (conferido pela sessão principal, 11/12/2026)

Nada a executar à parte: os locales pt e en do bloco de Configurações (`companySettings.*.locale.json`) e da nota de origem
(`whatsappOrigin.locale.json` e `whatsappOrigin.en.locale.json`, registrados em `i18n.service.ts`) e os testes de tela
(`test/company-settings/office-whatsapp-group-panel.contract.ts` via `company-settings.contract.test.ts`;
`test/trip-hooks/office-whatsapp-group-panel.contract.ts` e `whatsapp-origin-note.contract.ts` via `trip-hooks.contract.test.ts`)
já entraram nas listas que o script `test` do painel roda, nas T5.1 e T5.2. **Prints claro/escuro e desktop/celular:**
não feitos (regra do dono: um print só, ao fim); ficam para a prova da T6.1.

- `bun run typecheck` na raiz: 0 erros. Integração `whatsapp-command-origin.integration.ts` (Postgres local, `.env`): 2 pass.

## T6.1 — roteiro escrito (11/12/2026)

`specs/355-o-escritorio-emite-pelo-grupo/t61-roteiro.md`: roteiro de staging com grupo de teste e homologação, cobrindo os 10 critérios de
aceite, as recusas, o rastro, edição/apagamento de mensagem (única parte não confirmada em payload real), custo de `findOfficeGroup`,
queda do Evolution (346) e a prova visual final. **Execução pendente do Anderson**; T6.1 segue `[ ]`.

## T6.2 — runbook do grupo do escritório (11/12/2026)

Seção "Grupo do escritório no WhatsApp (spec 355)" em `docs/runbooks/evolution-staging.md` (o runbook do Evolution é o lar certo: depende
do Evolution e foi desenhado para staging). Sem segredo nem dado real.

- `bunx prettier --check` nos .md tocados:

```text
Checking formatting...
All matched files use Prettier code style!
```

## Revisão final

### Item 1 — `resumeStuck` sem `requester` (bloqueante)

`resumeStuck` chamava `deps.resume({ actor, requestId })`; `findOwnRequest` devolve `undefined` para `evolution_group` sem `requester`, então o
pedido do grupo parado em `confirming` virava `not_found` para sempre. Agora o `requester` sai do próprio pedido (`groupJid` + `requesterPhone`).

- Teste: `test/whatsapp-commands/settle-office-group.contract.ts` (entrypoint `whatsapp-commands.contract.test.ts`), com o `resume` REAL do caso de uso de confirmação.
- Vermelho: `expect(...).toEqual({ kind: 'resumed', result: 'dispatched' })` recebeu `result: "not_found"` (12 pass, 1 fail).
- Verde: `13 pass, 0 fail`.

### Item 3 — falha de liquidação do grupo caía no chat Meta do responsável

`recordSettlementFailure` devolvia `SETTLEMENT_FAILED_MESSAGE` também para `evolution_group`. Agora o pedido do grupo encerra com `delivery: 'none'` e sem `message`.

- Teste: `settle-office-group.contract.ts`, bloco "falha de liquidação do pedido do grupo".
- Vermelho: `Expected: "none"  Received: undefined` (14 pass, 1 fail). Verde: 15 pass, 0 fail (o `meta_direct` segue com a mensagem).

### Item 2 — `settings.manage` sozinho delegava `cte.manage` + `cte.submit`

Quem só tinha `settings.manage` podia nomear (POST, PATCH) ou religar (PATCH `enabled: true`) um responsável com as permissões de CT-e, delegando o que ele mesmo não podia.
Agora o caso de uso recebe `actorPermissions` e aceita só se o ator é o próprio responsável ou tem todas as `CTE_ISSUANCE_PERMISSIONS`; senão `403 FORBIDDEN`. Desligar segue livre. Religar confere o responsável atual da linha.

- Teste novo: `test/office-whatsapp-groups/office-whatsapp-group.delegation.contract.ts` (entrypoint `office-whatsapp-groups.contract.test.ts`). O fixture ganhou `MANAGE_ONLY`; `MANAGE` passou a incluir as permissões de CT-e.
- Vermelho: 4 fail (POST outro responsável, uma só permissão de CT-e, PATCH troca, PATCH religa), 39 pass. Verde: 43 pass, 0 fail; `bun run typecheck` limpo.

### Item 4 — `receiveOffice` sem try/catch em `findOpenOfficeRequestByRequester` e `claimMessage`

Erro do Drizzle carrega o telefone e o jid nos parâmetros e chegaria ao Sentry. Agora os dois ficam em try/catch: o outcome é `identity_unavailable` (sem comando, sem resposta) e o log
`office_group_inbound.admission_failed` leva só `companyId` e `errorName` (porta nova opcional `logger` em `EvolutionGroupOfficePorts`, ligada em `composeOfficeGroup`).
Sem o claim, a reentrega do Evolution tenta de novo.

- Teste: `test/whatsapp/evolution-group-inbound-office.contract.ts`, bloco "falha de banco na admissão" (2 casos: consulta e claim).
- Vermelho: 18 pass, 2 fail (a exceção subia). Verde: 20 pass, 0 fail; `bun run typecheck` limpo.

### Item 5 (D1) — falha inesperada depois do claim calava o grupo

O `catch` do despachante devolvia `reply: null` depois do `claimMessage`; a reentrega do Evolution virava `duplicate` e o grupo ficava em silêncio. Agora responde a fala fixa
`speakOfficeGroupProcessingFailed()` ("Não consegui processar agora. Próximo passo: tente de novo em instantes ou use o painel."), sem `error.message`; o log segue só com o nome do erro.

- Testes: `office-group-command-service.contract.ts` (erro inesperado) e `office-group-speech.contract.ts` (texto fixo).
- Vermelho: sem a função e sem a mudança, os dois arquivos falham (0 pass, 2 fail: módulo sem o export). Verde: 64 pass, 0 fail.

### Item 6 (D2) — `toInvoice` lançava depois de a fatura gravada e a oferta `accepted`

Com `totalAmount` fora do padrão, `toInvoice` lançava `BILLING_INVOICE_AMOUNT_INVALID` depois de `billing.create` ter gravado a fatura: o grupo ficava sem resposta (e, com o item 5, receberia a falha genérica
mesmo com a fatura criada). Agora a fatura ilegível é contada em `failed` (`partial` se outra saiu, `failed` se nenhuma), sem lançar e sem carregar o valor.

- Testes: `office-group-billing.contract.ts` (2 casos novos: todos ruins vira `failed`; um ruim e um bom vira `partial`).
- Vermelho: `error: BILLING_INVOICE_AMOUNT_INVALID` nos 2 (17 pass, 2 fail). Verde: 19 pass, 0 fail; typecheck limpo.

### Item 7 (D3) — comentário de cabeçalho que prometia mais do que o código faz

O cabeçalho de `office-whatsapp-group.use-case.ts` dizia que a trava do repositório reconfere o responsável na mesma transação. Não reconfere: `create` trava e reconfere só o dono do grupo (jid), e `update` não
confere nada. Corrigido o COMENTÁRIO para dizer isso e apontar a revalidação em tempo de uso como a proteção real. Comportamento inalterado (sem teste novo; `bun run typecheck` limpo).

### Item 8 (D4) — decisão aberta, não implementada

**Open Assumption:** com o grupo desligado (`enabled = false`, ainda cadastrado) DEPOIS da confirmação, a liquidação devolve `delivery: 'none'` e ninguém é avisado do resultado (o pedido liquida e grava, mas o grupo
não recebe o resumo). Assumido por ora porque desligar o grupo é um ato do escritório que cala o bot de propósito; falta decidir com o dono se o resumo de um pedido já confirmado deve sair mesmo assim (ou ir ao
painel/e-mail). Nenhum código mudou. Cobertura atual do comportamento: `settle-office-group.contract.ts` ("grupo desligado: liquida e grava, sem oferta e sem enviar").

### Nits — ressalvas, sem alteração

- **N1:** `normalizeOfficeShortCode` só é usado em teste. Mantido: remover é limpeza sem efeito no produto e fora do escopo desta correção.
- **N2:** o valor `'declined'` no CHECK de `billing_offer_status` não é gravado por nenhum caminho. Mantido: tirar o valor exige migration (CHECK), que pede plano de rollback e aprovação; registrado como ressalva.

## T6.3 — fechamento da revisão final

Revisão de segurança e de código (sonnet) acharam 1 bloqueio (B1, retomada do grupo) e 6 itens a corrigir; todos
corrigidos em `574bf4f6c`..`a21729010`. Revalidação por `code-reviewer`: aprovada, sem bloqueio. Ressalvas aceitas:
409 de grupo tomado sai antes do 403 (sonda de jid por quem tem só `settings.manage`); fatura gravada com valor ilegível
responde "falhou" ao grupo; leitura do responsável e `update enabled:true` não são atômicos. Typecheck 0 erros; contrato
`whatsapp-commands`+`office-whatsapp-groups` 1206 pass; integrações settlement/billing/inbound passam.
