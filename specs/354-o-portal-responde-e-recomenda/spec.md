# Feature 354 — O portal responde e recomenda

> Status: **spec fechada para execução** (design, sem código). Pedido do Anderson em 03/12/2026, com as decisões A–D
> tomadas na mesma sessão. Sem `[NEEDS CLARIFICATION]` aberto: o que pede o dono ficou em "Fora do escopo v1 / decisão
> futura" ou em "Decisões tomadas em nome do dono (confirmar)".
>
> Relacionadas (lidas e conferidas no código antes desta spec): 063 (o cliente tem portal), 340 (portal de entregas — a
> parte de relatórios foi entregue sem spec nos commits a3b21c142, fe237e78c, 104167f45 e 123f1014d; o destinatário
> **não** foi construído), 353 (resumo conta no servidor; T6 aberta), 348 (sem pasta em `specs/`: as decisões vivem no
> código, `contractor-portal/domain/contractor-whatsapp-query.policy.ts` "Spec 348 T6 D7–D11", nas emendas da ADR-0050 e
> no runbook 5.61), 236 (prazo do contratante — **só no painel**, portal fora), 253/258 (relatório de viagens e filtro
> das notas, painel), 274 (chat da contratante por e-mail, ADR-0111). ADRs: 0050 (+ emendas de 30/11, 01/12 e 03/12),
> 0073, 0081 §9 (ordem de publicação), 0111.

## Problema e resultado

O portal do contratante já mostra entregas, resumo com tempos por etapa, previsão, gráfico diário, ocorrências por
tipo, mapa por situação e linha do tempo da nota (tudo em staging em 03/12). Faltam quatro coisas:

1. **Defeitos e pendências desta semana** (D1–D5): o PDF de comprovantes é montado na memória da API em uma requisição
   (teto provisório de 60), o pino do mapa no Resumo não abre a nota, o usuário sem vínculo vê uma mensagem genérica, o
   login de produção passa pelo domínio `*.up.railway.app` do Keycloak e a legenda do mapa não diz que, sem filtro, ele
   mostra só as notas a caminho.
2. **Relatório mais útil** (C): no prazo por cidade e por cliente, devoluções por motivo e por cliente, valor entregue por
   semana/mês contra o período anterior, os 10 maiores clientes, os clientes que pararam de comprar e o tempo médio de
   entrega por cidade — tudo agregado no servidor, com CSV de cada tabela.
3. **Recomendações** (B): mapa dos clientes já atendidos com "dias desde o último pedido" e as cidades por onde a
   transportadora já passa e onde o contratante ainda não tem cliente — sem jamais revelar cliente de outro contratante.
4. **Assistente sem modelo de IA** (A): o cliente pergunta em português ("cadê a nota 1234?", "o que está atrasado?") ou
   toca numa sugestão, e o servidor responde com cartões a partir das **mesmas consultas do portal**. O que ele não
   entende vira fila no painel, onde a equipe responde e marca o que deve virar resposta automática.

Resultado: o contratante resolve sozinho as perguntas repetidas, enxerga onde vender mais e recebe o PDF sem travar a
API; a transportadora vê o que os clientes perguntam e não sabe responder.

## O que já existe (reaproveitado, não reespecificado)

