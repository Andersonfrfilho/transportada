# Plano técnico — 354

## Contexto e premissas

- Base: `origin/staging` em 03/12/2026 (último commit do portal: 1d8f348e9). Tudo o que está em "Já publicado" da spec é
  chão, não trabalho.
- Quatro entregas independentes, publicadas nesta ordem: **Fase 1 Correções → Fase 2 Relatório → Fase 3 Recomendações →
  Fase 4 Assistente**. Cada fase sobe sozinha para staging (API primeiro, worker, painel, portal — ADR-0081 §9).
- Fase 0 grava as decisões caras em ADR antes de qualquer código: **ADR-0118** (motor do assistente por regras),
  **ADR-0119** (exportação assíncrona de comprovantes) e emenda da **ADR-0050** (agregado de cobertura no portal).
- Nenhuma biblioteca nova. PDF segue com `pdfkit` (já no repositório). Planilha do painel com o
  `writeBrandedSpreadsheet.service.ts` existente.

## Arquitetura e arquivos afetados

### Fase 1 — Correções

**D1 — PDF assíncrono (ADR-0119).**

- Banco (`apps/api-transportada/src/database/`): `contractor-proof-export.schema.ts` com
  `contractor_proof_exports` e `contractor_proof_export_outbox` (mesmo desenho dos ~25 outbox existentes:
  `claim_owner`, `claim_expires_at`, `attempt`, `next_attempt_at`, `published_at`).
  - `contractor_proof_exports`: `id uuid` (v7), `company_id`, `requested_by_user_id`, `membership_id`,
    `scope_kind varchar` (`bound` | `all`), `scope_tax_ids text[]` (snapshot do recorte no pedido), `scope_signature`
    (sha-256 dos documentos ordenados), `filter jsonb` (`from`, `to`, `status`, `q` já validados),
    `idempotency_key` (sha-256 de empresa + usuário + assinatura + filtro normalizado), `status varchar`
    (`pending` | `generating` | `ready` | `failed` | `expired`), `proof_count`, `attempt`, `max_attempts` (5),
    `next_attempt_at`, `failure_code varchar`, `object_key`, `size_bytes`, `ready_at`, `expires_at`, `created_at`,
    `updated_at`. Índice único parcial `(company_id, idempotency_key) where status in ('pending','generating','ready')`.
    Sem ENUM nativo (VARCHAR + CHECK).
- API (`contractor-portal`):
  - `application/request-contractor-proof-export.use-case.ts` — valida filtro (mesmo zod da lista), conta comprovantes
    (`>500` → `CONTRACTOR_PROOF_EXPORT_TOO_LARGE`; `0` → `CONTRACTOR_DELIVERY_PROOFS_EMPTY`), insere pedido + outbox na
    mesma transação, ou devolve o existente pelo índice único (`ON CONFLICT DO NOTHING` + leitura).
  - `application/list-contractor-proof-exports.use-case.ts` (últimos 20 do usuário) e
    `application/read-contractor-proof-export-link.use-case.ts` (link assinado 300 s, só do próprio pedido, só `ready`,
    só se `scope_signature` ainda bate com o recorte atual — senão 404).
  - `application/retry-contractor-proof-export.use-case.ts` (de `failed`/`expired` cria pedido novo; auditado).
  - `presentation/contractor-proof-export.routes.ts`:
    `POST /client/me/delivery-proof-exports` (201 novo / 200 existente),
    `GET /client/me/delivery-proof-exports`, `GET /client/me/delivery-proof-exports/:id/link`,
    `POST /client/me/delivery-proof-exports/:id/retry`. `deliveries.track`, `rateLimit` postgres
    `contractor-proof-export` 10/300 s (o mesmo de hoje). O `:id` é uuid do próprio pedido, consultado sempre com
    `requested_by_user_id` + `company_id` (não é id de entidade de negócio de terceiro).
  - Painel: `GET /contractor-portal/proof-exports` (lista paginada para a equipe, `settings.manage`) e
    `POST /contractor-portal/proof-exports/retries` (em massa, resumo por item, auditado).
  - Erros em `shared/errors/codes.ts` e `domain/contractor-portal.error.ts`.
- Worker (`apps/worker-transportada/src/contractor-proof-export/`): relay do outbox (padrão `outbox/`), consumidor
  RabbitMQ (topologia nova em `messaging/contractor-proof-export-rabbitmq-topology.ts`), caso de uso que:
  marca `generating`; lê as notas e comprovantes pelo `scope_tax_ids` + filtro (consulta própria do worker, mesma
  condição de período/situação — nenhuma app importa outra); escreve o PDF em fluxo (pdfkit → upload multipart do
  provider de storage; imagem lida uma a uma, concorrência 4); grava `contractor-proof-exports/<companyId>/<exportId>/<attempt>.pdf`
  com `create-only`; marca `ready` com `expires_at = ready_at + 7 dias`.
  - Classificação de erro: bucket/rede = temporário (backoff exponencial 30 s · 2^n, até 5); filtro inválido / recorte
    vazio = permanente (`failed` com motivo).
  - Recuperação: rotina de minuto retoma `generating` com lease vencido e `pending` sem outbox publicado; trava consultiva
    (`pg_try_advisory_lock`) para uma instância só.
  - Alerta: falha esgotada gera aviso no sino (canal INBOX do módulo de notificação) para quem tem `settings.manage`.
  - Expiração: rotina diária marca `expired` e apaga o objeto do bucket.
  - Renderer: cópia do layout da 253 em `contractor-proof-export/infrastructure/contractor-proof-pdf.renderer.ts` e da
    política de linhas; **contrato de paridade** pelo mesmo arquivo de referência
    (`proof-pdf-lines.golden.json`, versionado nas duas apps) que os testes da API e do worker conferem.
