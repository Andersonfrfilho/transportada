# Tarefas — Feature 350

Contrato antes do código. Tudo para `staging`; nada para `main` sem o ok do Anderson.

## Fase 1 — API e worker

> 🤖 Modelo: `sonnet` (T1.1 é 🧠: desenho fechado no plan.md por `opus`)

- [x] **T1.1** [contrato primeiro] Consulta da carta vigente (D1), mapper do XML do evento, use case de leitura, rotas do
      painel e do motorista (JSON, XML, PDF stub), `correctionLetter` na listagem e no retrato; testes CA02, CA03, CA04 (404 de
      outra viagem), CA06; OpenAPI. — Modelo: sonnet
- [x] **T1.2** DACCE em PDF (`dacce-layout.policy.ts` + gateway sobre `drawFiscalSheet`), ligado às rotas `/pdf`; teste do
      layout com fixture. — Modelo: sonnet
- [x] **T1.3** Worker D7: reler o id de `stored_objects` no conflito da importação de evento; teste CA07. — Modelo: sonnet

## Fase 2 — Telas

> 🤖 Modelo: `sonnet`

- [x] **T2.1** Painel: ícone na linha + diálogo (ver PDF, baixar XML), pt-BR/en, contratos de tela; CA01/CA02. — Modelo: sonnet
- [x] **T2.2** App do motorista: selo na nota, "Ver" e "Compartilhar"; contratos de tela; CA04. — Modelo: sonnet

## Fase 3 — Bot

> 🤖 Modelo: `sonnet`

- [x] **T3.1** Item "Carta de correção" no menu do grupo, escolha da nota, envio de PDF + XML, frases; testes CA05/CA06. — Modelo: sonnet

## Fase 4 — Fechamento

> 🤖 Modelo: `sonnet`

- [x] **T4.1** Revisão independente (subagente separado) do código e dos prints (CA08). — Modelo: sonnet
- [ ] **T4.2** Staging: carta real importada, conferir CA01–CA08; `apps/api-transportada/CLAUDE.md` e runbook. — Modelo: sonnet
  - Painel e app do motorista verificados em staging em 02/12/2026 (evidence.md). **Pendente:** bot (CA05), prints em tema escuro e 375 px, `CLAUDE.md` da API e runbook.

## Prompt de execução

```text
/oh-my-claudecode:autopilot Execute a spec specs/350-a-carta-de-correcao-acompanha-a-nota/ (leia spec.md, plan.md e
tasks.md antes de começar). Uma task por vez, na ordem do tasks.md.
Modelos: Fases 1–3 → executor model=sonnet · revisão T4.1 → code-reviewer model=sonnet.
Escalada: gate falhou 2x → sobe um nível e registra em evidence.md.
Cada task fecha com typecheck + testes da app (contrato e, se tocar test/integration, integração) + commit isolado,
evidência em evidence.md.
Pare e pergunte antes de: deploy em produção, migration destrutiva, qualquer [NEEDS CLARIFICATION].
```