| Peça                      | Onde                                                                                                                                                                                                                          | Uso nesta spec                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Recorte do contratante    | `resolveContractorScope` (`contractor-portal/domain/contractor-scope.policy.ts`), `CONTRACTOR_NOT_BOUND` 403; admin sem vínculo vê todos (`drizzle-contractor-portal.repository.ts` `resolveScope`, emenda 03/12 da ADR-0050) | Toda rota nova tira o recorte só daqui                                   |
| Situação em SQL e período | `contractor-delivery-stage.support.ts`, `buildPeriodCondition`, `contractor-delivery-period.policy.ts` (30 dias, teto 366)                                                                                                    | Relatório, recomendações e assistente usam a mesma condição              |
| Resumo agregado           | `contractor-delivery-summary.query.ts` (`summarizeContractorDeliveries`, `summarizeContractorDeliveryTimes`: etapas, `onTime`/`withEstimate`, valor, diário, previsão) e `contractor-occurrence.query.ts` (por tipo, abertas) | Estender com recortes por cidade/cliente; não duplicar                   |
| Lista e busca             | `listContractorDeliveryPage` (cursor, `status`, `q`)                                                                                                                                                                          | Respostas do assistente que listam notas                                 |
| Comprovantes e PDF        | `export-contractor-proof-pdf.use-case.ts`, renderer `TripProofPdfRenderer` (pdfkit, `trips/infrastructure/trip-proof-pdf.gateway.ts`, spec 253)                                                                               | O job novo mantém o layout                                               |
| Motor do bot (348)        | `parseContractorWhatsAppQuery`, `toContractorDeliveryStage`, templates `bot-*.txt`                                                                                                                                            | A normalização e a extração de número viram o núcleo comum do assistente |
| Fila persistente          | outbox com `claim_owner`/`claim_expires_at` + `FOR UPDATE SKIP LOCKED` + RabbitMQ (`worker-transportada/src/outbox`); status `queued/running/ready/failed` (`trip_cargo_layouts`)                                             | Modelo do job do PDF                                                     |
| Configurações da empresa  | `CompanySettings.page.tsx` + `companySettingsTabs.service.ts`; tabela por grupo com `company_id` e rota `/company-settings/<x>` (`settings.manage`)                                                                           | Aba "Portal do contratante"                                              |
| Limite de taxa            | `createRateLimiter` com `store: 'postgres'` por `companyId:userId`                                                                                                                                                            | Assistente e pedido de PDF                                               |
| E-mail                    | módulo de notificação, modelo HTML versionado + script de publicação (regra `email-templates.md`, ADR-0110)                                                                                                                   | Aviso de pergunta respondida                                             |

**Já publicado em staging (03/12), só referência:** filtro de situação e busca no servidor, paginação primeira/última,
relatório no Resumo (tempos por etapa, previsão, gráfico diário, ocorrências por tipo com tempo médio de resolução), abas
vazias escondidas, mapa com cores/ícones/legenda e clique nas Entregas, linha do tempo com diagrama de tempo e equipe
(motorista e placa), coluna Cliente, dicas nos gráficos, PDF filtrado por situação/busca, admin da transportadora vendo
todos os contratantes.

## Fora do escopo v1 / decisão futura

- **B3 — "CNPJs possíveis" nas cidades sugeridas.** Fica **fora da v1**, com o desenho da futura decisão:
  - Fonte possível: dados abertos do CNPJ da Receita Federal (arquivos mensais, dezenas de GB, filtráveis por CNAE e
    município IBGE). Não há API gratuita estável com esse filtro; API paga de enriquecimento cai na regra "sem serviço pago
    no produto" só se for IA, mas aumenta custo fixo por instalação — decisão comercial do dono.
  - Riscos que pedem decisão humana: (1) **LGPD** — MEI e empresário individual têm CPF embutido e nome de pessoa física
    como razão social; listar para prospecção é tratamento de dado pessoal com base legal a definir (legítimo interesse
    exige avaliação documentada); (2) **custo e operação** — importar e atualizar a base todo mês em cada instalação
    dedicada (ADR-0021) ou num serviço central da Ada; (3) **qual CNAE** é "cliente possível" depende do ramo de cada
    contratante (configuração por contratante, não por empresa).
  - Próximo passo quando o dono decidir: spec própria com ADR de fonte, armazenamento (serviço central vs por instalação),
    base legal LGPD e filtro de CNAE por contratante. Nada desta spec bloqueia isso: a lista de cidades sugeridas (B2) já
    entrega o código IBGE que a busca futura usaria.
- Acesso do **destinatário** ao portal (340 D2): continua não construído; nenhuma rota nova o considera.
- Assistente no **WhatsApp** com os intents novos: o bot da 348 só passa a usar a normalização comum (T4.7), sem mudar
  comportamento. Estender o bot é spec própria.
- Corrigir o teto de 100 notas da consulta do bot (`readContractorDeliveries`, 353 D8): fora; o assistente do portal usa
  consulta por número sobre o recorte inteiro, sem esse teto.
- Prazo de entrega da 236 no portal: fora (a 236 decidiu que o prazo é só do painel). "No prazo" aqui segue a 353:
  `delivered_at <= trip_stops.estimated_arrival_at`.
- Qualquer modelo de IA, embedding, LLM ou serviço pago de linguagem (regra do dono).

## Decisões

### Correções (D)