- Portal (`apps/frontend-client`): `modules/shared/ProofsPdfButton.component.tsx` passa a criar pedido;
  `modules/shared/ProofExports.component.tsx` ("Meus PDFs": estado, data, quantidade, Baixar, Gerar de novo; consulta com
  `refetchInterval` enquanto houver `pending`/`generating`); `proofExports.query.ts`. Download por navegação ao link
  assinado (não `fetch`), então a CSP de `connect-src` não muda.
- Painel: aba "PDFs do portal" em `modules/contractor-portal-ops/` (lista zebrada, paginação no servidor, total, filtros
  situação/período, reprocessar em massa).
- Remoção (T1.8, depois do portal novo publicado): rota `GET /client/me/delivery-proofs-pdf`,
  `export-contractor-proof-pdf.use-case.ts`, `CONTRACTOR_PROOF_PDF_MAX_PROOFS`, o `inFlight` em memória e o erro
  `CONTRACTOR_PROOF_PDF_BUSY`.

**D2 — Navegação com alvo.** `src/main.tsx` (`PortalApp`): estado `activeTab` vira `{ tab, accessKey? }`;
`Summary.page.tsx` passa `onSelect={(accessKey) => onOpen({ tab: 'deliveries', accessKey })}` ao
`DeliveriesMapSection`; `DeliveryList.page.tsx` recebe `initialAccessKey` e reaproveita `openFromMap` (que já acha a página
certa). O alvo é consumido uma vez (limpo depois de abrir).

**D3 — Sem vínculo.** `Summary.page.tsx` lê `getApiErrorCode()` e, para `CONTRACTOR_NOT_BOUND`, mostra o mesmo componente
que `DeliveryList.page.tsx` usa (extrair para `modules/shared/ContractorNotBound.component.tsx`).

**D4 — Domínio próprio do Keycloak.**

- `.railway/railway.ts`: `VITE_KEYCLOAK_URL=https://auth.<zona>` nos serviços `transportada-frontend`, `client` e `driver`;
  `KC_HOSTNAME` do serviço `keycloak` para o domínio próprio; issuer/JWKS da API (`KEYCLOAK_*` do schema de env) apontando
  para o mesmo hostname.
- `deploy/keycloak/realm.json`: `redirectUris`/`webOrigins`/`post.logout.redirect.uris` cobrindo painel, portal e motorista
  (variáveis `KEYCLOAK_FRONTEND_ORIGIN`, `KEYCLOAK_CLIENT_ORIGIN`, `KEYCLOAK_DRIVER_ORIGIN`); contrato
  `test/deploy/keycloak-realm.contract.ts` ampliado. Realm vivo: `scripts/keycloak-client-origins.py <env> add-origin`
  (aditivo; `--import-realm` não atualiza realm existente).
- `scripts/railway-domain-variables.py`: cobre `client` e `driver`.
- Só depois do login conferido: tirar `*.up.railway.app` de `FRONTEND_ORIGIN` da API.
- Runbook `docs/runbooks/producao.md`: passo a passo, verificação e volta (reverter `VITE_KEYCLOAK_URL` e hostname).

**D5 — Legenda.** `DeliveriesMap.component.tsx` / `DeliveriesMapSection.component.tsx`: texto novo no locale quando o
recorte automático "só a caminho" estiver ativo.

### Fase 2 — Relatório (C)

- API: `infrastructure/contractor-delivery-breakdown.query.ts` sobre a mesma base `withContractorScope` e
  `buildPeriodCondition` de `contractor-delivery-summary.query.ts` (extrair a base para
  `contractor-delivery-scope.support.ts` se ainda for local ao arquivo; nenhuma condição copiada). Funções:
  `summarizeOnTimeByCity`, `summarizeOnTimeByRecipient`, `summarizeReturnsByReason`, `summarizeReturnsByRecipient`,
  `summarizeDeliveredValueByWeek`/`ByMonth` (período e anterior), `listTopRecipients`, `listStoppedRecipients` (usada
  também por B1), `summarizeDeliveryHoursByCity`. Cada uma com `LIMIT 50` + linha "Outros" calculada pelo total.
  - Motivo de devolução normalizado em SQL: `lower(unaccent(btrim(regexp_replace(return_reason, '\s+', ' ', 'g'))))`
    se a extensão `unaccent` existir; senão normalização em TypeScript sobre o `GROUP BY` do texto cru (decisão na T2.1
    pelo que o banco tiver — sem migration de extensão).
  - Valores como texto numérico (`numeric`), nunca `float`.
- `application/read-contractor-delivery-breakdowns.use-case.ts`, rota em
  `presentation/contractor-delivery-summary.routes.ts` (`GET /client/me/delivery-breakdowns`, `no-store`).
- Portal: `modules/reports/Breakdowns.section.tsx` + tabelas (`BreakdownTable.component.tsx`), `useDeliveryBreakdowns`,
  `breakdownCsv.service.ts` (usa `escapeCsvCell`); seções no `ReportSections.component.tsx`.

### Fase 3 — Recomendações (B)

