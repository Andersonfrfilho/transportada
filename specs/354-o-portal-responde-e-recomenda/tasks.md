# Tasks — 354 O portal responde e recomenda

Uma task por vez, na ordem. **Teste de contrato/aceite antes da implementação**; toda asserção nova provada por mutação
(mutação e vermelho no `evidence.md`). Cada task fecha com typecheck (`bun run typecheck`), lint da app
(`cd apps/<app> && bun run lint`), testes da app pelo **script** do `package.json` e commit isolado com pathspec explícito.

Comandos de teste (nunca `bun test` cru):

- API contrato: `cd apps/api-transportada && bun --env-file=../../.env.test test --timeout 120000`
- API integração: `cd apps/api-transportada && bun --env-file=../../.env.test run test:integration`
- Worker: `bun run --cwd apps/worker-transportada test` · integração `make worker-integration`
- Portal: `bun run --cwd apps/frontend-client test` · Painel: `bun run --cwd apps/frontend-transportada test`
- Migration: `make migration-test`

Registro de teste: contrato novo do portal entra como `import` em `apps/api-transportada/test/contractor-portal.contract.test.ts`;
arquivo de topo novo entra na lista `"test"` do `package.json` da app (o `test/test-registry/declaration.contract.ts`
reprova se faltar). No portal, agregador novo entra no script `test` de `apps/frontend-client/package.json`.

Cada fase é publicável sozinha, nesta ordem dentro da fase: migration → API → worker → painel → portal (ADR-0081 §9).
Nenhum `[NEEDS CLARIFICATION]` aberto. B3 (CNPJs possíveis) está fora da v1 (spec, "Fora do escopo v1").

## Fase 0 — Decisões gravadas

> 🤖 Modelo: `opus` 🧠 — decisões herdadas por todas as fases.

- [ ] **T0.1** 🧠 Revisar e aceitar **ADR-0118** (motor por regras) e **ADR-0119** (PDF como job), já redigidas como
      "proposto" em `docs/adr/`; escrever a **emenda da ADR-0050** (03/12/2026 — agregado de cobertura por cidade em
      faixa, nada de outro contratante). Conferir com `architect` (opus) contra `code-standart.md` §18/§19,
      `security.md` §1/§2 e a constituição. Aceite: três arquivos com status "aceito"; `bunx prettier --check docs/adr`
      verde.

## Fase 1 — Correções (D1–D6)

> 🤖 Modelo: `sonnet` (T1.1, T1.3, T1.8 → `haiku`; T1.10 produção é humana)

- [ ] **T1.1** (haiku) **D3** — extrair `modules/shared/ContractorNotBound.component.tsx` do `DeliveryList.page.tsx` e usar
      no `Summary.page.tsx` para `CONTRACTOR_NOT_BOUND`. Contrato primeiro em `apps/frontend-client/test/reports/`
      (agregado `deliveries.contract.test.ts`). Aceite: teste do portal verde; texto "Este usuário não está ligado a um
      contratante." no Resumo com a API devolvendo 403 `CONTRACTOR_NOT_BOUND`.
- [ ] **T1.2** (sonnet) **D2** — navegação com alvo `{ tab, accessKey? }` em `src/main.tsx`; `Summary.page.tsx` passa a
      chave do pino; `DeliveryList.page.tsx` recebe `initialAccessKey` e usa `openFromMap`; alvo consumido uma vez.
      Arquivos: `main.tsx`, `PortalHeader.component.tsx`, `Summary.page.tsx`, `DeliveriesMapSection.component.tsx`,
      `DeliveryList.page.tsx`. Aceite: contrato do portal "pino do Resumo abre o detalhe da nota" verde; portal verde.
- [ ] **T1.3** (haiku) **D5** — legenda "Mostrando só as notas a caminho. Escolha uma situação para ver as outras." quando o
      recorte automático está ativo. Arquivos: `DeliveriesMap.component.tsx`/`DeliveriesMapSection.component.tsx`,
      locale. Aceite: contrato do portal (com e sem nota a caminho) verde.
- [ ] **T1.4** (sonnet) **D1 banco** — `contractor-proof-export.schema.ts` (pedidos + outbox, CHECKs, índice único
      parcial), migration aditiva pelo journal, rollback escrito no `evidence.md`. Aceite: `db:generate` sem pendência,
      `schema-snapshot.contract.ts` verde, `make migration-test` verde.