- **D1 — PDF de comprovantes vira job persistente (ADR-0119).** `POST /client/me/delivery-proof-exports` cria (ou devolve,
  se igual e ainda ativo) um pedido com o filtro da lista (`from`, `to`, `status`, `q`); o worker monta o PDF com o mesmo
  layout da 253, grava no bucket privado do ambiente e marca `ready`. O portal mostra a lista "Meus PDFs" com
  **Pendente → Gerando → Pronto / Falhou (motivo) / Expirado**, baixa por link assinado de 5 min e pode "Gerar de novo".
  Teto: **500 comprovantes por PDF** (de 60 para 500; acima disso o pedido é recusado com `400
CONTRACTOR_PROOF_EXPORT_TOO_LARGE` e o texto pede para reduzir o período) — teto escolhido para a memória do worker
  ler e escrever imagem a imagem em fluxo, a medir em staging na T1.6. O arquivo expira em 7 dias. A rota síncrona
  `GET /client/me/delivery-proofs-pdf` e o teto de 60 saem depois que o portal novo estiver publicado (T1.8).
- **D2 — O pino do Resumo abre a nota.** A navegação entre abas passa a carregar um alvo opcional (`{ tab, accessKey }`);
  a aba Entregas abre o detalhe daquela nota pelo mesmo caminho do `openFromMap` da lista. O mesmo alvo serve aos cartões
  do assistente (A).
- **D3 — Usuário sem vínculo.** O Resumo trata `CONTRACTOR_NOT_BOUND` como a lista já trata: "Este usuário não está ligado
  a um contratante." com orientação de pedir acesso à transportadora — nunca "Não foi possível carregar o resumo agora".
- **D4 — Login pelo domínio próprio do Keycloak.** Painel, portal e app do motorista passam a usar `auth.<zona>` em
  `VITE_KEYCLOAK_URL`; o Keycloak publica o hostname próprio; `deploy/keycloak/realm.json` e o script de origens
  cobrem os três fronts; só então `*.up.railway.app` sai de `FRONTEND_ORIGIN`. Staging primeiro. **Produção só com
  aprovação escrita do dono** (troca o emissor do token e força novo login).
- **D5 — Legenda do mapa.** Mantém a decisão do dono (sem filtro e com nota a caminho, o mapa mostra só as a caminho) e a
  legenda passa a dizer isso: "Mostrando só as notas a caminho. Escolha uma situação para ver as outras."
- **D6 — Revisão de tela separada.** Toda tela nova ou alterada passa pelo agente revisor de telas (feature-review §10)
  em 1366, 1150, 768 e 375 com medidas por JS antes de ser anunciada.

### Relatório (C)

- **C1 — Uma rota nova de recortes**, `GET /client/me/delivery-breakdowns?from&to` (`deliveries.track`, recorte de
  `resolveContractorScope`, mesma condição de período da 353). O resumo (`/delivery-summary`) não engorda: já é pesado e é
  a primeira tela. Seções:
  - `onTimeByCity` e `onTimeByRecipient`: entregues, com previsão, no prazo, % (mesma regra de `onTime` da 353);
  - `returnsByReason`: motivo normalizado (texto livre de `trip_documents.return_reason`, comparado sem acento/caixa/espaço
    extra; vazio vira "Sem motivo informado"), quantidade e valor devolvido; `returnsByRecipient`: quantidade e valor;
  - `valueByWeek` e `valueByMonth`: valor entregue por semana ISO / mês de Brasília no período e no **período anterior de
    mesmo tamanho**, com a variação %;
  - `topRecipients`: 10 maiores por valor entregue;
  - `stoppedRecipients`: clientes com pedido antes e sem nota emitida há mais de N dias (N da configuração, padrão 30) —
    **a mesma consulta** de B1;
  - `deliveryHoursByCity`: tempo médio emissão→entrega (e carregada→entrega) por cidade, com tamanho da amostra.
- **C2 — Limites.** Cada lista por cidade/cliente traz no máximo 50 linhas ordenadas pelo volume, mais uma linha "Outros"
  somando o resto — o total bate com o resumo. Cidade = `nfe_addresses.city`/`state`/`city_code` do destinatário (endereço
  mais antigo do participante, como o portal já faz).
- **C3 — CSV de cada tabela** no portal, gerado no navegador a partir do agregado **completo** que a rota devolveu (não de
  uma página), com BOM, `;` e escape de fórmula (`=`, `+`, `-`, `@`) — reaproveita `escapeCsvCell`.
- **C4 — Relação com a 340 D8.** Esta spec completa a D8 da 340 para o contratante (no prazo, devoluções e motivos); os
  itens da D8 que dependem do destinatário seguem com a 340.

### Recomendações (B)

- **B0 — Aba própria "Recomendações"**, escondida quando desligada na configuração. Motivo: conteúdo de prospecção, com
  mapa próprio, não cabe no Resumo, que é acompanhamento.