- Banco: `company-contractor-portal-settings.schema.ts` → `company_contractor_portal_settings` (`company_id` PK,
  `assistant_enabled bool default false`, `recommendations_enabled bool default false`,
  `coverage_cities_enabled bool default false`, `inactive_recipient_days int default 30 check 1..365`,
  `updated_by_user_id`, `updated_at`). Sem linha = padrão.
- API configuração: `companies/presentation/contractor-portal-settings.routes.ts` (`GET/PUT
/company-settings/contractor-portal`, `settings.manage`, auditado com antes/depois); portal:
  `GET /client/me/portal-features` (`deliveries.track`) devolve só os quatro valores.
- API recomendações (`contractor-portal`): `infrastructure/contractor-recommendation.query.ts`
  (`listServedRecipients` paginado com total, busca e ordenação — reusa `listStoppedRecipients`;
  `listCoverageCities`), `application/read-contractor-recommendations.use-case.ts`,
  `presentation/contractor-recommendation.routes.ts`:
  `GET /client/me/recommendations/recipients`, `GET /client/me/recommendations/coverage-cities`. Guarda de recurso
  desligado → `404 NOT_FOUND`.
  - Cobertura: viagens distintas dos últimos 90 dias com nota entregue, por `nfe_addresses.city_code` do destinatário,
    **empresa inteira**, `HAVING count(distinct trip_id) >= 3`, menos os `city_code` do recorte; faixa calculada no SQL;
    nenhuma coluna de participante sai da subconsulta. Schema de saída `.strict()`.
  - Pino do cliente: última `trip_stops.address_key` entregue do destinatário → `geocoded_addresses`.
- Painel: `modules/company-settings/components/ContractorPortalSettingsPanel.component.tsx` +
  `hooks/useContractorPortalSettingsPanel.hook.ts`, aba registrada em `companySettingsTabs.service.ts`.
- Portal: `PortalHeader.component.tsx` ganha a aba `recommendations` (escondida se desligada);
  `modules/recommendations/Recommendations.page.tsx`, `ServedRecipientsTable.component.tsx` (zebrada, paginação no
  servidor, total, busca), `ServedRecipientsMap` (reusa `StreetMap`/`DeliveriesMap`), `CoverageCities.component.tsx`,
  `usePortalFeatures.query.ts`.

### Fase 4 — Assistente (A, ADR-0118)

- Motor puro em `contractor-portal/domain/assistant/`:
  - `assistant-text-normalizer.policy.ts` (normalização, sinônimos, vocabulário fechado, distância de edição ≤ 1);
  - `assistant-entity-extractor.policy.ts` (número/série, chave, período, cidade contra a lista recebida);
  - `assistant-intent.policy.ts` (`resolveAssistantIntent(normalized, entities) → intent | null`, tabela de regras
    declarativa: palavras exigidas, palavras opcionais, entidades exigidas, prioridade);
  - `assistant-question-signature.policy.ts` (assinatura de agrupamento);
  - `assistant.constant.ts` (intents, sugestões, limites).
  - O parser da 348 (`parseContractorWhatsAppQuery`) passa a usar o normalizador e o extrator comuns, mantendo os 4 kinds
    e os contratos atuais (T4.7).
- Respostas: `application/assistant/answer-*.service.ts` (um por intent), cada um chamando a consulta existente via o
  repositório do portal (injeção por interface). Nova consulta `findContractorDeliveriesByNumber` em
  `contractor-delivery.query.ts` (número + série opcional ou chave, recorte inteiro, até 5).
- Caso de uso `application/ask-contractor-assistant.use-case.ts`: resolve recorte → normaliza → extrai (com as cidades do
  recorte, cache de 5 min por usuário) → intent → resposta; sem intent, grava pergunta.
- Banco: `contractor-assistant-question.schema.ts` → `contractor_assistant_questions` (`id uuid`, `company_id`,
  `contractor_id` nulo, `asked_by_user_id`, `membership_id`, `text varchar(300)`, `normalized_text`, `tokens text[]`,
  `signature`, `status varchar` `pending|answered|automated|dismissed` + CHECK, `answer_text varchar(2000)`,
  `answered_by_user_id`, `answered_at`, `answer_read_at`, `automation_note`, `created_at`, `handled_at`). Índices:
  `(company_id, status, created_at desc)`, `(company_id, signature)`, único parcial
  `(company_id, asked_by_user_id, normalized_text) where status='pending'` para a deduplicação de 24 h (com checagem de
  `created_at` no caso de uso).
- Rotas do portal (`presentation/contractor-assistant.routes.ts`, `deliveries.track`, guarda `assistantEnabled`):
  `POST /client/me/assistant/questions` (rate limit `contractor-assistant` 30/300 s),
  `GET /client/me/assistant/questions` (minhas perguntas e respostas),
  `POST /client/me/assistant/questions/:id/read`.
- Rotas do painel (`contractor-portal/presentation/assistant-question-admin.routes.ts`, `portal-questions.answer`):
  `GET /contractor-portal/assistant-questions` (paginação, total, busca, filtros, `view=grouped`),
  `POST /contractor-portal/assistant-questions/:id/answer`,
  `POST /contractor-portal/assistant-questions/automations` e `.../dismissals` (em massa, resumo por item).
  Exportar CSV/Excel no painel a partir de `GET` com `export=all` (teto 5.000 linhas, como a 253).
- Permissão nova `portal-questions.answer` em `identity/domain/authorization.policy.ts` (só `company-admin`, concedível
  por grupo) e no catálogo de permissões do painel.