- [ ] **T1.5** (sonnet) **D1 API** — casos de uso (pedir, listar, link, gerar de novo), rotas do portal e do painel,
      erros `CONTRACTOR_PROOF_EXPORT_TOO_LARGE` e `PORTAL_PROOF_EXPORT_NOT_FOUND`, rate limit, auditoria do "gerar de novo"
      e do reprocesso em massa. Contratos primeiro: idempotência (201/200), teto 500, vazio 404, recorte (outro
      contratante/empresa = 404), link só `ready` e só do dono, `scope_signature` mudou → 404, tenant-safety por texto de
      fonte. Integração: pedido + outbox na mesma transação. Aceite: contrato e integração da API verdes.
- [ ] **T1.6** (sonnet) **D1 worker** — relay, topologia, consumidor, renderer copiado com contrato de paridade
      (`proof-pdf-lines.golden.json` conferido também por um contrato novo na API), upload em fluxo `create-only`,
      classificação de erro, backoff, rotina de lease vencido com trava consultiva, alerta no sino, rotina de expiração.
      Aceite: `bun run --cwd apps/worker-transportada test` e `make worker-integration` verdes (pendente→pronto;
      bucket fora→retry→falhou com motivo; lease vencido retomado; mensagem repetida não gera dois arquivos); em
      staging, pico de memória com 500 comprovantes anotado no `evidence.md` (acima de 300 MB → baixar o teto e
      registrar).
- [ ] **T1.7** (sonnet) **D1 portal + painel** — portal: `ProofsPdfButton` cria pedido, "Meus PDFs" com estados, baixar,
      gerar de novo, consulta enquanto houver pendente; painel: aba "PDFs do portal" (zebrada, paginação no servidor,
      total, filtros, reprocesso em massa com resumo por item). Aceite: testes do portal e do painel verdes.
- [ ] **T1.8** (haiku) **D1 limpeza** — depois do portal novo **publicado em staging e conferido**: remover
      `GET /client/me/delivery-proofs-pdf`, `export-contractor-proof-pdf.use-case.ts`, `CONTRACTOR_PROOF_PDF_MAX_PROOFS`,
      o `inFlight` e `CONTRACTOR_PROOF_PDF_BUSY`, com os contratos deles. Aceite: `grep -rn "delivery-proofs-pdf\|CONTRACTOR_PROOF_PDF_BUSY" apps/`
      vazio; contrato da API e portal verdes.
- [ ] **T1.9** (sonnet) **D4 staging** — `.railway/railway.ts` (`VITE_KEYCLOAK_URL` nos três fronts, hostname do
      Keycloak, issuer da API), `deploy/keycloak/realm.json` + `test/deploy/keycloak-realm.contract.ts` com as origens do
      portal e do motorista, `scripts/railway-domain-variables.py` cobrindo `client` e `driver`, runbook com passo a passo e
      volta. Aplicar em staging, conferir login/renovação/logout nos três fronts e só então tirar `*.up.railway.app` de
      `FRONTEND_ORIGIN` de staging. Aceite: contrato do realm verde; `railway config plan` sem surpresa; login nos três
      fronts registrado no `evidence.md`.
- [ ] **T1.10** ⛔ (humano) **D4 produção** — **só com aprovação escrita do dono**, em janela combinada: mesmos passos da
      T1.9 em produção, runbook atualizado. Aceite: login nos três fronts em produção e `FRONTEND_ORIGIN` sem Railway.
- [ ] **T1.11** (sonnet) **D6** — revisor de telas separado (agente diferente de quem escreveu) no Resumo, mapa, "Meus
      PDFs" e "PDFs do portal" em 1366, 1150, 768 e 375, com medidas por JS (sobreposição, folga ≥ 4 px, largura de rolagem ≤ largura visível, alvo ≥ 44 px no celular). Aceite: tabela de medidas no `evidence.md`, nenhum item reprovado aberto.

## Fase 2 — Relatório (C)

> 🤖 Modelo: `sonnet`

- [ ] **T2.1** (sonnet) Consultas em `contractor-delivery-breakdown.query.ts` sobre a base comum de recorte e período
      (extrair `contractor-delivery-scope.support.ts` se preciso; nenhuma condição copiada); decidir a normalização do
      motivo de devolução pelo que o banco tem (sem migration de extensão) e registrar. Aceite: integração nova
      `./test/integration/contractor-portal-breakdowns.integration.ts` verde — linhas + "Outros" = total do resumo,
      período anterior correto, vizinho fora, valores como `numeric`.
- [ ] **T2.2** (sonnet) Caso de uso e rota `GET /client/me/delivery-breakdowns`, schema de saída fechado. Contratos primeiro:
      período (mesmas regras da 353), payload fechado, campos proibidos, tenant-safety por texto de fonte. Aceite:
      contrato da API verde.