- **B1 — Clientes atendidos.** `GET /client/me/recommendations/recipients?from&to`: cada destinatário das notas do recorte
  com cidade/UF, entregas, valor entregue, data da última entrega, data do último pedido (última nota emitida) e
  `daysSinceLastOrder`; `isInactive` quando passa de N dias (configuração da empresa, padrão 30). Paginação no servidor
  com total, ordenação, busca por nome/documento/cidade. Mapa com um pino por cliente na última parada geocodificada
  dele; cliente sem coordenada aparece só na tabela. Destaque visual dos inativos.
- **B2 — Cidades por onde passamos.** `GET /client/me/recommendations/coverage-cities`: cidades (município IBGE + UF)
  com notas entregues pela transportadora nos últimos 90 dias, de **qualquer** contratante da empresa, **menos** as
  cidades onde o recorte já tem destinatário. Devolve só `{ cityCode, city, state, frequency }`, com `frequency` em faixa
  (`weekly` = 12 ou mais viagens distintas no período; `monthly` = 3 a 11) — cidade com menos de 3 viagens não aparece.
- **B2-SEG — Requisito de segurança (confidencialidade comercial).** A resposta de B2 **nunca** contém nome, documento,
  quantidade de notas, valor, endereço ou qualquer dado de cliente de outro contratante, nem número exato de viagens. O
  schema de saída é fechado (zod `.strict()`); contrato negativo semeia um destinatário de outro contratante na cidade e
  falha se nome, documento, valor ou contagem exata aparecerem, ou se a cidade com 2 viagens aparecer. Emenda da
  ADR-0050 registra que o portal passa a expor **agregado de cobertura da transportadora** por cidade, nada além.
- **B4 — Configuração "Portal do contratante"** no painel (aba em Configurações da empresa, `settings.manage`):
  `assistantEnabled`, `recommendationsEnabled`, `coverageCitiesEnabled` (B2 separado de B1, porque expõe cobertura) e
  `inactiveRecipientDays` (1–365, padrão 30). O portal lê por `GET /client/me/portal-features`. Rota de recurso desligado
  responde `404` (não anuncia o recurso).

### Assistente (A) — ADR-0118

