# Tarefas — Feature 355

Alvo: staging. Uma task por vez, na ordem. Cada task fecha com `bun run typecheck`, testes da app (o script `test` e,
quando mexer em `test/integration/**`, também `bun --env-file=../../.env.test run test:integration`), commit isolado e
evidência em `evidence.md`. Teste novo entra na lista explícita do `package.json`.

## Fase 0 — Vetos do Anderson

> 🤖 Modelo: n/a

- [ ] T0.1 Confirmar ou vetar os defaults de "Dúvidas" da `spec.md`: só CT-e, oferta de fatura por 24 h, 500 notas e
      usuário responsável. Nenhum bloqueia a Fase 1, mas um veto muda as Fases 3–4.

## Fase 1 — Banco

> 🤖 Modelo: `sonnet`

- [x] T1.1 Teste de migration primeiro: `office_whatsapp_groups` (CHECK `@g.us`, único `(company_id, group_jid)`, FK do
      responsável) e colunas novas de `whatsapp_command_requests` (CHECK de canal, telefone só dígitos, índice parcial de
      `short_code`) — `test/integration/` — falha antes, passa depois.
- [x] T1.2 Migration aditiva + schema Drizzle; `make migration-test` (migration + rollback).
- [x] T1.3 Estender `lockWhatsappGroupIdentity` para a terceira tabela + teste de integração (o mesmo grupo não entra
      como escritório e motorista).

## Fase 2 — Cadastro do grupo (API)

> 🤖 Modelo: `haiku` (T2.1 → `sonnet`)

- [x] T2.1 Contratos das rotas `/office-whatsapp-groups*`: permissão `settings.manage`, `.strict()`, 409 de grupo com
      outro dono, 422 de responsável inválido, tenant negativo.
- [x] T2.2 Domínio, repositório `drizzle-office-whatsapp-group.repository.ts`, use cases `create*` e rotas, seguindo o
      molde de `contractor-occurrence-channel.routes.ts`; `GET …/available` reusa `fetchAllGroups`.
- [x] T2.3 Injeção em `main.ts` + auditoria `office_whatsapp_group.*`.

## Fase 3 — Comando no grupo (API)

> 🤖 Modelo: `sonnet` (T3.1 e T3.5 são 🧠 — validar com `architect` em `opus` antes de implementar)

- [x] T3.1 🧠 Desenho do despachante: ponto de entrada em `evolution-group-inbound.service.ts`, mudança em
      `decideGroupMessage`, como o pedido de canal `evolution_group` reaproveita preview/confirm da 144 sem o motor de
      grafo. Registrar a decisão em `evidence.md` antes do código.
- [x] T3.1b Corrigir o cadastro do grupo para exigir `CTE_ISSUANCE_PERMISSIONS` (`cte.manage` + `cte.submit`) no responsável, contrato primeiro (defeito D-a do T3.1 em `evidence.md`; vale também para a spec D2).
- [x] T3.2 Contratos das policies: `office-number-list.policy.ts` (números, faixas, separadores, limite 500, faixa
      invertida, zero, lixo) e `office-group-command.policy.ts` (`emitir`, `série`, `emitente`, `sim <código>`,
      `faturar <código> <dias>`, ajuda).
- [x] T3.3 Implementar as duas policies (aceite pelos contratos da T3.2).
- [x] T3.4 Integração primeiro e depois o repositório `drizzle-office-number-resolution.repository.ts`: número → nota da
      empresa sem CT-e autorizado. Ambíguo, inexistente e já emitido separados.
- [x] T3.5 🧠 Prévia e pedido pelo grupo: filtrar a classificação para CT-e (NFS-e vai em "fora"), gravar canal, grupo,
      telefone, `short_code` e índice de emitentes; expirar a prévia anterior da mesma pessoa. Contratos primeiro.
- [x] T3.6 Confirmação: conferência de `requesterPhone`, `short_code`, TTL, grupo ligado e responsável válido;
      respostas "só quem pediu", "prévia expirada", "grupo desligado", "sem responsável ativo". Contratos primeiro.
- [x] T3.7 Textos do bot no padrão da spec 300 (`whatsapp-bot-speech`), uma mensagem por turno e sem telefone no texto.
- [x] T3.8 Despachante e entrada do grupo (lacuna da primeira versão do `tasks.md`; desenho do architect, itens 1, 5 e 6 de
      `evidence.md` § T3.1): `findOfficeGroup` + `receiveOffice` em `evolution-group-inbound.service.ts` (antes de
      `findGroupDriver`; grupo de motorista intacto), `claimMessage` como primeira coisa, `requestOwner` pelo pedido aberto do
      remetente, ignorar edição/protocolo, `@lid` fora de 10–15 dígitos → `identity_unavailable`, limite de prévias por
      remetente em memória, log só com `error.name`/código (nunca `message`), `office-group-command.service.ts` ligando as
      policies (T3.3), a prévia (T3.5), a confirmação (T3.6) e os textos (T3.7). **Fica atrás de uma chave desligada** e só
      liga em `main.ts` depois da T4.2. Contratos e integração primeiro.