- E-mail de aviso: `contractor-portal/contractor-portal-mail-templates/assistant-answered.html` (assunto em
  `<!-- subject: … -->`, área `<!-- mensagem -->`), publicado por script idempotente por chave
  (`scripts/contractor-portal-mail-templates-publish.ts`, mesmo molde do `occurrence-mail-templates-publish.ts`); variáveis
  `{{nomeEmpresa}}`, `{{linkPortal}}`, `{{logoTransportadora}}` (HTML do sistema), registradas no catálogo do editor.
  Envio pela porta de notificação já usada pelo `contractor-portal-notifier.gateway.ts` (o caminho persistente do módulo;
  a T4.5 confere que é fila persistente — se não for, para e registra antes de seguir).
- Retenção: rotina do worker `contractor-assistant-question-purge` (diária) apaga tratadas há mais de 180 dias.
- Portal: `modules/assistant/AssistantPanel.component.tsx` (botão no cabeçalho, painel lateral; folha de tela cheia no
  celular), `AssistantCards.component.tsx`, `MyQuestions.component.tsx`, `assistant.locale.json`,
  `useAskAssistant.mutation.ts`. Cartão com nota usa a navegação com alvo de D2.
- Painel: `modules/contractor-portal-ops/pages/PortalQuestions.page.tsx` (lista, agrupadas, responder em diálogo, ações em
  massa, exportar), menu "Portal do contratante".

#### T4.1 — Desenho do motor (decisão que as T4.2–T4.9 herdam)

Cabe na ADR-0118 sem mudar a decisão; o que segue são os detalhes que ela deixou em aberto.

**Fluxo (puro, `domain/assistant/`):** `interpretAssistantQuestion({ text, now, scopeCities })` →
`normalizeAssistantText` → `extractAssistantEntities` → `resolveAssistantIntent` → `AssistantInterpretation`
(`outcome: 'answer'` com `query`, ou `outcome: 'unanswered'` com `reason` e `hint`; os dois levam `normalizedText`,
`tokens` e `signature`). Sem rede, banco, relógio nem modelo: o `now` e as cidades vêm de fora.

