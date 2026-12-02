# Feature 353 — O resumo do portal conta no servidor

## Problema e resultado

Em produção, a tela inicial do portal da contratante (`Summary.page.tsx`) calculava os cartões no
navegador (`summarizeDeliveries`) sobre `GET /client/me/deliveries`, que devolvia só as **100 últimas
notas emitidas** (`orderBy(desc(issuedAt)).limit(100)`). Uma contratante real tem 5.420 notas; as 100
mais recentes foram emitidas na véspera e nenhuma estava em viagem, então todo cartão mostrava 0 e o
subtítulo dizia "100 nota(s) sob acompanhamento".

Resultado: o servidor conta (SQL agregado), a lista abre pelo que importa e pagina, e **o período é
um filtro do servidor** — o portal nunca carrega tudo.

## Decisões

- **D1 — Período (servidor).** `GET /client/me/deliveries` e `GET /client/me/delivery-summary` aceitam
  `from` e `to` (`AAAA-MM-DD`, dia de Brasília, `to` inclusivo). Sem eles: **últimos 30 dias até agora**
  (`CONTRACTOR_DEFAULT_PERIOD_DAYS`). Só `from`: até agora. Só `to`: 30 dias antes dele. Intervalo acima de
  **366 dias** (`CONTRACTOR_MAX_PERIOD_DAYS`), `to` antes de `from`, data inexistente ou formato errado: `400
INVALID_REQUEST` (zod).
- **D2 — Quem entra no período.** A nota entra se (a) está **em andamento** (a caminho ou carregada), **sempre,
  qualquer idade** — carga ainda na estrada não some por ser antiga; ou (b) foi **emitida** no período; ou (c) é
  entregue/devolvida e a **entrega/devolução** caiu no período (sem carimbo, a última mudança do vínculo). Nota
  antiga ainda aguardando saída **não** entra fora do período (decisão a confirmar, ver Dúvidas).
- **D3 — Mesma condição para lista e resumo** (`buildPeriodCondition`), então os números batem.
- **D4 — Resumo** (`GET /client/me/delivery-summary`, `deliveries.track`, só o recorte de `resolveContractorScope`):
  `inTransit`, `late`, `delivered`, `returned`, `waiting`, `total` (todas as notas do período), `openOccurrences` e
  `period {from, until}`. `late` = a caminho com previsão vencida + entregue depois da previsão (mesma semântica
  de `summarizeDeliveries`; agora só dentro do período). `openOccurrences` é **todas** as abertas visíveis ao portal
  (mesma fronteira da lista da 164): ocorrência aberta pede ação, e esconder a antiga seria esconder pendência.
  A situação em SQL repete `toDeliveryView` do portal (devolvida > entregue > a caminho > separação > recebida); a
  paridade é conferida pelos mesmos casos nos dois lados (teste de integração da API e `period.contract.ts` do portal).
- **D5 — Lista priorizada e paginada.** Ordem: em andamento (a caminho/carregada), aguardando, entregues e
  devolvidas; em cada grupo, emissão mais recente primeiro (desempate pela chave de acesso). 100 por página;
  `?cursor=` opaco (posição: grupo, emissão, chave — sem id interno, sem recorte). Resposta:
  `{ data: [...], pagination: { nextCursor: string | null } }`.
- **D6 — Compatibilidade.** O campo `data` e o formato de cada nota não mudam; `pagination` é campo novo opcional,
  query desconhecida segue ignorada. O portal antigo contra a API nova continua funcionando (primeira página, agora
  priorizada, 30 dias). O portal novo contra a API antiga receberia 404 no resumo: **publicar a API primeiro**.
- **D7 — Portal.** O seletor "Período" (7, 30, 90 dias, último ano, personalizado com duas datas) passa a **mandar
  `from`/`to` ao servidor** e é um só (estado do `main.tsx`) para o Resumo e as Entregas. Isso **substitui** o filtro
  de período no cliente (`filterByIssuedPeriod`, inclusive "Todo o período") sobre as 100 linhas. "Carregar mais"
  pede a próxima página. Período personalizado inválido não consulta e explica o limite.
- **D8 — Relatórios e a bot do WhatsApp.** `Reports.page.tsx` usa o mesmo `summarizeDeliveries` sobre a primeira
  página (tinha o mesmo viés de 100 linhas, agora dentro do período padrão e na ordem priorizada). Corrigir pede
  período e totais por servidor e CSV completo — **não é pequeno**, fica para spec própria. A consulta do bot
  (`readContractorDeliveries`) segue como estava. Os contadores do `DeliverySummary` da lista de entregas contam
  só as páginas já carregadas.

## Requisitos

- RF1 resumo por SQL agregado (nenhuma linha carregada); RF2 lista por cursor; RF3 período de servidor com
  validação; RF4 mesmo recorte (`resolveContractorScope`) e nenhum id interno; RF5 sem migration.
- Índice: nenhum criado. Se a consulta ficar lenta com o volume real, o candidato é
  `nfe_documents (company_id, issued_at desc)` — aditivo, a medir em staging.

## Critérios de aceite

- Contrato: período (padrão, Brasília, teto, inválidos), cursor, payload fechado, `deliveries.track`, ignora
  `taxId`/`contractorId`, tenant-safety por texto de fonte.
- Integração (Postgres): resumo, nota antiga em andamento visível, nota do vizinho fora, ordem e 3 páginas de 2.

- **Cursor sem estado.** O cursor guarda só a posição (grupo, emissão, chave). Se uma nota muda de grupo entre dois
  cliques em "Carregar mais" (ex.: foi entregue), ela pode vir em duas páginas ou ser pulada até a próxima abertura;
  o portal remove a repetição pela chave de acesso. A chave aceita o formato alfanumérico do CNPJ (`CHAVE_PATTERN`).
- **Precisão da emissão.** `nfe_documents.issued_at` não tem default no banco: vem do XML (`dhEmi`, segundos) ou de
  `Date` do JavaScript (milissegundos), então o cursor em milissegundos não perde precisão.

## Decisões sobre as dúvidas (padrão proposto, sem objeção do dono até 02/12)

1. Nota antiga ainda aguardando saída segue o período (some fora dele).
2. "Atrasadas" conta só dentro do período, inclusive as entregues atrasadas.
3. Página de Relatórios: spec própria depois.
4. Consulta do bot do WhatsApp: inalterada.