- **A1 — Motor por regras, puro, no servidor.** `POST /client/me/assistant/questions` `{ text }` (1–300 caracteres) ou
  `{ suggestionId }`. Normaliza (minúsculas, sem acento, pontuação vira espaço, espaços colapsados, sinônimos e
  abreviações — "nf", "nfe", "nota fiscal"; "atrasad\*", "em atraso"; "hj" → "hoje"), tolera erro de digitação simples
  (distância de edição ≤ 1 em palavras de 5+ letras contra o vocabulário fechado de palavras-chave), extrai número de nota
  (com série opcional), chave de acesso de 44 dígitos, período ("hoje", "ontem", "esta semana", "este mês", "mês
  passado", nome do mês) e **cidade** comparada só contra as cidades do próprio recorte. Nenhum modelo, nenhum serviço
  externo.
- **A2 — Intents iniciais (10).**

  | Intent               | Exemplo                                        | Resposta (cartões)                                        | Consulta reaproveitada                                            |
  | -------------------- | ---------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------- |
  | `note_status`        | "cadê a nota 1234"                             | situação, previsão/entrega, abrir nota                    | busca por número/chave no recorte inteiro (nova, sem teto de 100) |
  | `late`               | "o que está atrasado"                          | lista de atrasadas (até 10) + "ver todas" (filtro `late`) | `listContractorDeliveryPage` `status=late`                        |
  | `in_transit_today`   | "o que chega hoje"                             | a caminho com previsão hoje                               | lista `status=transit` + previsão                                 |
  | `city_forecast`      | "previsão para <cidade>"                       | a caminho para a cidade, previsões                        | lista `q=<cidade>` `status=transit`                               |
  | `open_occurrences`   | "ocorrências abertas", "ocorrência da nota 55" | abertas (total, por tipo) ou da nota                      | `countContractorOpenOccurrences` / lista de ocorrências           |
  | `note_proof`         | "canhoto da nota 1234"                         | miniatura e link para os comprovantes da nota             | rotas de comprovante existentes                                   |
  | `period_summary`     | "resumo do mês"                                | contagens, valor, % no prazo                              | `summarizeContractorDeliveries/Times`                             |
  | `returns`            | "devoluções do mês"                            | devolvidas, motivos                                       | C1 `returnsByReason`                                              |
  | `city_delivery_time` | "quanto demora para <cidade>"                  | tempo médio por cidade                                    | C1 `deliveryHoursByCity`                                          |
  | `help`               | "ajuda"                                        | o que sei responder + sugestões                           | —                                                                 |

  Empate entre intents: número de nota/chave vence; depois a ordem da tabela. O servidor devolve **dados estruturados**
  (`intent`, `cards[]`, `suggestions[]`); as frases ficam no `*.locale.json` do portal.

- **A3 — Cartões com ação.** Cada nota num cartão leva a ação `open-delivery` com a chave de acesso, que usa a navegação
  de D2. Nunca id interno (ADR-0050 §4).
- **A4 — Pergunta sem resposta vira fila.** Sem intent reconhecido (ou intent reconhecido mas sem o dado mínimo, como
  "previsão" sem cidade), grava em `contractor_assistant_questions`: texto, contratante (quando o recorte é de um só;
  admin sem vínculo grava nulo), usuário, hora, tokens normalizados, assinatura de agrupamento (tokens sem palavras vazias,
  ordenados) e responde "Não sei responder isso ainda. Sua pergunta foi enviada à equipe da transportadora." com as
  sugestões. Mesma pergunta normalizada do mesmo usuário em 24 h não duplica.
- **A5 — Fila no painel** ("Perguntas do portal", permissão nova `portal-questions.answer`, dada ao `company-admin` e
  concedível por grupo): tabela zebrada, paginação no servidor, total, busca (primeiro, à esquerda), filtros (situação,
  contratante, período), exportar CSV e Excel ("todos do filtro" e "só esta página"), visão "Agrupadas" (assinatura +
  contagem + última vez), seleção em massa para "Virou resposta automática" e "Descartar" com resumo por item.
- **A6 — Responder.** A resposta (texto do funcionário, até 2.000 caracteres) fica gravada na pergunta e aparece no
  portal em "Minhas perguntas", dentro do assistente, com selo de não lida. O aviso sai por **e-mail sem o corpo**
  ("Sua pergunta no portal foi respondida"), modelo HTML novo `contractor-portal.assistant-answered` no módulo de
  notificação. Motivo: a conversa existente (`occurrence_conversations`) só aceita contratante com `occurrence_id`
  (CHECK `occurrence_conversations_subject_shape_check`) e a 274 é por ocorrência; abrir assunto novo nela é mudança de
  schema e de três telas para um caso que não é conversa. Mesmo critério de privacidade da 183 (aviso sem corpo).
- **A7 — "Virou resposta automática".** Marca a pergunta (e o grupo) como `automated` com uma nota livre do funcionário;
  é sinal de backlog para criar intent novo, não cria regra sozinho.
- **A8 — Privacidade.** O texto da pergunta e da resposta é conteúdo do cliente: **nunca** em log, Sentry, métrica ou
  payload de fila; o log leva só `questionId`, intent e resultado. Retenção: pergunta respondida/descartada/automatizada
  é apagada após 180 dias por rotina do worker.
- **A9 — Limite de taxa.** 30 perguntas por 5 min por usuário (`store: 'postgres'`, escopo `contractor-assistant`);
  acima disso `429` com `Retry-After` e texto claro.
- **A10 — Auditoria.** Responder, marcar como automática e descartar gravam `audit_logs` (ator, pergunta, ação, hora,
  IP) sem o texto.

## Histórias priorizadas

### P1 — Correções (D1–D5)

**Given** um contratante com 300 comprovantes no mês **When** pede o PDF **Then** vê "Gerando", recebe "Pronto" e baixa
por link que expira em 5 minutos, sem travar outras telas. **Given** o Resumo **When** clica num pino **Then** abre o
detalhe daquela nota nas Entregas. **Given** um usuário sem vínculo **When** abre o portal **Then** lê "Este usuário não
está ligado a um contratante.".

### P2 — Relatório (C)

**Given** o período de 90 dias **When** abre o Resumo **Then** vê no prazo por cidade e por cliente, devoluções por motivo e
por cliente, valor por semana/mês contra o período anterior, top 10 e clientes que pararam, e exporta o CSV de cada tabela.

### P3 — Recomendações (B)

**Given** recomendações ligadas **When** o contratante abre a aba **Then** vê o mapa e a tabela dos clientes com dias desde
o último pedido (inativos destacados) e as cidades por onde a transportadora passa sem cliente dele — sem nome nem volume
de ninguém de fora.

### P4 — Assistente (A)

**Given** o assistente ligado **When** o contratante escreve "cade a nota 1234" **Then** recebe o cartão da nota com a
situação e o botão que abre a nota. **When** escreve algo que o motor não entende **Then** recebe o aviso de envio à
equipe, e a pergunta aparece na fila do painel; **When** a equipe responde **Then** o contratante recebe o e-mail de aviso e
lê a resposta em "Minhas perguntas".

## Requisitos funcionais

- **RF1** (D1) Job persistente de PDF: criação idempotente, status visível, link assinado curto, gerar de novo, falha com
  motivo, recuperação de job travado, alerta de falha esgotada, expiração em 7 dias, teto de 500.
- **RF2** (D2) Navegação com alvo `{ tab, accessKey }`; pino do Resumo e cartões do assistente abrem a nota.
- **RF3** (D3) Resumo e Recomendações tratam `CONTRACTOR_NOT_BOUND` com a mensagem própria.
- **RF4** (D4) Domínio próprio do Keycloak nos três fronts, origens do realm e remoção da origem Railway (produção gated).
- **RF5** (D5) Legenda explica o recorte "só a caminho".
- **RF6** (C1–C3) Rota de recortes, tabelas no Resumo e CSV de cada uma.
- **RF7** (B1) Clientes atendidos com paginação, busca, mapa e inativos por N dias.
- **RF8** (B2, B2-SEG) Cidades de cobertura em faixa de frequência, schema fechado e contrato negativo.
- **RF9** (B4) Configuração por empresa e `GET /client/me/portal-features`; recurso desligado responde 404 e some do portal.
- **RF10** (A1–A3) Motor por regras com os 10 intents e cartões com ação.
- **RF11** (A4–A7, A10) Fila de perguntas, resposta, aviso por e-mail, automática/descartar, auditoria.
- **RF12** (A8–A9) Sem texto em log; retenção de 180 dias; limite por usuário.

## Requisitos não funcionais

- Recorte só por `resolveContractorScope`; `companyId` do contexto; nenhuma rota recebe documento, contratante ou id
  interno do cliente (ADR-0050 §2/§4). Contratos de tenant-safety por texto de fonte e testes negativos entre empresas e
  entre contratantes.
- Payloads de saída com schema fechado e contrato de campos proibidos (motorista, placa, valor de frete, custo, margem,
  dado de outro contratante).
- Fluxo crítico do PDF segue `code-standart.md` §18 (fila persistente, idempotência, retry com backoff, status, reprocesso
  manual auditado, recuperação de lease, alerta, payload só com referências).
- Arquivo gerado só em bucket privado do ambiente (§19), chave do objeto sem dado pessoal.
- Sem PII em log (security §1); texto de pergunta/resposta nunca em log.
- Tempo de resposta: assistente e recortes até 1,5 s no p95 com o volume do cliente piloto (5.420 notas/30 dias de
  referência), medido em staging; índice novo só se a medida pedir (candidato da 353: `nfe_documents (company_id,
issued_at desc)`).
- Telas: componentes copiados do design system do painel (emenda 01/12 da ADR-0050), pt-BR, 24 h, sem controle nativo,
  feature-review §1–§3 e §10.

## Casos extremos e falhas

- PDF pedido duas vezes com o mesmo filtro enquanto o primeiro está pendente/gerando: devolve o mesmo pedido (200, não
  201). Pedido com filtro igual já pronto e não expirado: devolve o pronto.
- Período sem comprovante: `404 CONTRACTOR_DELIVERY_PROOFS_EMPTY` na criação (mesmo código de hoje), sem job.
- Worker cai no meio: o lease vence e outro pega; o arquivo parcial não é marcado `ready` (upload só no fim, chave nova
  por tentativa).
- Imagem de comprovante ausente no bucket: página com o aviso "imagem indisponível" (como o renderer da 253 já faz), job
  não falha por uma imagem.
- Nota pedida pelo assistente que existe mas é de outro contratante: resposta igual a "não encontrei" (ADR-0050 §4).
- Número de nota que casa com várias (séries/emitentes diferentes): até 5 cartões, como a 348.
- Pergunta com cidade fora do recorte: tratada como sem cidade ("Não encontrei entregas para essa cidade"), não consulta
  cobertura alheia.
- Admin sem vínculo (recorte = todos os contratantes): assistente e recortes funcionam sobre todos; pergunta sem resposta
  grava `contractor_id` nulo; B2 subtrai as cidades de todos.
- Recurso desligado depois de aberto no portal: a próxima chamada recebe 404 e a aba/botão some no próximo
  `portal-features`.
- Resposta da equipe a uma conta que perdeu o vínculo: grava a resposta, não envia e-mail, mostra na fila "sem
  destinatário ativo".
- Keycloak com hostname novo e sessão antiga: o usuário é levado ao login de novo (esperado, comunicado no runbook).

## Critérios de aceite

- **CA01** PDF: contrato da rota (idempotência, teto 500, 404 vazio, recorte), integração do job (pendente→pronto,
  falha→retry→falhou com motivo, lease vencido retomado) e portal mostrando os estados; rota síncrona removida na T1.8.
- **CA02** Pino do Resumo abre a nota (teste do portal sobre a navegação com alvo).
- **CA03** Resumo sem vínculo mostra a mensagem própria (teste do portal).
- **CA04** Staging com `auth.<zona>` nos três fronts e sem origem Railway no `FRONTEND_ORIGIN`; login, renovação e logout
  conferidos; produção só com aprovação.
- **CA05** Recortes batem com o resumo (soma das linhas + "Outros" = total) em teste de integração; CSV sem fórmula.
- **CA06** B2 contrato negativo verde e provado por mutação (tirar o filtro de faixa ou o `.strict()` faz o teste falhar).
- **CA07** Motor: tabela de pelo menos 60 frases (acento, erro de digitação, abreviação, número com série, chave, cidade,
  período) com o intent esperado, mais 15 frases que **não** devem casar.
- **CA08** Pergunta sem resposta aparece na fila, é respondida, o e-mail de aviso sai sem o corpo, o portal mostra a
  resposta e o `audit_logs` registra sem o texto.
- **CA09** Grep nos logs de teste não acha o texto de nenhuma pergunta de teste.
- **CA10** Toda tela nova aprovada pelo revisor de telas separado com a tabela de medidas em `evidence.md`.

## Decisões tomadas em nome do dono (confirmar)

1. Teto do PDF assíncrono em **500** comprovantes e arquivo válido por **7 dias**.
2. Aviso de resposta por **e-mail sem o corpo**; a resposta é lida no portal (como a 183).
3. Permissão nova `portal-questions.answer` (só `company-admin` por padrão, concedível por grupo).
4. Recomendações em **aba própria** e cidades de cobertura com **liga/desliga separado**, faixa de frequência em vez de
   número e piso de 3 viagens em 90 dias.
5. Assistente, recomendações e cobertura **desligados por padrão** em produção; ligados em staging para a validação.
6. Perguntas apagadas **180 dias** depois de tratadas; pendentes ficam até serem tratadas.
7. Recortes por cidade/cliente com **50 linhas + "Outros"**.
8. "No prazo" pela previsão da parada (353), não pelo prazo da 236.
9. **Cidade de cobertura exige 3 viagens e 2 destinatários distintos** (`CONTRACTOR_COVERAGE_MIN_RECIPIENTS = 2`, T5.2 B2): cidade com
   um cliente só identificaria o cliente de outro contratante. Padrão conservador; o dono pode subir o piso ou trocá-lo por outra regra.
10. **Pergunta do assistente e vínculo** (T5.2 B3): "Minhas perguntas" só mostra as perguntas do recorte atual do usuário.
11. **Aberta, decisão do dono (T5.2 I2):** o motivo da devolução é texto livre digitado por motorista/escritório e aparece no portal
    do contratante (relatório de devoluções por motivo). Decidir se passa a lista fechada ou se fica com revisão antes de aparecer.

## Dúvidas

Nenhum `[NEEDS CLARIFICATION]`. B3 está em "Fora do escopo v1 / decisão futura".

## Pedidos do dono de 03/12/2026 (Fase 6)

Registrados no meio da execução da Fase 4; ordem de execução e desenho em `plan.md` § Fase 6, tarefas em `tasks.md`.

- **RF-B1 Tempo por etapa da ocorrência.** No bloco "Ocorrências por tipo" do Resumo, além de "N · X resolvidas · resolvida em média em Y", cada
  tipo mostra o tempo médio de **cada etapa que existe nos dados**: aberta → primeira resposta do escritório → tratativa decidida (só tipo que tem
  tratativa) → resolvida. Etapa sem dado some (nunca inventada). Formato "1 d 21 h"/"3 min"; CSV como as quebras da Fase 2.
- **RF-B2 Tempo no cliente.** Por destinatário das notas do contratante: tempo entre a chegada da parada e a baixa (entrega), em lista da mais crítica
  (mais lenta) à mais rápida, com média, mediana, número de entregas e quantas passaram de 1 h. Período como as outras seções; só o recorte do contratante.
  Par sem chegada, sem baixa ou com baixa antes da chegada fica fora; parada registrada junto (`recordedTogether`) fica **fora** da conta (decisão em plan.md).
- **RF-B3 Ícones por status no mapa.** Cada status real do mapa/legenda do portal ganha ícone próprio (barracão, empilhadeira, caixa, veículo animado por
  tipo quando despachada/a caminho/em entrega, o ícone de conclusão que já existe para entregue, seta de retorno para devolvida, alerta para ocorrência),
  mesmo tamanho e alvo de toque, tooltip com o nome; só o veículo anima (CSS, parado com `prefers-reduced-motion`). A API do portal devolve só a
  **categoria** do veículo da viagem, nunca placa nem dado de outra viagem. Pino contém o ícone inteiro (≥ 32 px no desktop, alvo ≥ 44 px no celular);
  pinos na mesma coordenada ou muito próximos viram um pino com contador que abre a lista das notas do ponto.
- **RF-B4 Rota marcada por ordem.** No mapa, entregas do contratante numa viagem em rota são desenhadas com pinos numerados 1..n na sequência da viagem e
  uma linha ligando-os. **Confidencialidade:** só paradas do próprio contratante; a numeração é a ordem **relativa** entre as paradas dele, nunca a
  posição real; a linha liga só as paradas dele (reta entre pontos, nunca a geometria da rota otimizada); a API devolve só a ordem relativa, sem `position`
  real nem id de parada alheia. Entregue mantém número e cor de entregue; a próxima destacada; o veículo no pino da próxima parada (ou na posição atual,
  só se houver dado de localização permitido ao portal — documentado em plan.md).
- **RF-B5 Atualização automática.** Resumo e Entregas atualizam sozinhos (padrão 60 s, nunca abaixo de 30 s) com contador "Atualiza em 0:45", botão
  "Atualizar agora" e "Atualizado às HH:MM"; pausa com a aba oculta, com detalhe/modal aberto ou digitação em filtro; 429 dobra o intervalo até o teto e
  mostra "Atualização automática pausada por alguns minutos"; sem recarregar a página nem perder filtro, rolagem ou linha expandida. O volume cabe nos
  tetos das rotas (ajusta-se o intervalo, não o teto).
- **RF-B6 Aba Coletas por contratante.** A aba "Coletas" some do portal quando o contratante não usa coletas. Configuração **por contratante**
  ("Mostrar Coletas no portal", ficha do contratante, "Acesso ao portal"), coluna com default `true` para contratante novo e **backfill** `false` para quem
  nunca teve coleta e `true` para quem já tem. `portal-features` expõe a chave por contratante do recorte (admin com vários: aparece se algum tiver ligado);
  a rota de coletas do portal recusa com código quando desligado.
- **RF-X1 Faixa de homologação.** A faixa "🚧 Ambiente de homologação" é de largura total, colada ao topo, **fora** do contêiner de largura máxima e fixa ao
  rolar, em portal, painel e app do motorista; cabeçalho e abas descem a altura dela; só fora de produção (`APP_ENV`).
- **RF-X2 Listas sempre zebradas.** Toda tabela/lista de dados do portal e do painel (inclusive `ui-table` do relatório, tipos de ocorrência, etapas, "Minhas
  perguntas", fila do painel, "PDFs do portal") é zebrada por token da paleta (linha par com fundo sutil, contraste AA nos dois temas), corrigida no
  componente base e não por tabela; cartões no celular alternam o tom. Gráfico de barras fica de fora.
- **RF-X3 Aba aberta recarrega sozinha em versão nova.** O portal deve trocar para o bundle novo depois de um deploy, sem pedir ao usuário que desregistre o service
  worker (defeito medido em staging: o `index.html` ao vivo apontava o bundle novo e a aba seguia no antigo). O service worker assume a aba sem esperar
  (`registerType: 'autoUpdate'`, o `skipWaiting` e o `clientsClaim` do Workbox), a aba pergunta por versão nova a cada 60 s e ao voltar a ficar visível, e a
  recarga acontece **uma vez** quando a versão nova assume. A aba, o período e a tela abertos sobrevivem à recarga (`sessionStorage`). Diferente do painel (que só
  avisa, para não perder formulário), o portal recarrega: não tem formulário longo.
