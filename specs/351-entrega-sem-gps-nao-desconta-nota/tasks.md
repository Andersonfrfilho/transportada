# Tarefas — Feature 351

Contrato antes do código. Tudo para `staging`; nada para `main` sem o ok do Anderson.

## Fase 1 — Regra e leitura do histórico

> 🤖 Modelo: `sonnet` (decisão de regra já fechada pelo dono; sem arquitetura nova)

- [x] **T1.1** [contrato primeiro] `test/trip-delivery-proof/punctuality-gps-off.contract.ts` reescrito para a regra nova (CA01–CA03);
      `isAway` ajustado e D4c removida. — Modelo: sonnet
- [x] **T1.2** [contrato primeiro] `test/integration/driver-score.integration.ts`: histórico `away` com foto com posição e evento sem
      posição não pesa; controles que continuam pesando; penalidades do painel (CA04–CA06). `readProofPunctuality` + repositório. — Modelo: sonnet
- [x] **T1.3** `test/integration/delivery-proof-gps-off.integration.ts` alinhado à regra nova (foto do app sem GPS no evento = `on_time`). — Modelo: sonnet

## Fase 2 — Fechamento

> 🤖 Modelo: `haiku`

- [x] **T2.1** `apps/api-transportada/CLAUDE.md` (seção da nota) e `evidence.md`; gates: typecheck, contrato, integração, lint. — Modelo: haiku
- [ ] **T2.2** Staging: conferir a nota do motorista do caso real depois do deploy (sem gravar dado). — Modelo: haiku

## Prompt de execução

```text
/oh-my-claudecode:autopilot Execute a spec specs/351-entrega-sem-gps-nao-desconta-nota/ (leia spec.md, plan.md e
tasks.md antes de começar). Uma task por vez, na ordem do tasks.md.
Modelos: Fase 1 → executor model=sonnet · Fase 2 → executor model=haiku.
Escalada: gate falhou 2x → sobe um nível e registra em evidence.md.
Cada task fecha com typecheck + testes da app (contrato e integração) + commit isolado, evidência em evidence.md.
Pare e pergunte antes de: deploy em produção, migration destrutiva, qualquer [NEEDS CLARIFICATION].
```