- [ ] **T2.3** (sonnet) Portal: seções do relatório no Resumo (no prazo por cidade/cliente, devoluções por motivo/cliente,
      valor por semana/mês × anterior, top 10, pararam de comprar, tempo por cidade) e CSV de cada tabela com escape de
      fórmula. Aceite: testes do portal verdes (CSV com `=1+1` sai escapado).
- [ ] **T2.4** (sonnet) Revisor de telas separado no Resumo com as tabelas novas (4 larguras, medidas por JS). Aceite:
      tabela de medidas no `evidence.md`.

## Fase 3 — Recomendações (B)

> 🤖 Modelo: `sonnet` (T3.3 é 🧠 — `opus`)

- [ ] **T3.1** (sonnet) Configuração: `company_contractor_portal_settings` (migration aditiva, `make migration-test`),
      `GET/PUT /company-settings/contractor-portal` com auditoria antes/depois, `GET /client/me/portal-features`, aba
      "Portal do contratante" no painel (liga/desliga assistente, recomendações, cidades de cobertura; dias para inativo
      1–365, padrão 30) com Stepper da casa, sem controle nativo. Aceite: contratos da API (permissão, validação, padrão
      sem linha) e testes do painel verdes.
- [ ] **T3.2** (sonnet) `listServedRecipients` (paginação, total, busca, ordenação, `daysSinceLastOrder`, `isInactive`,
      pino da última parada) reusando `listStoppedRecipients` da T2.1; rota `GET /client/me/recommendations/recipients` com
      guarda de recurso (desligado → 404). Aceite: contrato e integração verdes (inativo pelo N da empresa).
- [ ] **T3.3** 🧠 (opus) `listCoverageCities` e `GET /client/me/recommendations/coverage-cities` com **B2-SEG**: schema
      `.strict()`, faixa de frequência, piso de 3 viagens, subtração das cidades do recorte, nada de participante fora da
      subconsulta. Contrato negativo primeiro (destinatário de outro contratante na cidade: nome, documento, valor e
      contagem exata ausentes; cidade com 2 viagens ausente; cidade do próprio recorte ausente), provado por mutação.
      Revisão por `security-reviewer` (opus). Aceite: contrato + integração verdes, mutações registradas.
- [ ] **T3.4** (sonnet) Portal: aba "Recomendações" (escondida se desligada), tabela zebrada com paginação no servidor,
      total e busca; mapa dos clientes; inativos destacados com pílula; cidades sugeridas com a faixa ("toda semana",
      "algumas vezes por mês"); `CONTRACTOR_NOT_BOUND` tratado. Aceite: testes do portal verdes.
- [ ] **T3.5** (sonnet) Revisor de telas separado na aba Recomendações e na aba de configuração do painel (4 larguras).
      Aceite: tabela de medidas no `evidence.md`.

## Fase 4 — Assistente (A)

> 🤖 Modelo: `sonnet` (T4.1 → contrato escrito por `sonnet`, revisado por `architect` opus 🧠; T4.7 → `haiku`)

- [x] **T4.1** 🧠 Motor puro (`contractor-portal/domain/assistant/*`): normalizador, extrator, tabela de intents,
      assinatura. **Contrato primeiro**: tabela com ≥ 60 frases que casam (acento, erro de digitação, abreviação, número
      com série, chave, cidade do recorte, período) e ≥ 15 que não casam (CA07). Revisão do vocabulário e das prioridades
      por `architect` (opus). Aceite: contrato da API verde, mutações (tirar sinônimo, tirar tolerância) registradas.
- [x] **T4.2** (sonnet) `findContractorDeliveriesByNumber` (recorte inteiro, até 5, sem teto de 100) e os 10 respondedores
      reusando as consultas existentes e as da Fase 2. Aceite: integração verde (nota antiga achada; nota de outro
      contratante = não encontrada).
- [x] **T4.3** (sonnet) Banco `contractor_assistant_questions` (migration aditiva, `make migration-test`); caso de uso
      `ask-contractor-assistant`, rotas do portal (perguntar, minhas perguntas, marcar lida), rate limit 30/300 s, guarda de
      recurso, deduplicação de 24 h, log sem texto. Contratos: payload fechado, 429, 404 desligado, tenant-safety, CA09
      (texto ausente dos logs capturados). Aceite: contrato e integração verdes.
- [x] **T4.4** (sonnet) Permissão `portal-questions.answer` (só `company-admin`, concedível por grupo); rotas do painel
      (lista com paginação/total/busca/filtros/agrupadas/exportar, responder, automáticas e descartes em massa com resumo),
      `409 PORTAL_QUESTION_ALREADY_HANDLED`, auditoria sem texto. Aceite: contratos (permissão, concorrência, auditoria)
      verdes.
