# Evidência — 354

Preencher por task: comando, resultado (pass/fail/skip), mutação provada e o vermelho que ela produziu, medidas e
prints. Nada de dado de cliente (nome, documento, cidade real de cliente) — usar "cliente piloto".

## Fase 0 — Decisões

- T0.1:

## Fase 1 — Correções

- T1.1 (03/12/2026): `ContractorNotBound.component.tsx` extraído; Resumo e lista usam o mesmo componente.
  Contrato novo `apps/frontend-client/test/reports/summary-not-bound.contract.ts` (no agregador `deliveries.contract.test.ts`).
  `bun run typecheck` ok · `bun run lint` ok · `bun run test` → 213 pass / 0 fail · `prettier --check` ok.
  Mutação: trocar `<ContractorNotBound title="Resumo" />` por `<p>x</p>` no Resumo → 1 fail ("usam o mesmo componente").
- T1.2 (03/12/2026): alvo `PortalTarget { tab, accessKey? }` em `main.tsx` (estado `target`); Resumo passa a chave do pino;
  `DeliveryList.page.tsx` recebe `initialAccessKey` + `onTargetConsumed` e abre por `openFromMap` (agora `useCallback`) quando a
  lista terminou de carregar; alvo limpo após abrir. `PortalHeader` só ganhou o tipo exportado. Contrato novo
  `test/deliveries/map-navigation.contract.ts`. typecheck ok · lint ok · `bun run test` → 216 pass / 0 fail · prettier ok.
  Mutação: trocar `onTargetConsumed()` por comentário na lista → contrato "a lista abre o alvo..." vermelho.
- T1.3 (03/12/2026): `automaticScopeLegend` (`mapStatus.service.ts`) + `<p className="map-panel__legend">` em
  `DeliveriesMapSection`; texto "Mostrando só as notas a caminho. Escolha uma situação para ver as outras." só no recorte
  automático (com nota a caminho e sem filtro). Contrato `test/deliveries/map-scope-legend.contract.ts` (com e sem nota a caminho).
  typecheck ok · lint ok · `bun run test` → 219 pass / 0 fail · prettier ok.
  Mutação: remover `&& !isFiltered` → contrato "sem nota a caminho, ou com filtro..." vermelho.
- T1.4 (03/12/2026): `contractor-proof-export.schema.ts` (`contractor_proof_exports` + `contractor_proof_export_outbox`; VARCHAR + CHECK,
  índice único parcial `contractor_proof_exports_active_idempotency_idx` em `pending|generating|ready`), constantes em
  `shared/contractor-proof-export.constant.ts` (teto 500, 7 dias, link 300 s, 5 tentativas — fáceis de trocar). Migration
  `drizzle/20261203161321_contractor_proof_exports/` gerada por `bun run db:generate` (aditiva: só `CREATE TABLE`).
  Contrato estático novo `test/database-migration/contractor-proof-exports.static.contract.ts` + lista de diretórios atualizada.
  `bun run typecheck` ok · eslint nos arquivos novos ok · prettier ok.
  `DRIZZLE_TEST_DATABASE_URL=$DATABASE_URL bun test --timeout 100000 ./test/database-migration.contract.test.ts` (o que o `make migration-test`
  roda via `db:test`, contra o Postgres de teste 65432) → 266 pass / 0 fail (inclui aplicar, restringir, reverter e reaplicar).
  Rollback escrito em `rollback.sql` (manual, com aprovação): recusa com pedido `pending/generating`, `DROP TABLE` do outbox e depois dos pedidos,
  remove a linha do diário (`deleted_migrations <> 1` aborta). Arquivos prontos no bucket ficam até expirar sozinhos.
  Nota: `scope_kind = 'all'` existe no CHECK (plano), mas o recorte do portal sempre é `bound`; o worker trata `all` como falha permanente.
- T1.5 (03/12/2026): API — `POST/GET /client/me/delivery-proof-exports`, `GET .../:id/link`, `POST .../:id/retry` (`deliveries.track`, balde
  `contractor-proof-export` 10/300 s) e `GET /contractor-portal/proof-exports`, `POST .../retries` (`settings.manage`, até 100 ids, resumo por item).
  Casos de uso em `contractor-portal/application/` (pedir, listar, link, gerar de novo, lista/reprocesso da equipe); repositório
  `drizzle-contractor-proof-export.repository.ts` (pedido + outbox na mesma transação, `ON CONFLICT DO NOTHING` no índice parcial, auditoria
  `contractor_proof_export.retry[.bulk]` em `audit_logs`). Erros `CONTRACTOR_PROOF_EXPORT_TOO_LARGE` (422) e `PORTAL_PROOF_EXPORT_NOT_FOUND` (404).
  Constantes de default em `shared/contractor-proof-export.constant.ts` (teto 500, 7 dias, link 300 s). A rota síncrona segue viva até a T1.8.
  Contratos novos (no `contractor-portal.contract.test.ts`): `proof-export-use-case`, `proof-export-routes`, `proof-export-tenant-safety` (texto de fonte).
  Integração nova `test/integration/contractor-proof-export.integration.ts` (na lista do `test:integration`): 6 pass — pedido+outbox juntos, 5 pedidos
  concorrentes = 1 criado, outro usuário/empresa não vê, `failed` libera a chave, reprocesso em massa só `failed`/`expired`, lista paginada com total.
  Ajustes de registro: `rate-limited-routes.contract.test.ts` (arquivo novo com teto no Postgres) e `deploy/staging-refresh/prune-source.sql`
  (as duas tabelas como `empty`).
  Gates: `bunx tsc --noEmit` ok · eslint nos arquivos tocados ok · prettier ok · suíte de contratos da API (`bun --env-file=../../.env.test test --timeout 120000`)
  16413 pass / 3 fail na 1ª rodada (os 2 de registro acima, corrigidos; e `cargo-preview-workbook-dos` — teto de células com a máquina carregada —, que
  passa isolado) · depois dos ajustes `./test/deploy` + `rate-limited-routes` 32 pass / 0 fail.
  Mutações (3 vermelhos): tirar `requestedByUserId` do `findForUser` → integração "só o pedido do dono…" + contrato de texto de fonte; `> MAX` → `> MAX + 1`
  → contrato "passou de 500 comprovantes…".
  Decisão registrada: o link do download usa `createSignedDownload` com `disposition: 'attachment'` e o bucket único do ambiente; o `scope_kind='all'`
  não é produzido pela API (o recorte do portal é sempre `bound`).
- T1.6: (pico de memória com 500 comprovantes em staging)
- T1.7:
- T1.8:
- T1.9: (login, renovação e logout nos três fronts em staging)
- T1.10: (aprovação do dono: data e forma)
- T1.11: (tabela de medidas do revisor de telas)

## Fase 2 — Relatório

- T2.1:
- T2.2:
- T2.3:
- T2.4:

## Fase 3 — Recomendações

- T3.1:
- T3.2:
- T3.3: (mutações do contrato negativo B2-SEG)
- T3.4:
- T3.5:

## Fase 4 — Assistente

- T4.1: (tabela de frases: N casam, N não casam; mutações)
- T4.2:
- T4.3:
- T4.4:
- T4.5: (caminho de envio é fila persistente? onde)
- T4.6:
- T4.7:
- T4.8:
- T4.9:

## Fase 5 — Publicação

- T5.1: (p95 das rotas novas; prints finais)
- T5.2:
- T5.3:

## Escaladas de modelo

| Task | De → para | Motivo |
| ---- | --------- | ------ |
