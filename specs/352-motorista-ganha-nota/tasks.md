# Tarefas — Feature 352

Contrato antes do código. Tudo para `staging` (depois da 351); nada para `main` sem o ok do Anderson.

## Fase 1 — Regra, leitura e configuração

> 🤖 Modelo: `sonnet` (decisões de regra já fechadas pelo dono; sem arquitetura nova)

- [x] **T1.1** [contrato primeiro] `test/fleet-domain/driver-score-gains.contract.ts` (CA01–CA05, canal, clamp, zero); `computeDriverScore`. — Modelo: sonnet
- [x] **T1.2** Migration aditiva `20261202210357_driver_score_gains` + rollback; schema, política, repositórios, zod, rota do `PUT` (CA06). — Modelo: sonnet
- [x] **T1.3** [contrato primeiro] `test/integration/driver-score.integration.ts`: fluxo na ordem por SQL, foto sem posição, WhatsApp, nota null só com WhatsApp. — Modelo: sonnet
- [x] **T1.4** `GET /fleet/drivers/:id/score` com `gains` (contrato HTTP). — Modelo: sonnet

## Fase 2 — Telas

> 🤖 Modelo: `sonnet` (painel) · `haiku` (locales e dica do app)

- [x] **T2.1** Painel: quatro campos de ganho, validação tolerante, ficha com ganhos; contratos em `test/trip` e `test/fleet`. — Modelo: sonnet
- [x] **T2.2** Locales pt/en e `scoreHint` do app do motorista. — Modelo: haiku

## Fase 3 — Fechamento

> 🤖 Modelo: `haiku`

- [x] **T3.1** `apps/api-transportada/CLAUDE.md` (seção da nota) e `evidence.md`; gates. — Modelo: haiku
- [ ] **T3.2** Staging: conferir a nota de um motorista e o detalhamento depois do deploy (sem gravar dado). — Modelo: haiku

## Prompt de execução

```text
/oh-my-claudecode:autopilot Execute a spec specs/352-motorista-ganha-nota/ (leia spec.md, plan.md e tasks.md
antes de começar). Uma task por vez, na ordem do tasks.md.
Modelos: Fase 1 → executor model=sonnet · Fase 2 → executor model=sonnet/haiku · Fase 3 → executor model=haiku.
Escalada: gate falhou 2x → sobe um nível e registra em evidence.md.
Cada task fecha com typecheck + testes da app (contrato e integração) + commit isolado, evidência em evidence.md.
Pare e pergunte antes de: deploy em produção, migration destrutiva, qualquer [NEEDS CLARIFICATION].
```