- [x] **T4.5** (sonnet) Aviso por e-mail: `assistant-answered.html` versionado, script de publicação idempotente por chave,
      variáveis no catálogo do editor, envio pela porta já usada pelo `contractor-portal-notifier.gateway.ts` com chave
      `assistant-answered:<questionId>`. **Conferir primeiro que o caminho de envio é fila persistente** (§18); se não for,
      parar e registrar no `evidence.md` antes de seguir. Gravar o modelo em staging pede aprovação. Aceite: contrato do
      renderer (sem corpo da resposta no e-mail, HTML válido) e integração do envio verdes.
- [x] **T4.6** (sonnet) Painel: página "Perguntas do portal" (zebrada, busca primeiro, filtros, total, paginação no
      servidor, CSV e Excel "todos do filtro"/"só esta página", agrupadas, responder em diálogo, ações em massa). Portal:
      botão e painel do assistente (folha de tela cheia no celular), sugestões, cartões com "abrir nota" pela navegação
      da T1.2, "Minhas perguntas" com selo de não lida. Aceite: testes do painel e do portal verdes.
- [x] **T4.7** (haiku) Bot da 348 passa a usar o normalizador e o extrator comuns, **sem mudar comportamento**. Aceite:
      contratos atuais do bot verdes sem edição de expectativa.
- [x] **T4.8** (sonnet) Rotina do worker `contractor-assistant-question-purge` (diária, tratadas há > 180 dias, trava
      consultiva). Aceite: teste do worker verde.
- [ ] **T4.9** (sonnet) Revisor de telas separado no assistente (portal) e na fila (painel), 4 larguras, medidas por JS.
      Aceite: tabela de medidas no `evidence.md`.

## Fase 5 — Publicação e revisão final

> 🤖 Modelo: `sonnet` (revisão final `code-reviewer` model=`sonnet`; T5.2 `security-reviewer` model=`opus` 🧠)

- [ ] **T5.1** (sonnet) Por fase: subir a staging na ordem migration → API → worker → painel → portal; ligar os recursos na
      configuração de staging; conferir com o contratante do cliente piloto em staging (resumo, recortes, recomendações,
      assistente, PDF de 300+ comprovantes); p95 das rotas novas anotado. Atualizar `CLAUDE.md` da API e do portal e o
      runbook. Aceite: `evidence.md` com prints finais (uma vez) e medidas.
- [ ] **T5.2** 🧠 Revisão de segurança das rotas novas (recorte, B2-SEG, texto fora de log, link assinado) e revisão de
      código final. Aceite: relatório no `evidence.md`, nenhum achado alto aberto.
- [ ] **T5.3** ⛔ (humano) Promoção a `main` de cada fase só com aprovação do dono; recursos seguem desligados em produção
      até ele ligar.

## Fase 6 — Pedidos do dono de 03/12/2026

> 🤖 Modelo: `sonnet` (desenho em `plan.md` § Fase 6). Executar na ordem abaixo; T6.x entram antes da T5.1.