## Fase 4 — Resultado e fatura (API)

> 🤖 Modelo: `sonnet`

- [x] T4.1 Contratos: a liquidação do canal `evolution_group` não fatura, posta o resumo no grupo e grava
      `billing_offer_status = offered` com 24 h; sem CT-e autorizado, não há oferta.
- [x] T4.2 Implementar em `settle-whatsapp-command.use-case.ts` e resposta pelo gateway de grupo.
- [x] T4.2b Worker: `deliverSummary` envia ao grupo pelo sender Evolution com o pacer da 289 quando a rota devolve
      `delivery: { group }`, nunca à Meta; colunas novas no espelho `worker-transportada/src/database/whatsapp-command.schema.ts`.
      Contrato e integração do worker primeiro (molde: `worker main.ts` ~1478 e `whatsapp-command-settlement.routine.ts`).
- [x] T4.3 Contratos + `office-group-billing.use-case.ts`: `faturar <código> <dias>`, mesma pessoa, oferta válida,
      `billing.create` do responsável revalidado, uma fatura por tomador, idempotente, "já faturado" na repetição.
- [x] T4.4 Expirar ofertas vencidas (`offered → expired`) na rotina que já liquida pedidos, sem mensagem no grupo.

- [x] T4.5 Ligar tudo em `main.ts` (cadastro já ligado na T2.3): `officeGroups` no inbound do Evolution com o mesmo sender
      de grupo do pacer da 289, `bill` do T4.3, a confirmação, a liquidação do T4.2. Só depois de T4.1–T4.4 verdes. Contrato de
      que o Evolution sem `officeGroups` segue igual e prova de ponta (integração) com o `main` montado quando houver molde.

## Fase 5 — Painel

> 🤖 Modelo: `sonnet` (T5.3 → `haiku`)

- [x] T5.1 Configurações → "Grupo do escritório no WhatsApp" com componentes `shadcn/ui` existentes: lista, seletor de
      grupo, responsável, ligar/desligar e remover. Inclui o aviso do D1 no próprio bloco ("quem estiver no grupo emite
      CT-e").
- [x] T5.2 Rota de origem `GET /whatsapp-command-origins` (contrato primeiro) e a linha "Pedido pelo WhatsApp…" no
      detalhe do lote e da fatura.
- [x] T5.3 Locales e testes de tela na lista do `package.json`; prints claro/escuro e desktop/celular.

## Fase 6 — Staging

> 🤖 Modelo: `sonnet`

- [ ] T6.1 Roteiro em `specs/355-o-escritorio-emite-pelo-grupo/t61-roteiro.md`: grupo de teste, os 10 critérios de
      aceite e nota em **homologação**. Executado pelo Anderson.
      Roteiro escrito; execução pendente do Anderson.
- [x] T6.2 Runbook (`docs/runbooks/evolution-staging.md`): cadastrar, desligar e ler o rastro; `bunx prettier --write`.
- [x] T6.3 Revisão final: `code-reviewer` + `security-reviewer` (foco em procuração, telefone e tenant).

A ida a `main` segue a promoção normal de staging, com aprovação humana.

## Prompt de execução

```text
/oh-my-claudecode:autopilot Execute a spec specs/355-o-escritorio-emite-pelo-grupo/ (leia spec.md, plan.md e
tasks.md antes de começar; leia também specs/144-o-comando-chega-pelo-whatsapp/spec.md D4–D6 e
apps/api-transportada/CLAUDE.md). Crie o worktree com `make worktree NAME=spec-355`. Uma task por vez, na ordem do
tasks.md. A Fase 0 é do Anderson: se ele não tiver vetado nada, siga com os defaults da spec.
Modelos: Fase 1 → executor model=sonnet · Fase 2 → executor model=haiku (T2.1 → sonnet) · Fase 3 → executor
model=sonnet, T3.1 e T3.5 🧠 → validar com architect model=opus antes de implementar · Fase 4 → executor model=sonnet ·
Fase 5 → executor model=sonnet (T5.3 → haiku) · Fase 6 → sonnet · revisão final → code-reviewer model=sonnet +
security-reviewer.
Briefs de executor mandam ler ~/.claude/rules/rules/security.md, code-standart.md e feature-review.md.
Escalada: gate falhou 2x → sobe um nível (haiku→sonnet→opus) e registra em evidence.md.
Cada task fecha com bun run typecheck + script test da app (+ test:integration com --env-file quando mexer em
test/integration) + commit isolado, evidência em evidence.md. Teste novo entra na lista do package.json.
Pare e pergunte antes de: deploy, migration destrutiva (o rollback da Fase 1 é), qualquer [NEEDS CLARIFICATION],
mandar mensagem real por WhatsApp fora do grupo de teste de staging, emitir CT-e fora de homologação, e qualquer
mudança em pacote @adatechnology.
```