1. **Normalização** (`assistant-text-normalizer.policy.ts`): corta em 300, tira acento (NFD), minúsculas, `º°ª` viram
   espaço. Duas formas: `raw` (pontuação preservada, de onde saem número/série e chave) e `text` (só letras, dígitos e
   espaço, com as **expressões** de `ASSISTANT_PHRASES` reescritas, a mais longa primeiro: "nota fiscal" → "nota", "em
   atraso" → "atraso", "hj" → "hoje", "mes passado" → "mespassado", "bom dia" → "bomdia").
2. **Conceitos** (`ASSISTANT_CONCEPTS`): cada palavra vira zero ou mais conceitos (`note`, `status`, `late`, `arrive`,
   `transit`, `delivery`, `delivered`, `forecast`, `occurrence`, `open`, `proof`, `summary`, `returns`, `duration`,
   `help`, `greeting`, `blocker`) por palavra exata ou prefixo ("atrasad\*", "devol\*", "cheg\*"). **Tolerância de
   digitação:** distância ≤ 1 com transposição (Damerau restrita) em palavras de 5+ letras contra as palavras exatas, e
   contra prefixos de 7+ letras ("ocorrenc", "atrasad", "comprovant"). Prefixo curto não tolera ("previs" errado é
   "precis", de "preciso"). `ASSISTANT_TYPO_EXCLUDED` lista palavras reais a uma letra do vocabulário ("quanto" ≠
   "quando", "caminhão" ≠ "caminho", "número" ≠ "números", "recebo" ≠ "recibo", "perdido" ≠ "pedido"). `blocker` só
   casa palavra exata ("preto" não é "preço"). "Problema" ficou **fora** de `occurrence` (problema de login não é
   ocorrência).
3. **Entidades** (`assistant-entity-extractor.policy.ts`):
   - **CNPJ (com barra) e CPF formatados são apagados antes** de procurar número: documento digitado nunca vira nota
     nem recorte.
   - **Chave**: 44 dígitos, aceitando espaço/ponto/hífen entre eles (a do DANFE vem em grupos de 4).
   - **Número**: o formato do DANFE "000.048.213" é juntado antes; depois de "nota/nf/nfe/nf-e/danfe/numero/n." (série
     por `/`, `-` ou "série 001" à parte, até 9 dígitos, zeros à esquerda removidos; ponto ou vírgula de fim de frase
     não atrapalha). Número solto de 3–9 dígitos **só** quando a pergunta tem `status`, `proof`, `occurrence`,
     `forecast`, `arrive` ou `note` ("cadê a 48213"); "48213" sozinho não é pergunta; número depois de "pedido"/"oc" e
     ano `20xx` solto não são nota.
   - **Período** (Brasília, `from` inclusivo, `until` exclusivo, **não cortado em `now`**): nome do mês vence ("mês de
     novembro" é novembro), com ano opcional (sem ano = o último que já começou); depois o primeiro citado entre hoje,
     ontem, semana (de segunda a domingo; "semana passada/anterior", "última semana"), mês, mês passado. Abreviação de
     mês ("set", "out", "mar") fica de fora: são palavras comuns. Período que o motor não monta ("últimos 3 meses",
     "amanhã", "mês que vem", "ano") manda a pergunta para a fila (`unsupported_period`), nunca para o padrão de 30 dias.
   - **Cidade**: só contra `scopeCities` (as cidades dos destinatários **do recorte**), normalizadas pela mesma
     função; a mais longa primeiro; mesmo nome em duas UFs desempata **só pela UF logo depois do nome** ("se", "to" e
     "pa" soltos são palavras), senão fica ambígua. As palavras da cidade não contam como conceito. Cidade fora do
     recorte não existe para o motor.
4. **Intents** (`ASSISTANT_INTENT_RULES`, **a ordem da tabela é a prioridade**). Antes de qualquer regra: `blocker`
   (boleto, XML, carta de correção, cancelar, frete, valor, preço, fatura, CT-e, NFS-e) → fila `blocked_topic`, mesmo
   com número de nota ("boleto da nota 1234" não é a situação da nota). Depois: `note_proof` (nota + canhoto) →
   `open_occurrences` com nota → `note_status` (nota) → `late` (cidade opcional) → `in_transit_today` (chegar/a
   caminho/entrega/previsão + "hoje"; cidade opcional; **não** se houver `delivered`: "chegou", "entregue", "fizemos") →
   `city_forecast` (previsão/chegar + uma cidade; mesmo veto) → `open_occurrences` (período opcional) →
   `period_summary` → `returns` (período opcional nos dois) → `city_delivery_time` (demora/tempo/prazo + uma cidade) →
   `help` ("ajuda", "menu", e saudação/agradecimento **sozinhos**: "oi", "obrigado" são ajuda; "oi, quero um
   atendente" vai para a fila). Número/chave vence (A2); entre as regras da nota, a específica antes da geral.
5. **Sem resposta** (A4): `reason` ∈ `empty` · `no_intent` · `blocked_topic` · `unsupported_period` · `missing_note`
   ("status da nota" sem número, "cadê o pedido 123456") · `missing_city` ("previsão" sem cidade ou com cidade fora do
   recorte) · `ambiguous_city` (duas cidades, ou nome em duas UFs sem a UF); `hint` é o intent que quase casou. "O que
   foi entregue/chegou hoje" fica **sem** resposta de propósito: a fila mede se vale um intent.
6. **Assinatura** (`assistant-question-signature.policy.ts`): palavras sem as vazias, sem repetição, em ordem; todo
   número vira `#` ("cadê a nota 1234" e "cadê a nota 98" no mesmo grupo).

**Revisão `architect` (opus), 03/12:** 5 altos, 7 médios — todos corrigidos acima, com frase no contrato. Limites
aceitos: pergunta com duas notas responde só a primeira; negação não é entendida (só o `blocker` a cobre); chave
seguida de espaço e dígito não é chave. Para a T4.2/T4.3: busca por número filtra o recorte **no SQL** (nunca depois);
cache de cidades por usuário **e** recorte, com as cidades já normalizadas (com 5.000 cidades a normalização por
pergunta custa 12–35 ms de CPU); com nota/chave na pergunta, a T4.3 pode pular `listScopeCities`.

**Interfaces para as próximas tasks** (`application/assistant/contractor-assistant.types.ts`):

- `createAskContractorAssistant({ cities, responder, clock? })` → `AskContractorAssistant({ context, scope, text })`
  → `ContractorAssistantResult` = `{ outcome: 'answered', answer }` | `{ outcome: 'unanswered', draft, suggestions }`.
  O `scope` vem só de `repository.resolveScope({ context })` (a T4.3 o resolve) e vai inteiro às portas; o texto não
  carrega recorte (`AssistantQuery` não tem campo de contratante, empresa ou documento).
- `ContractorAssistantResponderPort.answer({ context, scope, now, query })` → `ContractorAssistantAnswer`
  (`intent`, `cards[]`, `suggestions[]`) — **T4.2** implementa, um respondedor por intent. Nota de outro contratante e
  nota inexistente devolvem o mesmo cartão `note_not_found` (sem oráculo). A T4.2 acrescenta as variantes de cartão
  dos demais intents na união `ContractorAssistantCard`.
- `ContractorAssistantCityPort.listScopeCities({ context, scope })` → `AssistantCity[]` — **T4.3** implementa (cidade/UF
  distintas dos destinatários do recorte, cache de 5 min por usuário).
- `ContractorAssistantQuestionDraft` (`normalizedText`, `tokens`, `signature`, `reason`, `hint`) — **T4.3** grava em
  `contractor_assistant_questions`; deduplica por `normalizedText`. Log só com `reason`/`hint`/intent (A8).
- `ASSISTANT_SUGGESTION_IDS` e `AssistantIntent` — **T4.6** usa como chaves do `assistant.locale.json`.
- **T4.7**: o bot da 348 pode trocar `normalizeContractorWhatsAppText` por `normalizeAssistantText().raw` e a extração
  de número/chave pela do extrator, mantendo os 4 kinds (o extrator do assistente é mais largo — "numero", CNPJ apagado
  —, então a troca tem de rodar os contratos do bot sem editar expectativa).

**Contrato:** `test/contractor-portal/assistant-engine.contract.ts` (tabela de frases que casam e que não casam,
entidades, assinatura, recorte).

## Contratos/API/eventos

| Rota                                                                                                     | Permissão                           | Fase |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------- | ---- |
| `POST/GET /client/me/delivery-proof-exports`, `GET .../:id/link`, `POST .../:id/retry`                   | `deliveries.track`                  | 1    |
| `GET /contractor-portal/proof-exports`, `POST .../retries`                                               | `settings.manage`                   | 1    |
| `GET /client/me/delivery-breakdowns`                                                                     | `deliveries.track`                  | 2    |
| `GET/PUT /company-settings/contractor-portal`                                                            | `settings.manage`                   | 3    |
| `GET /client/me/portal-features`                                                                         | `deliveries.track`                  | 3    |
| `GET /client/me/recommendations/recipients`, `.../coverage-cities`                                       | `deliveries.track` + recurso ligado | 3    |
| `POST/GET /client/me/assistant/questions`, `POST .../:id/read`                                           | `deliveries.track` + recurso ligado | 4    |
| `GET /contractor-portal/assistant-questions`, `POST .../:id/answer`, `.../automations`, `.../dismissals` | `portal-questions.answer`           | 4    |

Envelope e erros no padrão das rotas do portal; constantes de caminho em `shared/api.constant.ts`. Mensagem de fila:
`contractor-proof-export.requested` com `{ exportId, companyId }` só.

## Dados, migration e rollback

- Três migrations **aditivas** pelo journal do Drizzle (`db:generate` → arquivos versionados), uma por fase (1, 3, 4).
  Rollback: `DROP TABLE` das tabelas novas guardado no plano da task (sem dado de negócio fora delas). `make
migration-test` em cada uma.
- Nenhuma coluna existente muda. Nenhum ENUM nativo. PKs uuid v7.

## Segurança e tenant

- Todo recorte vem de `resolveContractorScope` (portal) ou de `companyId` do contexto (painel). Contrato por texto de
  fonte nas rotas novas: nenhuma lê `taxId`, `contractorId` ou `companyId` do payload.
- Testes negativos: empresa A não vê pedido/pergunta/recorte da B; contratante X não vê nota, pedido de PDF, pergunta ou
  cliente de Y; B2 com contrato negativo de confidencialidade (CA06).
- Link assinado de 300 s; objeto no bucket privado do ambiente; chave sem dado pessoal.
- Texto de pergunta/resposta fora de log/Sentry: `beforeSend` do Sentry da API já remove corpo; o caso de uso não loga o
  texto; teste CA09.
- Limites de taxa (A9, D1). Recurso desligado responde 404.

## Idempotência e concorrência

- PDF: índice único parcial pela chave de idempotência; consumidor confere `status` antes de gerar (mensagem repetida não
  gera dois arquivos); upload `create-only` por tentativa.
- Resposta a pergunta: `UPDATE ... WHERE status='pending'` — duas pessoas respondendo, só a primeira vence; a segunda
  recebe `409 PORTAL_QUESTION_ALREADY_HANDLED`. E-mail com chave de idempotência `assistant-answered:<questionId>`.
- Deduplicação de pergunta por usuário em 24 h.

## Observabilidade

- Logs estruturados com `exportId`/`questionId`, intent, resultado, duração; nunca texto, documento ou nome.
- Métricas por log: tempo de geração do PDF e tamanho; taxa de perguntas sem resposta por dia (contagem, sem texto).
- Sentry na API e no worker para erro desconhecido; alerta de falha esgotada no sino.

## Estratégia de testes

Comandos (de `CLAUDE.md`):

- API contrato: `cd apps/api-transportada && bun --env-file=../../.env.test test --timeout 120000`. Contratos do portal
  entram como `import` em `test/contractor-portal.contract.test.ts`; arquivo novo de topo entra na lista do `"test"` do
  `package.json` (o `test/test-registry/declaration.contract.ts` falha se faltar).
- API integração: `cd apps/api-transportada && bun --env-file=../../.env.test run test:integration` (arquivo
  `./test/integration/<x>.integration.ts` registrado na lista de integração).
- Worker: `bun run --cwd apps/worker-transportada test` (+ `make worker-integration` para o job do PDF).
- Portal: `bun run --cwd apps/frontend-client test` (novos agregadores entram no script `test`).
- Painel: `bun run --cwd apps/frontend-transportada test` (nunca `bun test` cru).
- Typecheck `bun run typecheck` (raiz); lint por app (`cd apps/<app> && bun run lint`); `make migration-test` nas fases
  com migration.
- Motor do assistente: teste de tabela (CA07) puro, sem banco. Toda asserção nova provada por mutação (registrar no
  `evidence.md` a mutação e o vermelho).

## Riscos

| Risco                                                          | Mitigação                                                                                                                           |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Worker sem memória com 500 imagens                             | Escrita em fluxo, uma imagem por vez em memória (concorrência 4); medir pico em staging na T1.6 e baixar o teto se passar de 300 MB |
| Renderer do worker divergir do da 253                          | Contrato de paridade pelo arquivo de referência nas duas apps                                                                       |
| Troca de hostname do Keycloak derrubar sessões                 | Staging primeiro, janela combinada, runbook com volta, produção só com aprovação                                                    |
| Cobertura vazar cliente alheio por inferência (cidade pequena) | Faixa de frequência, piso de 3 viagens, liga/desliga separado e desligado por padrão                                                |
| Motor casar errado e responder com confiança                   | Empate por prioridade, intent exige entidade mínima, frases negativas no CA07, fila de não respondidas como termômetro              |
| Recortes lentos com volume real                                | Medir p95 em staging; índice aditivo só com medida                                                                                  |

## Fase 6 — Pedidos do dono de 03/12/2026 (desenho)

Prioridade de execução: RF-X1 e RF-X2 (defeitos medidos, só front) → RF-B3 (ícones, pinos, agrupamento) → RF-B4 → RF-B5 → RF-B6 → RF-B1 → RF-B2.

### X3 — Aba aberta recarrega sozinha (RF-X3)

Causa medida: o portal usa `registerType: 'autoUpdate'`, mas nunca chama `registerSW` — só o `registerSW.js` injetado, que registra e não pergunta de novo. A aba
esquecida nunca busca o `sw.js` novo e, mesmo com `skipWaiting`, ninguém recarrega. Desenho, reaproveitando o padrão do painel (`appUpdate.service.ts`,
`scheduleUpdateChecks`, copiado por valor com contrato de paridade; o intervalo é 60 s, o do contador de atualização): `injectRegister: false` e `registerSW({ immediate: true })`
em `main.tsx` (com `autoUpdate` o módulo virtual já recarrega **uma vez** no `activated` de uma versão nova, o equivalente ao `controllerchange`),
`scheduleUpdateChecks` no `onRegisteredSW` (intervalo e volta da aba). Estado preservado em `sessionStorage` (`portalSession.service.ts`): aba e período do
`PortalApp`. Fora: filtro de situação e busca dentro da lista (estado da página, já voltam ao padrão).

### B1 — Tempo por etapa da ocorrência (só dados que existem)

Fonte e escolha do carimbo de cada etapa, por ocorrência de **nota** do recorte (mesmo filtro de recorte e período do bloco atual):

| Etapa (de → para)                        | Carimbo de início                                 | Carimbo de fim                                                                                                      | Quando some                             |
| ---------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| aberta → primeira resposta do escritório | `trip_document_occurrences` (momento do registro) | primeira `occurrence_conversation_messages` com `direction = 'outbound'`, não automática, da conversa da ocorrência | sem mensagem do escritório              |
| aberta → tratativa decidida              | idem                                              | `trip_occurrence_cases.decided_at`                                                                                  | tipo sem tratativa ou ainda sem decisão |
| aberta → resolvida                       | idem                                              | primeiro evento `resolved` em `trip_occurrence_resolution_events` (ordenado por `seq`, nunca por `created_at`)      | ainda aberta                            |

Média por tipo sobre as ocorrências que **têm** os dois carimbos da etapa; etapa com 0 amostras não aparece. Reabertura: vale o primeiro `resolved`
(o tempo até a primeira resolução), documentado na tela. Rota nova `GET /client/me/delivery-breakdowns/occurrence-stages` (mesmo molde de recorte,
período e `.strict()` das quebras da Fase 2), CSV com escape de fórmula.

**Implementado (T6.7, 03/12/2026).** Rota, consulta de uma passada (subselect por ocorrência + agrupamento por tipo), seção no Resumo e planilha como descrito acima. Escolhas: a "conversa da ocorrência" é a do participante `contractor` (a do motorista é interna); a resposta mostra tempo em **minutos inteiros** e o portal formata com o formatador único do relatório; uma linha por tipo e etapa (etapa sem amostra nunca aparece). Sem índice novo.

**Revisto (T6.7b/T6.7c, 03/12/2026).** O tempo por etapa mora no bloco "Ocorrências por tipo": no topo o **geral** do período (faixa de marcos Registrada → 1ª resposta → Tratativa decidida → Resolvida, mais "N em aberto · há X em média"), e tipo a tipo a mesma faixa em colunas alinhadas; clicar no tipo abre a aba Ocorrências filtrada por ele, e cada ocorrência mostra o tempo que levou em cada etapa (carimbos dela). A rota devolve `{ overall, types }` com as três etapas sempre listadas (`averageMinutes: null`, `samples: 0` → "—" na tela; "tratativa decidida" apagada nos tipos sem tratativa); em aberto = sem nenhum `resolved`, idade = agora − registro. Planilha: uma linha por tipo e etapa. Fonte da "1ª resposta": conferida em staging — a consulta (conversa `contractor` da ocorrência, saída, não automática) casa com o dado real; o aviso automático do tipo (25 de 33 saídas) **não é resposta** e segue de fora, por isso tipo com só aviso automático fica "—". A conversa do motorista é interna e não conta.

### B2 — Tempo no cliente

Por destinatário (documento + nome) das notas do contratante: `dwell = baixa − chegada`, com `tripStopEvents` (`arrived` na parada, `delivered` na nota,
momento = `occurred_at` com a mesma resolução de `deliveredMomentSql`). Exclui par sem chegada, sem baixa ou com `dwell < 0`. **Paradas com
`recordedTogether` (spec 294: saiu/chegou/baixou gravados juntos) ficam fora da conta** — o intervalo é zero por construção e puxaria a média para baixo;
o total delas aparece como "N registradas juntas (fora da conta)". Lista ordenada da maior mediana à menor (mais crítico primeiro), com média, mediana
(`percentile_cont(0.5)`), entregas e quantas passaram de 1 h; reaproveita `contractor-delivery-scope.support.ts` (recorte dentro do SQL, nunca filtrado
depois). Teste negativo: destinatário de outro contratante nunca aparece.

**Implementado (T6.8, 03/12/2026).** `GET /client/me/delivery-breakdowns/recipient-dwell`: por nota, a última baixa e a última chegada da parada que não passa dela (laterais sobre o índice de eventos por parada), agregadas por destinatário no banco (média, `percentile_cont(0.5)`, entregas, acima de 60 min), do mais lento ao mais rápido, até 50 linhas e `recipientTotal`. `recordedTogether` (chegada ou baixa) fica fora e volta em `recordedTogether`; a tela escreve "N registradas juntas, fora da conta". Duração com o formatador único da T6.7. Sem índice novo.

### B3 — Ícones por status, veículo por tipo, pinos

O conjunto de status é o de `mapStatus.service.ts`/`deliveryStage`; o mapeamento ícone↔status é documentado aqui na hora da implementação, **sem criar
status sem dado** (se "separada" e "carregando" forem um status só no portal, o ícone é o da caixa e a empilhadeira fica para o status de carregamento que
existir). Categoria do veículo: a API do portal devolve `vehicleCategory` ∈ {`motorcycle`, `utility`, `van`, `truck`, `semitrailer`, `unknown`} derivada de
`fleet_vehicles` (categoria/tipo/carroceria; cavalo com carreta atrelada da spec 147 → `semitrailer`), com `unknown` → caminhão genérico.

**Implementado (T6.3, 03/12/2026).** Mapeamento ícone↔status (só status com dado por trás): `received` (separação nula ou `pending`) → barracão; `separated` → caixa; `loading` (`loaded` com a viagem ainda não saída) → empilhadeira; `transit` (despachada, a caminho, em entrega — um status só, porque o dado não distingue) → veículo animado; `late` → alerta (o mapa não recebe flag de ocorrência aberta, então o alerta fica em "Atrasada"; ocorrência no mapa seria campo novo e não foi inventada); `delivered` mantém o check; `returned` → seta. O veículo segue `vehicleCategory`, derivada em `resolveContractorVehicleCategory` (cavalo com `trailer_vehicle_id` na viagem → `semitrailer`; `car`/`utility` → `utility`; `vuc`/`three_quarter`/`toco`/`truck`/cavalo sem carreta → `truck`; resto → `unknown`, que o portal desenha como caminhão) e usa os ícones `vehicle-*` que o design system já tem. Agrupamento: coordenada arredondada a 3 casas (~110 m), a nota selecionada fica solta, o pino do grupo mostra o status mais urgente e o contador abre a lista (`MarkerGroupList`) abaixo do mapa. A grade de fallback agrupa igual, mas não anima o veículo.

### B4 — Rota marcada por ordem (confidencialidade)

A API calcula, **dentro do recorte**, `routeOrder` = posição relativa 1..n entre as paradas do próprio contratante na viagem (ordenadas pela posição real,
que não sai da API), com a coordenada de cada uma. Nunca devolve `position`, id de parada alheia nem a geometria da rota. A linha é uma polilinha reta
entre os pontos dele. Posição atual do veículo: só se existir dado de localização que o portal já recebe; hoje o portal não recebe posição ao vivo, então o
veículo fica na próxima parada (confirmar na implementação e documentar).

**Implementado (T6.4, 03/12/2026).** `GET /client/me/delivery-routes` (`deliveries.track`, sem parâmetro): uma rota por viagem `dispatched`/`in_transit` com paradas do **próprio** contratante (o mesmo recorte da lista, empresa em toda junção); cada parada leva `order` (1..n pela ordem relativa), coordenada, `state` (`open`/`delivered`/`returned`), `isNext` (a primeira aberta) e as chaves das notas dele nela; a rota leva só a `vehicleCategory`. A posição real é `trip_stops.sequence`: serve para ordenar na política e **nunca sai** (schema `strictObject`). Parada sem coordenada fica fora da numeração (não dá para desenhá-la). **Escolha do veículo:** fica sobre a próxima parada, porque a lista do portal não recebe posição ao vivo da viagem (o rastro por nota exige consentimento do motorista e é outra rota); se um dia o portal receber posição liberada, o veículo passa para ela. O mapa troca o pino das notas que viraram parada pelo pino numerado (parada com uma nota abre a nota; com várias abre a lista), desenha a linha reta entre os pontos (camada GeoJSON `LineString` no mapa de ruas, `polyline` na grade), e some quando há filtro de situação ativo. A legenda explica que os números são a ordem das entregas dele na viagem.

### B5 — Atualização automática

Componente reutilizável `AutoRefreshBar` no portal (constante `AUTO_REFRESH_INTERVAL_SECONDS = 60`, piso 30), contador com `aria-live="off"`,
`visibilitychange`, pausa por detalhe/modal/filtro em digitação, `invalidateQueries` só das consultas da tela, backoff por 429. Conferir os tetos de rate
limit das rotas envolvidas contra N usuários do mesmo contratante e ajustar o intervalo.

### B6 — Aba Coletas por contratante

Migration aditiva: `contractors.show_pickups_in_portal boolean not null default true` + backfill `false` para contratante sem nenhum pedido de coleta
(`pickup_requests`), `true` para quem tem; teste de migration cobre o backfill. `GET /client/me/portal-features` ganha `pickups` (por contratante do recorte,
"algum ligado" para admin); a rota de coletas do portal devolve 404/403 com código quando desligado. Chave na ficha do contratante do painel.

### X1/X2 — Faixa e zebra

Um componente/estilo por app para a faixa (primeiro elemento da raiz, fora do contêiner de largura máxima, `position: sticky; top: 0`), e zebra no
`ui-table` e nos cartões do portal e nas listas do painel por token de paleta; contrato de render/estilo cobrindo os dois.