- [x] **T6.1** (sonnet) RF-X1: faixa de homologação de largura total, fixa no topo, fora do contêiner, em portal, painel e app do motorista. Aceite: contrato de render (primeiro elemento da raiz, fora do contêiner) por app.
- [x] **T6.2** (sonnet) RF-X2: zebra no componente base (`ui-table`, cartões, listas do painel). Aceite: contrato de estilo no componente base; AA nos dois temas.
- [x] **T6.3** (sonnet) RF-B3: ícone por status, veículo por tipo (API `vehicleCategory` + mapeamento), pino que contém o ícone, agrupamento de pinos coincidentes. Aceite: contrato do portal (um ícone por status, fallback, reduced-motion, agrupamento) + contrato da API (só categoria, nunca placa).
- [x] **T6.4** (sonnet) RF-B4: rota marcada por ordem relativa. Aceite: contrato negativo (nenhum `position` real, nenhuma parada alheia, ordem relativa 1..n) + render.
- [x] **T6.5** (sonnet) RF-B5: atualização automática. Aceite: contratos de contagem, pausa oculta, pausa com detalhe aberto e backoff em 429.
- [x] **T6.6** (sonnet) RF-B6: Coletas por contratante (migration com backfill, `portal-features`, recusa na rota, chave no painel). Aceite: contratos (aba some, rota recusa, admin com mistura) + teste de migration do backfill.
- [x] **T6.7** (sonnet) RF-B1: tempo por etapa da ocorrência (API + Resumo + CSV). Aceite: contrato e integração; etapa sem dado some.
- [x] **T6.8** (sonnet) RF-B2: tempo no cliente (API + Resumo + CSV). Aceite: contrato e integração; negativo de outro contratante; `recordedTogether` fora da conta.
- [ ] **T6.9** (sonnet) Revisor de telas separado em tudo o que a Fase 6 mexeu (4 larguras, medidas por JS). Aceite: tabela de medidas no `evidence.md`.
- [x] **T6.10** (sonnet) RF-X3: aba aberta do portal recarrega sozinha em versão nova (`autoUpdate` + `registerSW` + checagem de 60 s e na volta da aba + estado em `sessionStorage`). Aceite: contrato de configuração do SW e de paridade com o painel, testes do agendamento e da sessão.
- [x] **T6.11** (sonnet) Pino do mapa do portal: nota não despachada no barracão; a caminho no último evento com coordenada do motorista, ou saindo do barracão sem nenhum; entregue/devolvida no endereço de entrega; sem barracão geocodificado a nota fica fora e o contador diz quantas. Rota `GET /client/me/depot-point` (reaproveita `createRouteDepotQuery`). Aceite: contrato da rota (com e sem barracão, 403 sem permissão) + contrato do pino por situação.
- [x] **T6.12** (sonnet) Destravar o CI: as listas exatas de chaves da listagem de ocorrência do portal (spec 164) ganham `firstResponseAt` e `resolvedAt`. Aceite: integração `cargo-arrival-occurrence-reach` e `trip-occurrence-case` verdes.
- [x] **T6.13** (sonnet) Botão de ação da linha de Entregas: o ícone vira "fechar" quando a linha está aberta. Aceite: teste do componente nos dois estados (ícone, rótulo, `aria-expanded`).
- [x] **T6.14** (sonnet) "Atualizar agora": ícone de atualizar (gira enquanto atualiza, sem animação com `prefers-reduced-motion`), alinhado à direita da barra, alvo de 44 px. Aceite: teste do componente (ícone e rótulo).
- [x] **T6.15** (sonnet) Reprovação do revisor de telas: "Atualizar agora" encosta na borda direita do conteúdo; mapa filtrado sem nota não diz "sem endereço"; folga no "Agendar recebimento"; ocorrência em aberto conta igual no KPI, no bloco por tipo, nas etapas e na lista (só tratativa visível ao portal, mesmo período, aberta = andamento da 266 não resolvido); clicar no tipo lista as do período. Aceite: `contractor-portal-open-occurrences.integration` (três números iguais) e contratos do `frontend-client`.

## Prompt de execução

```text
/oh-my-claudecode:autopilot Execute a spec specs/354-o-portal-responde-e-recomenda/ (leia spec.md, plan.md e
tasks.md antes de tocar em código; leia também docs/adr/0118 e 0119). Trabalhe num worktree próprio
(make worktree NAME=spec-354). Uma task por vez, na ordem do tasks.md, fase por fase (0 → 1 → 2 → 3 → 4 → 5).
Modelos: Fase 0 → opus 🧠 (architect model=opus revisa as ADRs) · Fase 1 → executor model=sonnet
(T1.1, T1.3, T1.8 → executor model=haiku) · Fase 2 → executor model=sonnet · Fase 3 → executor model=sonnet,
T3.3 🧠 → opus com security-reviewer model=opus · Fase 4 → executor model=sonnet, T4.1 🧠 contrato revisado por
architect model=opus, T4.7 → executor model=haiku · Fase 5 → executor model=sonnet, T5.2 🧠 security-reviewer
model=opus, revisão final code-reviewer model=sonnet.
Telas: T1.11, T2.4, T3.5 e T4.9 são feitas por um agente revisor de telas separado de quem escreveu, em 1366, 1150,
768 e 375, com medidas por JS.
Escalada: gate falhou 2x → sobe um nível (haiku→sonnet→opus) e registra em evidence.md.
Cada task fecha com typecheck + lint da app + testes pelo script do package.json (API: contrato e, quando tocar banco,
integração com --env-file=../../.env.test) + commit isolado com pathspec explícito, evidência em evidence.md.
Contrato antes da implementação, toda asserção nova provada por mutação.
Pare e pergunte antes de: empurrar para staging, qualquer migration aplicada fora do teste, gravar modelo de e-mail
em staging, T1.10 (Keycloak em produção — só com aprovação escrita do dono), T5.3 (promoção a main), qualquer deploy
em produção, e se a T4.5 achar que o envio de e-mail não é fila persistente.
```
