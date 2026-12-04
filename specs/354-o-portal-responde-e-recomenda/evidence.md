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
- T1.6 (03/12/2026): worker — trilho `contractor-proof-export.v1` (RabbitMQ main/retry/dead, `prefetch` 1), outbox
  (`DrizzleContractorProofExportOutboxRepository` + relay de 1 s, molde da prévia de carga), caso de uso
  `generate-contractor-proof-export.use-case.ts`, renderer em arquivo temporário (`contractor-proof-pdf.renderer.ts`, cópia do desenho da 253:
  o `create-only` do bucket exige tamanho e sha-256 antes do envio), repositório com SQL cru (claim por `UPDATE ... RETURNING`,
  recorte/filtro repetidos do pedido) e passada de recuperação (`pg_try_advisory_xact_lock`: claim vencido volta a `pending`
  ou, no limite, a `failed GENERATION_ABANDONED`; `pending` sem evento há 15 min ganha evento novo; pronto vencido apaga o objeto e vira `expired`).
  Nova tentativa persistida: `pending` + `next_attempt_at = agora + 30 s · 2^(tentativa-1)` + evento novo na outbox na mesma transação
  (a mensagem é ack; reinício não perde). Falhas definitivas com código: `NO_PROOFS`, `PDF_TOO_LARGE`, `GENERATION_FAILED` (5 tentativas).
  Fiação em `main.ts` (tópologia, publisher, consumidor, relay, passada de 60 s, desligamento). `pdfkit` 0.19.1 + `@types/pdfkit` 0.17.6
  entram no worker (mesmas versões da API; `bun.lock` só ganhou as duas linhas).
  Paridade com a API (contrato `contractor-proof-export/parity.contract.ts`): constantes compartilhadas (texto da declaração), colunas das duas
  tabelas, condições de situação em SQL (`IS_*`, `PRIORITY_RANK`, atraso — renderizadas e comparadas com o texto da API) e golden das linhas do PDF
  (`proof-pdf-lines.golden.json`, lido pelo worker **e** por `api-transportada/test/contractor-portal/proof-pdf-lines-golden.contract.ts`).
  Contratos novos (`contractor-proof-export.contract.test.ts`, na lista do `test`): 22 pass. Integração nova
  `test/integration/contractor-proof-export.integration.ts` (na lista do `test:integration`, banco `*_worker_integration` migrado pela API): 13 pass —
  consulta do recorte (outro CNPJ não vê; `all` não restringe; busca e filtros executam; canhoto recusado não sai, inclusive o recusado de uma
  nota que também tem um aceito), claim uma vez só, nova tentativa só reclamável depois da data, recuperação/expiração e relay.
  A integração achou um defeito real na 1ª rodada: `${JSON.stringify(x)}::jsonb` em SQL cru grava **string** JSON e o CHECK
  `contractor_proof_export_outbox_payload_check` recusa; o payload agora é `jsonb_build_object(...)`.
  Gates: `bunx tsc --noEmit` ok · `bun run lint` ok · prettier ok · `bun --env-file=../../.env.test run test` do worker: 3333 pass / 5 fail
  (as 5 de `canhoto-read` — `exit 13` na thread de decodificação com o Bun 1.4.5 local — falham igual na árvore principal em `staging`, conferido lá;
  a 1ª rodada tinha mais 4, de `nfe-runtime` e `shutdown-signals`, corrigidas abaixo).
  Mutações (todas vermelhas): recorte (`scopeCondition`) removido; filtro de recusado removido da consulta de comprovantes; claim sem `next_attempt_at`;
  varredura com a comparação do claim invertida; espera constante em vez de exponencial; detecção de objeto grande desligada; `IS_RETURNED` do SQL
  alterado; envelope sem `strictObject`; texto "Anexado em" alterado (worker **e** API); `dead-letter` trocado por `retry`; publisher fora da lista de fechamento
  (`nfe-runtime`). Duas mutações de recusado davam verde até a consulta de comprovantes ganhar uma nota com um canhoto aceito e um recusado.
  Ajuste de registro: `nfe-runtime` e `shutdown-signals` injetam os consumidores — o novo entrou nos dois (e na ordem de cancelamento e de fechamento).
  **Pendente, não medido aqui:** pico de memória do worker com 500 comprovantes em staging (o `bufferPages` do pdfkit segura as páginas; as fotos são
  lidas uma de cada vez). Acima de ~300 MB, baixar `CONTRACTOR_PROOF_EXPORT_MAX_PROOFS` nas duas pontas.
  **Desvio da spec (a) — alerta no sino não implementado:** `code-standart.md` §18.6 pede alerta (sino/e-mail da equipe) quando a falha esgota; o
  sino exige modelo novo no catálogo de notificação, fora do escopo da T1.6. No lugar: log de erro estruturado (`contractor_proof_export_abandoned`
  e `contractor_proof_export_failed`, sem PII) que vai ao Sentry, e a lista da equipe (T1.7) mostra `failed` com motivo e reprocesso.
  **Bloqueio de configuração (b):** o limite padrão de objeto do provedor de bucket é 25 MB (`OBJECT_STORAGE_MAX_OBJECT_SIZE_BYTES`, `nfe-storage-gateway.ts`).
  Um PDF de 500 fotos originais passa disso e termina `failed PDF_TOO_LARGE` (já com mensagem própria, sem 5 tentativas). Antes de ligar o portal novo,
  o dono precisa subir essa variável no serviço worker de staging/produção (ação no Railway, pede aprovação) ou baixar o teto.
- T1.6/A1 (Fase 2, correção do teto de 25 MB): o renderer do worker passa a reduzir cada foto antes de embutir (`sharp`, já dependência do worker: orientação EXIF
  aplicada, lado maior 1280 px, JPEG q65, fundo branco) e `CONTRACTOR_PROOF_EXPORT_MAX_PROOFS` cai de 500 para 100 nas duas pontas (a paridade da D1 cobra os dois
  arquivos; a nota de fechamento "primeiros N comprovantes" interpola a constante, então acompanha). **Conta:** medido com `sharp` 0.33.5: foto texturizada (ruído gaussiano
  borrado) 1280x960 q75 = 209 KB, 1600x1200 q75 = 327 KB; ruído branco puro (limite teórico, não existe em foto) 1280x960 q70 = 631 KB. Orçamento adotado: 200 KB por
  comprovante (q65 fica abaixo dos 209 KB de q75) x 100 = 20 MB + páginas/texto (<1 MB) < 25 MB. Com 500 o mesmo orçamento daria 100 MB. Foto real de canhoto (papel claro)
  pesa menos que o caso texturizado medido. Ruído branco puro passaria de 25 MB mesmo a 100 e continua terminando `PDF_TOO_LARGE` (rede de segurança que já existe, sem retentativa).
  Teste novo no renderer: JPEG 4000x3000 de > 2 MB gera PDF < 400 KB; mutação (embutir os bytes originais) deixou o teste vermelho, restaurado e verde. Worker: typecheck/lint/
  prettier limpos, `bun run test` 3334 pass / 5 fail (os 5 `canhoto-read`, Bun local 1.4.5); API: typecheck limpo e `proof-export-use-case.contract.ts` 20 pass. Nenhuma variável do Railway
  tocada; a pendência (b) acima deixa de existir para o teto. Memória do worker com 100 fotos continua a medir em staging.
- T1.7/A2 (Fase 2, pendência de `feature-review.md` §3 da lista "PDFs do portal"): a rota `GET /contractor-portal/proof-exports` ganha `search` (até 100 caracteres, aparado; `ilike` com
  `escapeLike`, no servidor) sobre o nome do cliente do vínculo (`contractor_portal_bindings` -> `contractors.display_name`) e o nome de quem pediu (`identity_user_profiles`), sempre
  dentro de `company_id`, e as linhas passam a trazer `contractorNames` e `requesterName` (nenhum dado de recorte ou documento). Painel: busca primeiro e à esquerda, colunas Cliente e
  Pedido por, formato CSV/Excel (Select da casa) e dois botões: "Exportar todos do filtro" (páginas de 100 em `Promise.all` até o teto de 5 000 linhas, com aviso acima disso) e
  "Exportar esta página". CSV pelo `csv.service` (escape de fórmula: `=1+1` sai `'=1+1`), Excel pelo `useSpreadsheetExport` com timbre. **Mutações vistas vermelhas:** API integração
  (sem `escapeLike`: `%` casava tudo; busca só por quem pediu: perdia o cliente), contrato da rota (sem `trim`), painel (página de 50 em vez de 100, sem escape de fórmula, sem o
  `search` na URL). API: typecheck/lint/prettier limpos, integração `contractor-proof-export.integration.ts` 7 pass, contrato das rotas 29 pass. Painel: typecheck, lint (0 erros),
  `bun run test` 1502 pass / 0 fail, `bun run build` ok. Medida de tela (1366/375) fica para o revisor.
- T1.7: portal (frontend-client) e painel (frontend-transportada).
  **Portal:** `ProofsPdfButton` passa a pedir o PDF (`POST /client/me/delivery-proof-exports`, filtro e período como antes) e avisa
  "Pedido recebido. Acompanhe em Meus PDFs"; novo `ProofExports` ("Meus PDFs", abaixo do cabeçalho em Resumo e Notas) mostra o estado de cada
  pedido (Na fila/Gerando/Pronto/Falhou/Expirado), "Baixar" (link assinado de 300 s pedido na hora do clique, `window.location.assign`) e
  "Gerar de novo" para falhou/expirado; a lista atualiza a cada 3 s só enquanto há pedido na fila ou gerando. Mensagens por código
  (`PDF_TOO_LARGE`, `NO_PROOFS`, `GENERATION_*`, `CONTRACTOR_PROOF_EXPORT_TOO_LARGE`). `downloadDeliveryProofsPdf` e o `CONTRACTOR_PROOF_PDF_BUSY`
  saíram do portal (o grep em `apps/frontend-client` está vazio).
  **Painel:** aba "PDFs do portal" em Configurações (`proofExports`, painel `portalProofExports`, `settings.manage`): tabela zebrada, filtros
  de situação e de data (DatePicker da casa), total de resultados, paginação no servidor (20 por página), seleção só do que falhou/expirou e
  "Gerar de novo" em massa com resumo por resultado (na fila de novo / não puderam ser refeitos / não encontrados); atualiza a cada 5 s
  enquanto há pedido em andamento. Registro em `companySettingsTabs.service.ts` (painel, fonte de dados, aba), locales pt e en.
  **Comandos:**
  - frontend-client: `bun run typecheck` (limpo), `bun run lint` (limpo), `bun run test` -> 222 pass / 0 fail, `bun run build` ok, `prettier --check` ok.
  - frontend-transportada: `bun run typecheck` (limpo), `bun run lint` -> 0 erros (17 avisos que já existiam), `bun run test` -> 1502 pass / 0 fail,
    `bun run build` ok, `prettier --check` ok.
    **Mutações (cada asserção nova vista vermelha):** portal: tirar `generating` do "em andamento" (1 fail), tirar `expired` de "gerar de novo" (1 fail),
    trocar o POST do pedido por GET (1 fail). Painel: reprocesso só de `failed` (1 fail), tirar o `if (!canManage) return null` (1 fail), trocar
    `/retries` por `/retry` (1 fail), tirar `expired` dos estados (2 fail). Estado sempre restaurado e o verde conferido.
    **Desvios:** (d) a lista do painel não tem exportação CSV/Excel nem busca por texto: a rota do servidor só filtra situação e datas e o texto da
    T1.7 não pede; `feature-review.md` §3 pede exportar em toda lista, fica como pendência para o revisor/dono. A aba mora em
    `company-settings` (registro real dos painéis), não em `modules/contractor-portal-ops/` como o plan.md supunha. Medida de tela (1366/375) é da T1.11.
- T1.8: **adiada, não removida.** A pré-condição da própria task ("só depois do portal novo publicado em staging e conferido") não pode ser
  cumprida dentro desta sessão: o portal novo só chega a staging com o push das tasks T1.1–T1.7, e a conferência no navegador logado é da
  T1.11/dono. Remover a rota síncrona antes disso deixaria o bundle antigo do portal (cache/PWA) sem PDF. Nada foi removido.
  **O que a remoção tira** (levantado por grep, para a sessão que fechar a T1.8): rota `GET /client/me/delivery-proofs-pdf` em
  `contractor-delivery-proof.routes.ts`; `export-contractor-proof-pdf.use-case.ts` e o `inFlight`/`CONTRACTOR_PROOF_PDF_BUSY` em
  `contractor-portal.error.ts`; `CONTRACTOR_PROOF_PDF_MAX_PROOFS` e `truncated` em `contractor-delivery-proof.constant.ts`; fiação em `main.ts`
  (`exportContractorProofPdf`, `exportProofPdf`); entrada `GET /client/me/delivery-proofs-pdf` em `rate-limited-routes.contract.test.ts`;
  contratos `delivery-proof-routes.contract.ts` (l.196-224), `delivery-proof-use-case.contract.ts` (export), `delivery-summary-tenant-safety.contract.ts` (l.34)
  e o trecho de export em `integration/contractor-portal-delivery-proofs.integration.ts`; a linha 168 de `apps/frontend-client/CLAUDE.md`.
  Critério de aceite: `grep -rn "delivery-proofs-pdf\|CONTRACTOR_PROOF_PDF_BUSY" apps` vazio.
- Gates finais da fase (HEAD 3e580f75d, antes do push):
  - API: `bun run typecheck` limpo; `bun run lint` limpo; contratos 16416 pass / 26 skip / 1 fail. O fail é
    `cargo-preview-workbook-dos.contract.ts` ("5 000 linhas de 90 células", teto de tempo sob carga 7); isolado, o arquivo dá 10 pass / 0 fail
    (instável sob carga, sem relação com a 354). Integração `contractor-proof-export.integration.ts`: 6 pass / 0 fail (não pulou).
  - Worker: `bun run typecheck` limpo; `bun run lint` limpo; `bun run test` 3333 pass / 5 fail — os 5 de `canhoto-read` (thread exit 13, Bun local
    1.4.5 x 1.3.14), já vermelhos em `staging` limpo. Integração `contractor-proof-export.integration.ts`: 13 pass / 0 fail.
  - frontend-client: typecheck, lint, `bun run test` 222 pass, build. frontend-transportada: typecheck, lint (0 erros), `bun run test` 1502 pass, build.
- T1.9 (03/12/2026, **parcial: falta o login manual do Anderson**): repositório e staging.
  - Repositório: `.railway/railway.ts` com um `keycloakUrl` por ambiente usado em `VITE_KEYCLOAK_URL` dos três fronts,
    `KC_HOSTNAME`, `KEYCLOAK_ISSUER` e `KEYCLOAK_JWKS_URI` (portal de produção mantém a referência
    `${{transportada-frontend.VITE_KEYCLOAK_URL}}` que estava no ar); `KEYCLOAK_CLIENT_ORIGIN`/`KEYCLOAK_DRIVER_ORIGIN`
    como `preserve()` no `keycloak`. `deploy/keycloak/realm.json`: callback, origem e pós-logout de painel, portal e
    motorista. `scripts/railway-domain-variables.py`: cobre `client` e `driver`, e o `FRONTEND_ORIGIN` passou a só
    acrescentar (antes regravava com uma origem só e derrubaria o CORS dos outros fronts). Runbook § 5.74.
  - Contrato primeiro (`keycloak-realm.contract.ts` § "spec 354 D4", 5 testes): vermelho antes (4 fail), verde depois.
    Mutações, todas vermelhas (1 fail cada): realm sem callback do motorista; pós-logout sem o portal; portal com
    `preserve()`; emissor da API no domínio gerado; staging no domínio gerado; `KEYCLOAK_CLIENT_ORIGIN` não declarada;
    script sem `VITE_KEYCLOAK_URL` do motorista; script regravando `FRONTEND_ORIGIN` só com o desejado; script sem
    `KEYCLOAK_DRIVER_ORIGIN`; portal de produção referenciando outro serviço.
  - `railway config plan` (só leitura, nada aplicado): staging `0 add / 0 change / 11 destroy` e produção
    `0 / 7 / 7`, **idênticos** ao plano do arquivo anterior — esta mudança não altera nenhum dos dois. As exclusões são
    drift anterior (staging: `VAPID_*`, `DRIVER_REMINDERS_ENABLED`, `NFE_XML_MAILBOX_DOMAINS`,
    `KEYCLOAK_WORKER_CLIENT_SECRET`, `KEYCLOAK_CNH_PICTURE_CLIENT_SECRET`; produção: mais os três
    `evolution-*-production`) e por isso **não** se aplicou.
  - Staging já estava no domínio próprio: `auth.staging.<zona>` com CNAME propagado e certificado válido (Railway
    `domain-status`), `KC_HOSTNAME`, emissor, JWKS, token do worker e os três `VITE_KEYCLOAK_URL` nele; bundles
    publicados de `app.`, `cliente.` e `motorista.` apontam para ele. Aplicado agora: `KEYCLOAK_CLIENT_ORIGIN` e
    `KEYCLOAK_DRIVER_ORIGIN` no `keycloak` de staging, sem redeploy (só a instalação nova lê). Conferência
    automática (`tmp/ops/staging-354-t19-confere-keycloak.sh`): emissor certo; `authorize` responde 200 para a volta
    dos três fronts e 400 para origem estranha.
  - Falta: login, renovação e logout nos três fronts pelo Anderson (roteiro no runbook § 5.74); depois, tirar
    `client-staging-af03.up.railway.app` de `realm/spa-redirect-uris.json` (staging) e do `FRONTEND_ORIGIN`
    (`tmp/ops/staging-354-t19-retira-origem-railway.sh`).
  - Gates: `deploy.contract.test.ts` 231 pass / 0 fail; `test/keycloak-realm.contract.test.ts` 20 pass; typecheck e
    prettier abaixo.
- T1.10: (aprovação do dono: data e forma)
- T1.11: (tabela de medidas do revisor de telas)

## Fase 2 — Relatório

- T2.1: consultas de recortes em `contractor-delivery-breakdown.query.ts` sobre a base comum extraída para `contractor-delivery-scope.support.ts`
  (`withContractorScope` com período opcional, `countWhere`, `sumValueWhere`, carimbos e a regra de "no prazo" em constantes; o resumo da 353 passou a importar
  tudo de lá e a usar `ON_TIME_CONDITION`/`WITH_ESTIMATE_CONDITION` — nenhuma condição copiada). Regra de aritmética em `contractor-delivery-breakdown.policy.ts`
  (centavos inteiros em `bigint`, percentuais, junção do motivo). **Decisão do motivo de devolução:** o banco não tem `unaccent` (nenhuma migration cria a extensão e a
  spec veda migration de extensão), então o SQL agrupa o texto cru aparado (`coalesce(btrim(return_reason), '')`, até 1000 textos distintos) e a junção por acento, caixa e
  espaço extra é feita em TypeScript (`NFD` sem marcas, minúsculas, espaços colapsados); o rótulo é a variante mais frequente e vazio é `reason: null` ("Sem motivo informado"
  é texto do portal). O que passa de 1000 textos distintos ou de 50 linhas cai em "Outros" pelo **total** (consulta sem `GROUP BY`), nunca se perde. **Outros** vem à parte
  (`others`), não como linha especial; nas horas por cidade ele sai das somas de horas e de amostras (média de médias seria errada). **Período anterior:** mesma duração
  imediatamente antes; a janela anterior é empurrada pela duração para o mesmo eixo de buckets (semana ISO por segunda-feira, mês, fuso de Brasília), então a comparação é
  por posição. **Pararam de comprar:** `listStoppedRecipients` olha todo o histórico do contratante (sem período), destinatário com pedido e última nota emitida há mais de N
  dias (N é parâmetro; a rota da T2.2 passa o padrão 30 até a T3.1 trazer a configuração), 50 linhas por última nota mais recente e o total de parados à parte; é a mesma
  consulta que a T3.2 reaproveita. Grupos sem entrega ficam fora do no prazo e das horas (`having delivered > 0`).
  Integração nova `contractor-portal-breakdowns.integration.ts` (6 testes, no `test:integration` do `package.json`): linhas + "Outros" = `delivered` do resumo (53 clientes
  e 53 cidades -> 50 + resto 3), devolvidas = `returned` do resumo, no prazo 1 de 2 (50,0), motivos "Endereço não localizado" e "endereco nao localizado" num grupo só, valor mensal
  1800.75 contra 400.00 anterior (+350,2%), semanas 2026-11-09 e 2026-11-16, top 10 por valor, horas por cidade com amostra (88 h, 2 amostras; carregada->entrega 24 h, 1),
  parados 30 dias = 1 e 100 dias = 0, valores sempre `^\d+\.\d{2}$` e o vizinho (cidade e cliente próprios, R$ 9999) ausente de todo resultado. Mutações vistas vermelhas:
  janela anterior sem deslocamento, N dos parados fixo em 30, sem resto para "Outros", motivo sem remover acento. Contrato novo `delivery-breakdown-policy.contract.ts`
  (4 testes). API: typecheck e lint limpos, contratos do portal 209 pass, integrações do portal 16 pass.
- T2.2: `GET /client/me/delivery-breakdowns?from&to` (`deliveries.track`, `no-store`) em `contractor-delivery-breakdown.routes.ts`; caso de uso
  `read-contractor-delivery-breakdowns.use-case.ts` (recorte só de `resolveScope`, N dos parados = padrão 30 até a T3.1 trazer a configuração), método novo
  `summarizeBreakdowns` na porta e no repositório Drizzle (nove consultas em `Promise.all`: todas são necessárias ao relatório, falha de uma é falha da resposta).
  Resposta passa por `contractorDeliveryBreakdownsSchema` (`strictObject`, valor `^-?\d+\.\d{2}$`, listas com teto de 50 e top de 10) antes de sair: campo excedente ou
  valor como número vira 500 genérico, sem o conteúdo. **Decisão de privacidade:** as linhas **não levam chave** — o agrupamento usa o CNPJ do destinatário por dentro, mas só
  o nome sai (a lista do portal também mostra só o nome, ADR-0050 §4); a T2.1 foi ajustada nisso e o teste de integração confere que o CNPJ não aparece no resultado. Sem rate limit
  próprio (o resumo da 353 também não tem); se a T5.1 medir custo alto, limitar como o PDF. Contratos novos `delivery-breakdowns-routes.contract.ts` (5 testes): payload com as 11
  chaves por extenso, nenhum campo de documento em profundidade (`taxId`, `cnpj`, `document`, `key`, `contractorId`, `companyId`, `accessKey`), `taxId` na query ignorado, período
  (fim inclusivo, data inexistente, invertido e acima de 366 dias = 400), 403 sem `deliveries.track`, schema fechado (extra e número = 500) e o caso de uso recebendo o escopo do
  vínculo. Tenant-safety por texto de fonte estendido (`delivery-summary-tenant-safety.contract.ts`): a base de recorte agora é `contractor-delivery-scope.support.ts`
  (eu havia quebrado esse contrato na T2.1 e o corrigi no mesmo commit); resumo e recortes não têm `.where(` nem `exists(` próprios, rota e caso de uso não leem documento.
  **Mutações vistas vermelhas:** sem o schema (1 fail), permissão trocada (4), `z.object` no lugar de `strictObject` (1), escopo vazio no caso de uso (1).
- T2.3: o Resumo do portal ganhou nove tabelas do relatório (pontualidade por cidade e por cliente, devoluções por motivo e por cliente, valor por semana e por mês
  contra o período anterior, dez maiores clientes, clientes parados, tempo por cidade), cada uma com a própria planilha. Cliente: `readDeliveryBreakdowns` +
  `useDeliveryBreakdowns`, parser tolerante (`deliveryBreakdowns.validation.ts`), montagem das tabelas pura (`breakdownTables.service.ts`: nulo vira "Sem informação"/"Sem motivo
  informado", "Outros" no fim) e CSV com BOM e `;` reaproveitando `escapeCsvCell` (`breakdownCsv.service.ts`; célula com `;` ganha aspas). Teste novo em
  `test/reports/delivery-breakdowns.contract.ts`, ligado ao `deliveries.contract.test.ts`: `=1+1` sai como `'=1+1`. **Gates:** typecheck, lint, prettier limpos; `bun run test` 228 pass / 0 fail;
  `bun run build` ok. **Mutação vista vermelha:** CSV sem o escape (1 fail). Sem gráfico nesta fase: tabela cobre o aceite; o desenho fica para a T2.4.
- T2.4:

## Fase 3 — Recomendações

- T3.1 (03/12/2026): configuração "Portal do contratante". Banco: `company_contractor_portal_settings` (`company_id` PK, três booleanos `false`, `inactive_recipient_days` 1..365 por CHECK,
  padrão 30; sem linha = padrão) em migration aditiva `20261203174323_contractor_portal_settings` com `rollback.sql` (derruba a tabela e tira a linha do diário; nenhum dado de negócio se perde);
  `deploy/staging-refresh/prune-source.sql` como `keep`. API: `GET/PUT /company-settings/contractor-portal` (`settings.manage`, corpo `.strict()`, auditoria `company-contractor-portal.changed`
  com antes/depois na mesma transação e só quando algo muda, lock por empresa no primeiro PUT) e `GET /client/me/portal-features` (`deliveries.track`, só os quatro valores, `no-store`).
  O caso de uso do relatório (`read-contractor-delivery-breakdowns`) passou a ler `inactiveRecipientDays` da configuração (antes: padrão 30 fixo, registrado na T2.1/T2.2). Painel: aba "Portal do contratante"
  (`ContractorPortalSettingsPanel`, três `Checkbox` da casa + prazo em campo numérico da casa, sem controle nativo), painel autocontido como "PDFs do portal".
  **Desvio (a):** não existe "Stepper da casa" no repositório (busca por `Stepper` vazia em `apps/` e no SDK); o prazo usa o campo de texto `inputMode="numeric"` já usado na cobrança do motorista (299),
  validado 1..365 antes de habilitar "Salvar". **Desvio (b):** "ligado em staging" é dado, não código: o padrão sem linha é desligado nos dois ambientes e a T5.1 liga em staging pela própria aba
  (gravar em staging pede aprovação). **Decisão:** cidades de cobertura só valem com as recomendações ligadas (a aba é a das recomendações); o painel diz isso na dica.
  Gates: `bunx tsc --noEmit` ok (API e painel) · eslint ok (API: arquivos tocados; painel: 0 erros, os 17 avisos são antigos) · prettier ok · contratos da API (`bun --env-file=../../.env.test test --timeout 120000`)
  16450 pass / 1 fail (o `cargo-preview-workbook-dos`, conhecido, com a máquina carregada) · integração nova `contractor-portal-settings.integration.ts` 6 pass (na lista do `test:integration`) ·
  migration: `DRIZZLE_TEST_DATABASE_URL=$DATABASE_URL bun test ./test/database-migration.contract.test.ts` 269 pass / 0 fail (o `make migration-test` recusa o Bun 1.4.5 local; é o mesmo teste que ele roda via `db:test`) ·
  painel `bun run test` 1502 pass / 0 fail · `bun run build` ok.
  **Mutações vistas vermelhas:** tirar o `.strict()` do corpo (2 fail), teto 365 → 366 (1), padrão do prazo 30 → 31 (2), prazo sem o teto no painel (1), repositório sem o "mesmo valor não audita" (2 da integração).
- T3.2 (03/12/2026): clientes atendidos. `GET /client/me/recommendations/recipients?from&to&page&perPage&q&sort&direction&inactive` (`deliveries.track`, `no-store`): por destinatário do recorte,
  cidade/UF, entregas e valor entregue **do período**, última entrega e último pedido (**todo o histórico**), `daysSinceLastOrder`, `isInactive` (última nota emitida há mais de N dias, N da configuração da T3.1) e
  o pino da última parada entregue (`geocoded_addresses`). Consulta `contractor-recommendation.query.ts` sobre a base única (`withContractorScope` sem período) com os mesmos blocos da `listStoppedRecipients`
  (`RECIPIENT`, `CITY`, `withRecipient` passaram a ser exportados, nada copiado); busca em `HAVING` por nome, fantasia, cidade e dígitos do documento (só dentro do recorte); ordenação por lista fechada
  (`city`, `delivered`, `deliveredValue`, `label`, `lastDeliveredAt`, `lastOrderAt`; padrão `lastOrderAt asc`, quem esfriou primeiro); página no servidor (`perPage` até 100) com total; filtro `inactive=true` (acrescentado: a spec
  pede "inativos destacados" e a lista de §3 pede filtro). Recurso desligado: `404 NOT_FOUND` **antes** de qualquer consulta (`read-contractor-recommendations.use-case.ts`); só `recommendationsEnabled` liga esta rota.
  Resposta por `contractorServedRecipientsSchema` (`strictObject`, valor texto decimal); **o documento do cliente não sai**, só o nome (decisão da T2.2 mantida), então a linha não tem chave.
  Fixture nova `test/fixtures/contractor-portal-world.fixture.ts` (empresa, contratante amarrado, vizinho, viagens por chave, geocodificação) — a T3.3 a reaproveita.
  Contratos (`recommendation-recipients-routes.contract.ts`, 8): payload fechado sem campo de documento, 404 desligado sem consulta, vínculo e N da empresa na consulta, cobertura ligada não liga a lista, lista fechada de página/ordenação,
  400 (página 0, `perPage` 101, ordenação fora da lista, busca longa, `inactive` inválido, período invertido), 403 sem permissão, schema fechado (campo excedente e número = 500 sem o conteúdo), texto de fonte (nada do recorte vem da requisição).
  Integração (`contractor-portal-recommendations.integration.ts`, 5): só os 3 clientes do recorte (o vizinho de R$ 9999 ausente), 92/20/3 dias e inativo só para o de 92 (N=30; nenhum com N=100), entregas e valor só do período
  (entrega de 01/12 fica de fora, mas vira a última entrega e o pino), busca por nome/cidade/dígitos/`%`, ordenação por valor e página 2 com total 3.
  Gates: `bunx tsc --noEmit` ok · eslint ok · prettier ok · contratos da API 16464 pass / 1 fail (o `cargo-preview-workbook-dos`, conhecido) · integrações do portal (relatório + recomendações) 11 pass.
  **Mutações vistas vermelhas:** sem a guarda de recurso (2 fail), N fixo em 30 (1), sem o schema (1), teto de `perPage` 100 → 1000 (1), linha do schema sem `strictObject` (1); na consulta: sem o filtro de inativo (1),
  limiar de inativo invertido (1), `isInactive` invertido (1), busca que casa tudo (1), período sem o fim (1; a primeira rodada deu verde porque a massa não tinha entrega depois do período — a nota de 01/12 foi acrescentada).
- T3.3 (03/12/2026): cidades de cobertura (B2 + B2-SEG). `GET /client/me/recommendations/coverage-cities` (`deliveries.track`, `no-store`, teto de 60 pedidos/300 s no Postgres, registrado em `rate-limited-routes.contract.test.ts`):
  cidades onde a **empresa** entregou nos últimos 90 dias (janela fechada à meia-noite de Brasília de hoje: o resultado muda uma vez por dia), com no mínimo 3 viagens **distintas** (`HAVING count(distinct trip_id) >= 3`) e onde o recorte do
  contratante não tem destinatário (subtração por código IBGE e por `cidade/UF` normalizado pela **mesma** expressão SQL dos dois lados). A seleção final tem quatro colunas (código, cidade, UF e a faixa `weekly` >= 12 viagens / `monthly`);
  a contagem existe só no `HAVING`, no `CASE` e no `ORDER BY` como booleano — nunca como coluna. Nenhuma coluna de participante, valor, número, chave ou rua é lida. A grafia da cidade é a mais frequente do código (`mode()`), nunca a maior em ordem alfabética.
  Resposta por `contractorCoverageCitiesSchema` (`strictObject`, código `^\d{7}$`). Recurso só com `recommendationsEnabled` **e** `coverageCitiesEnabled`, senão `404` antes de qualquer consulta. Arquivo próprio
  (`contractor-coverage-city.query.ts`, não junto da consulta da T3.2 como o plano previa) para o contrato de texto isolar a consulta. Fixture ganhou `returned` (nota devolvida com carimbo de entrega).
  Contrato (`coverage-city-confidentiality.contract.ts`, 6): payload só de 4 chaves, 404 com qualquer das duas chaves desligada (consulta nem roda), recorte só do vínculo (`?taxId=`/`?companyId=` ignorados), 403 sem permissão,
  campo excedente (nome, documento, contagem) e faixa numérica = 500 sem o conteúdo, texto de fonte (consulta sem `legalName`/`tradeName`/`taxId`/`totalValue`/`addressKey`/`accessKey`/`street`/`district`/`postalCode`; as duas rotas com `rateLimit`).
  Integração (`contractor-portal-coverage.integration.ts`, 4): só `city/cityCode/frequency/state` e nenhum nome, documento, valor ou número no JSON; bordas do piso (2 oculta, 3 mensal) e da faixa (11 mensal, 12 semanal, 13 semanal); cidade do recorte
  some por código **e** por nome (endereço sem código), fora da janela (92 dias oculta, 88 aparece), entrega com data futura, outra empresa, nota devolvida com carimbo de entrega e nota ainda na rua, dado sujo (UF de 1 letra, código de 3 dígitos) sem derrubar a lista,
  grafia "ZZ Loja Secreta" nunca sai, duas notas na mesma viagem contam uma vez.
  **Revisão `security-reviewer` (opus):** 0 crítico, 0 alto, 1 médio, 4 baixos. M1 (dado sujo de um registro derrubava a rota com 500 para todos): corrigido, filtros de código `^[0-9]{7}$`, cidade não vazia e UF `^[A-Z]{2}$` na consulta. B1 (texto livre de outro contratante via `max()`): `mode()`.
  B2 (janela ao milissegundo revela hora e contagem exata nas transições): janela cortada no dia de Brasília. B3 (duas normalizações de nome diferentes): uma expressão SQL só. B4 (sem teto de pedidos): `rateLimit` nas duas rotas de recomendação.
  Lacunas de teste apontadas (janela 89/91, data futura, dado sujo, grafias, rua/bairro/CEP no texto de fonte): fechadas. Fora: `isNull(releasedAt)` é redundante com a entrega (`trip_documents_delivered_locks_release_check`: entregue nunca tem `released_at`), mutante equivalente.
  **Risco residual (decisão do dono, não do código):** o piso é por viagens, sem k-anonimato por contratante distinto — cidade com 3+ viagens todas de um só outro contratante revela que ele atende ali. A spec aceita; fica registrado.
  Gates: `bunx tsc --noEmit` ok · eslint ok · prettier ok · contratos da API 16472 pass / 1 fail (o `cargo-preview-workbook-dos`, conhecido) · integrações do portal 9 pass · rate-limit/CA03 1038 pass.
  **Mutações vistas vermelhas:** sem o piso no `HAVING` (1), piso 2 (1), semanal 11 (1) e 13 (1), sem janela (2), janela 100 e 80 dias (2 e 1), sem teto futuro (2), sem subtrair por código (2), sem subtrair por nome (2), sem filtro de empresa (3), sem `IS_DELIVERED` (1; a primeira rodada
  deu verde porque a fixture não fazia nota devolvida com carimbo de entrega — `returned` acrescentado), `count(*)` em vez de viagens distintas (1), `strictObject` → `object` (1), sem filtro de UF (2), sem filtro de código (2), `max()` no lugar de `mode()` (2), sem `rateLimit` (1).
  A primeira rodada deixou vivos "sem subtrair por código" (o recorte e o vizinho tinham o mesmo nome) e "sem `IS_DELIVERED`": a fixture do recorte passou a se chamar "Rib. Preto".
- T3.4 (03/12/2026): aba "Recomendações" no portal (`apps/frontend-client/src/modules/recommendations/`). A aba só existe quando `portal-features.recommendationsEnabled` é verdadeiro (leitura que falha ou chave desligada = aba escondida,
  `useHiddenTabs` em `main.tsx`). Tabela zebrada (`data-table`) com cabeçalho que ordena no servidor (seis chaves da lista fechada, `aria-sort`), página de 20 no servidor, total, busca com atraso de 350 ms, botão "Só inativos"
  e o seletor de período da casa; pílula "Inativo há N dias" (alerta) ou "Ativo". Mapa dos clientes reaproveita `DeliveriesMap`/`StreetMap` (pino de alerta para inativo, legenda Ativos/Inativos, grade de fallback sem tiles).
  "Cidades sugeridas" (só com `coverageCitiesEnabled`): cidade/UF e a faixa em texto — "toda semana" e "algumas vezes por mês"; nunca número. `CONTRACTOR_NOT_BOUND` usa o `ContractorNotBound` da casa. Planilha CSV (ponto e vírgula, BOM,
  fórmula neutralizada, sem documento) "desta página" e "todos do filtro" (páginas de 100 pedidas com `Promise.all`, teto de 50). Cliente da API (`portalClient.service.ts`) ganhou `readPortalFeatures`, `listServedRecipients`
  e `listCoverageCities`; a validação (`recommendation.validation.ts`) descarta campo a mais e faixa numérica.
  **Desvio (a):** sem planilha Excel (`.xlsx`) — nenhuma aba do portal a tem, só CSV que abre no Excel; **(b):** o mapa mostra os clientes da página (20), não todos do filtro; **(c):** o portal não tem i18n, o texto é pt-BR direto como nas demais abas.
  Teste novo `test/recommendations/recommendations.contract.ts` (9, agregador `recommendations.contract.test.ts` no script `test` do `package.json`): chaves ausentes = desligado, cidades só com 4 campos, texto das faixas, lista e pino ausente,
  pino só com coordenada e cor de alerta, CSV, parâmetros da requisição (lista fechada, nunca documento), aba escondida e `CONTRACTOR_NOT_BOUND`, sem estilo na linha nem `<select>`.
  Gates: `bunx tsc --noEmit` ok · eslint ok · prettier ok · `bun run test` 237 pass / 0 fail · `bun run build` ok.
  **Mutações vistas vermelhas:** aba sempre visível (1), campo extra repassado (1), faixa numérica aceita (1), texto "toda semana (12+)" (1), inativo sem cor de alerta (1), sem `ContractorNotBound` (1), CSV sem neutralizar fórmula (1).
- T3.5:

## Fase 4 — Assistente

- T4.1 (03/12/2026): motor do assistente por regras, puro (`contractor-portal/domain/assistant/`: normalizador, extrator, período, tabela de intents, assinatura, interpretador) e as portas para a T4.2/T4.3
  (`application/assistant/contractor-assistant.{types,service}.ts`: `createAskContractorAssistant`, `ContractorAssistantResponderPort`, `ContractorAssistantCityPort`, `ContractorAssistantQuestionDraft`). Desenho em `plan.md` § "T4.1 — Desenho do motor";
  cabe na ADR-0118 sem mudar a decisão. Sem rede, banco, relógio nem modelo.
  Contrato `test/contractor-portal/assistant-engine.contract.ts` (no agregador `contractor-portal.contract.test.ts`, já no script `test`): **88 frases que casam** (acento, erro de digitação, transposição, abreviação, número com série, formato do DANFE,
  chave em grupos de 4, cidade do recorte, período) e **41 que não casam** (CA07: `empty`, `no_intent`, `blocked_topic`, `unsupported_period`, `missing_note`, `missing_city`, `ambiguous_city`), mais entidades (série, chave de 43/45 dígitos, data/hora/valor
  não viram nota, períodos em ISO no fuso de Brasília, mês sem ano, cidade mais longa, UF logo depois do nome), assinatura e recorte: a consulta montada não leva documento/empresa/contratante digitados; nota de outro contratante
  responde **igual** a nota inexistente (`note_not_found`) e o recorte que chega à porta é o da conta (mesma referência); cidade fora do recorte vai para a fila; sem resposta, o respondedor não é chamado.
  **Revisão `architect` (opus):** 5 altos (qualquer número respondia `note_status` — "boleto da nota 1234"; ponto/vírgula depois do número perdia a nota; formato "000.048.213" e "série 001"; "caminhão" ≈ "caminho"; "chegou hoje" virava a caminho),
  7 médios ("número" ≈ "números", "recebo" ≈ "recibo", "problema" largo demais, período errado com confiança — "mês de novembro", "últimos 3 meses" —, documentação × código no CNPJ, vocabulário "prazo"/"avariada"/"obrigado") e 4 baixos.
  Todos os altos e médios corrigidos com frase no contrato; a correção revelou mais um ("preto" de Ribeirão Preto ≈ "preco": bloqueio passou a casar só palavra exata). Limites aceitos e escritos no plano: duas notas respondem a primeira, negação não é entendida,
  chave seguida de espaço e dígito não é chave. Para a T4.2/T4.3: busca por número filtra o recorte no SQL; cache de cidades por usuário **e** recorte, já normalizadas.
  Gates: `bunx tsc --noEmit` ok · eslint ok · prettier ok · contratos da API 16626 pass / 1 fail (o `cargo-preview-workbook-dos`, conhecido) · `-t assistente` 144 pass.
  **Mutações vistas vermelhas (37):** sem sinônimo "hj" (1), sem "nota fiscal" (1), sem "semana anterior" (1), sem tolerância de palavra (4) e de prefixo (4), sem transposição (4), tolerância a partir de 3 letras (1), sem a lista de exclusão (4),
  bloqueio com tolerância (1), sem tirar acento (12), sem o conceito de bloqueio (12), sem período não suportado (3), sem o veto de `delivered` (2), número solto sempre aceito (2), ano solto vira nota (2), lookahead antigo nas duas regex (3), "pedido" vira nota (1),
  sem o formato do DANFE (2), sem "série" à parte (1), sem apagar CNPJ (1), sem série no grupo (2), chave sem separador (2), UF em qualquer lugar da frase (1), UF não desempata (2), cidade curta antes da longa (1), palavra de cidade vira conceito (1),
  nota genérica antes do canhoto (7), ajuda sem `only` (1), cidade ambígua escolhe a primeira (3), falta de dado não vira motivo (15), "mês" vence nome do mês (3), semana começa no domingo (1), mês sem ano = ano corrente (1), fuso UTC (3), assinatura sem `#` (1)
  e com palavras vazias (2), serviço que chama o respondedor sem resposta (1). Duas sobreviveram na primeira rodada e viraram teste: `toMatchObject` com `Date` não compara o instante (períodos passaram a ser conferidos em ISO) e "em atraso" era redundante com "atraso" (sinônimo retirado).
- T4.2 (03/12/2026): `findContractorDeliveriesByNumber` em `contractor-delivery.query.ts` sobre o mesmo `readDeliveryRows` da lista (recorte no SQL, nunca depois): número com série opcional ou chave, recorte
  **inteiro** (sem o teto de 100 da lista), até 5 (`ASSISTANT_NOTE_MATCH_LIMIT`), emissão mais recente primeiro; os zeros à esquerda viram `IN` das formas com zeros (até 9 dígitos no número, 3 na série), igualdade que não
  precisa de `ltrim` na coluna. Respondedores em `application/assistant/contractor-assistant-responder.service.ts` (dispatch + lista/resumo) e `contractor-assistant-note-answers.service.ts` (os três de nota), um por
  intent, sobre a porta `ContractorAssistantDataPort` (tipos) implementada por `infrastructure/drizzle-contractor-assistant.repository.ts`, que só delega às consultas existentes: `listContractorDeliveryPage`
  (late/transit, ganhou `destination` e `estimatedArrival` opcionais), `summarizeContractorDeliveries/Times`, `summarizeReturnsByReason`, `countContractorOpenOccurrences` + `summarizeContractorOccurrencesByType`,
  `listContractorOccurrences` (ganhou `nfeDocumentIds` opcional; o recorte dela continua valendo), `listDocumentProofs` do repositório de comprovantes, e `summarizeDeliveryHoursForCity` (nova, no arquivo do relatório,
  mesmas medidas do tempo por cidade sem o teto de 50, para a cidade pedida nunca cair em "Outros"). Nenhuma condição de recorte copiada. Cartões novos na união `ContractorAssistantCard`: `see_all` (lista passou de 10),
  `note_proofs` (contagem e miniatura, nunca chave de objeto), `note_occurrences` (tipo, abertura, decidida; sem o texto do motorista), `open_occurrences`, `period_summary`, `returns` (total com o "Outros"), `city_delivery_time`.
  Sem período na pergunta, o padrão do portal (30 dias). Sugestões: as seis menos o intent respondido.
  **Cidades:** `ContractorAssistantCityPort` implementada já na T4.2 (o brief pediu; o plano a punha na T4.3): `createContractorAssistantCityCache` (5 min por empresa + conta + recorte inteiro, teto de 1000 entradas)
  sobre `listContractorScopeCities` (destinatários do recorte por `withContractorScope` + `withRecipient`, a grafia mais frequente primeiro). O cache guarda as cidades **já normalizadas** (`AssistantCity.tokens`,
  campo opcional novo que o extrator usa quando vem — mudança de uma linha no motor) e junta grafias que normalizam igual ("São Paulo"/"Sao Paulo") para não virar `ambiguous_city`. A cidade casa com o endereço
  por uma chave sem acento, caixa nem pontuação: `translate` no SQL (o banco não tem `unaccent`) e NFD no TypeScript (`contractor-assistant-city.support.ts`), com os literais inlinados para o `GROUP BY`.
  **Decisões do dono conferidas no motor (nenhuma divergência):** "oi", "obrigado", "tudo bem" sozinhos → `help`; "problema" sozinho → fila (`no_intent`); "o que chegou hoje" → fila; semana de segunda a domingo (já no contrato);
  nota de outro cliente = nota inexistente. Frases novas no contrato do motor: "tudo bem" (help) e "problema" (no_intent).
  Contrato novo `assistant-responder.contract.ts` (17, no agregador `contractor-portal.contract.test.ts`). Integração nova `contractor-portal-assistant.integration.ts` (10, no `test:integration` do `package.json`): nota de 2024
  achada atrás de 101 mais novas (e ausente da lista de 100 do portal), zeros à esquerda e série, mesmo número em 6 séries → 5 da mais recente, **nota do vizinho responde igual (`toEqual` do payload inteiro) à nota
  inexistente** nos três intents de nota e pela chave, canhoto e ocorrência da nota, cidades só do recorte (Manaus do vizinho fora), "a caminho para Campinas" 10 + "ver todas", "chega hoje" só as 3 de previsão no dia,
  2 atrasadas, tempo por cidade juntando "São José do Rio Preto" e "SAO JOSE DO RIO PRETO", devoluções e resumo de novembro, e de ponta a ponta pelo `createAskContractorAssistant` (texto → nota antiga; cidade com outra
  grafia; "previsão para Manaus" → `missing_city`). Fixture `contractor-portal-world` ganhou `estimatedArrivalAt`, `number` e `series` opcionais.
  Gates: `bunx tsc --noEmit` ok · `bun run lint` ok · prettier ok · contratos da API 16656 pass / 1 fail (o `cargo-preview-workbook-dos`, conhecido) · contrato novo 17 pass · integração nova 10 pass; `test:integration` inteiro 2292 pass / 50 fail, todos em 13 arquivos que não importam o portal (`holiday-provider-settings`, `company-user-fleet-link`, `contractor-mail-settings-repository` etc.) — **anteriores**: três deles rodados num worktree limpo de `origin/staging` (58f8c1a4e) dão os mesmos 17 pass / 4 fail.
  **Mutações vistas vermelhas (32):** etapa fixa (1), recorte copiado em vez da mesma referência (1), canhoto sem nota vira lista vazia (1), miniatura sempre falsa (1), decidida invertida (1), ocorrência da nota sempre
  não encontrada (1, integração), ocorrência e comprovante de outra nota do mesmo número no cartão (1 e 1), período padrão errado (2), "ver todas" sem a cidade (2), "hoje" sem corte de previsão (1), devolvidas sem o
  "Outros" (1), cidade sem entrega vira 1 (1), sugestões repetem o intent (1), cache vale no instante de expirar (1), cache sem a conta (1), sem o recorte (1), sem juntar grafias (1), sem tokens (1); na integração:
  teto da busca ignorado (1), busca da mais antiga (1), série ignorada (1), sem zeros à esquerda (1), **recorte fora do documento no `readDeliveryRows` (1)**, cidade sem tirar acento (1), lista sem filtro de cidade (1),
  lista sem corte de previsão (1), cidades pela grafia menos frequente (2), horas sem filtrar a cidade (1), ocorrências sem o filtro de nota (1); no motor: "tudo bem" fora da ajuda (2), "problema" vira ocorrência (2).
  Duas sobreviveram na primeira rodada e viraram teste: "sem zeros à esquerda" (a massa não tinha número gravado com zeros — nota `000777` acrescentada) e "ocorrência/comprovante de outra nota" (o contrato só tinha
  uma nota — caso de duas séries acrescentado). Mutante equivalente: o extrator ignorar `tokens` (mesmo resultado, só custo).
- T4.3 (03/12/2026): tabela `contractor_assistant_questions` (migration aditiva `20261203202840`, entra no `prune-source.sql` como `empty`), caso de uso `ask-contractor-assistant` (guarda de recurso 404, deduplicação de 24 h, gravação do rascunho, log só com `reason`/`hint`/intent), rotas do portal
  (`POST/GET /client/me/assistant/questions`, `POST .../:id/read`, limite 30/300 s no Postgres). Contratos: corpo fechado, 429 com `Retry-After`, 404 desligado, tenant/dono, sugestão sem fila, CA09 (texto ausente do log em respondida, fila, repetida, recusada e falha). Integração contra Postgres (8 pass).
  Gates: `tsc --noEmit` ok · eslint ok · prettier ok · contratos da API 16690 pass / 1 fail (`cargo-preview-workbook-dos`, conhecido) · `db:test` (migration + rollback) 312 pass com `DRIZZLE_TEST_DATABASE_URL` do `.env.test` (o `make migration-test` recusa pelo Bun local 1.4.5 ≠ 1.3.14).
- T4.4 (03/12/2026): permissão `portal-questions.answer` (só `company-admin`, concedível por grupo; catálogo, matriz de papéis e grupos do painel), rotas da equipe em
  `/contractor-portal/assistant-questions` (lista paginada com total/busca/status/período, `grouped=true`, `export` até 5000 com aviso de corte, `:id/answer`, `automations` e `dismissals` em massa com resumo por item),
  `409 PORTAL_QUESTION_ALREADY_HANDLED`, auditoria com ator e alvo sem texto. Responder é `UPDATE ... WHERE status='pending'` (a segunda pessoa recebe 409); empresa só do contexto. O gancho `notifyAnswered` fica
  pronto para a T4.5. Contratos: 403 sem a permissão nas 5 rotas, query/corpo fechados (empresa na query = 400), 409/404, resumo por item, teto do export, log sem texto. Integração (5 pass): empresa alheia não lista,
  não responde e não entra em massa; auditoria sem texto.
  Gates: `tsc --noEmit` ok · eslint ok · prettier ok · contratos da API 16717 pass / 1 fail (`cargo-preview-workbook-dos`, conhecido) · integração nova 5 pass.
  **Mutação vista vermelha:** tirar o filtro de empresa de `pendingQuestion` derruba 2 testes da integração (responder e em massa).
- T4.5 (03/12/2026): **caminho de envio conferido: é fila persistente** (§18). O aviso usa `notifications.useCases.sendNotification` (trilho `notification.v1`: a API grava no outbox, o worker entrega com nova tentativa),
  o mesmo do `contractor-portal-notifier.gateway.ts`, com `dedupeKey` `assistant-answered:<questionId>` (responder de novo nunca avisa de novo) e payload só com o id da pergunta. Falha do envio é só log com o nome do erro.
  **Desvio da tarefa (decisão):** em vez de `assistant-answered.html` + script de publicação, o texto de partida entrou no **catálogo de notificações** (`trip.contractor-assistant-answered`, só e-mail, sem variável): o seed grava o modelo
  no módulo de notificação na subida (só cria o que não existe) e ele é editável em Notificações, dentro do modelo padrão de envio (spec 274). O visual continua morando no módulo, nada de layout em código, e **não há gravação
  manual de dados em staging/produção a aprovar**. Como o aviso não tem variável, não há entrada nova no catálogo de variáveis do editor. Se o dono quiser HTML próprio, é o `.html` + família nova no publicador (spec 272): fica como decisão dele.
  Contratos (3): payload e chave, falha engolida com log só do nome do erro, texto de partida sem variável/corpo. Gates: `tsc` ok · eslint ok · prettier ok · contratos da API 16721 pass / 1 fail (`cargo-preview-workbook-dos`, conhecido).
  **Mutação vista vermelha:** `dedupeKey` por usuário em vez de por pergunta derruba o contrato do envio.
- T4.5-b (03/12/2026, decisão (1) do dono): o e-mail "pergunta respondida" ganhou **modelo HTML versionado** (`email-templates.md`), substituindo o texto de partida só-catálogo do desvio da T4.5. Arquivo
  `apps/api-transportada/src/contractor-portal/contractor-assistant-mail-templates/assistant-answered.html` (assunto em `<!-- subject: … -->`, tabelas e estilos inline, área `<!-- mensagem -->`), chave do aviso
  `trip.contractor-assistant-answered`, régua própria (`contractor-assistant-answered-mail-template.policy.ts`): lista fechada **só `linkMinhasPerguntas`** (endereço do portal, `CONTRACTOR_PORTAL_URL`); nenhuma variável
  para a pergunta nem para a resposta (a resposta nunca vai no e-mail, só o aviso e o endereço). Publicador: família nova no mesmo script idempotente (`readContractorAssistantMailTemplateFile`, `create`/`same`/`differs`);
  o `Dockerfile` da API copia a pasta nova. Catálogo ajustado só no necessário: `placeholders: ['linkMinhasPerguntas']` e a linha com o endereço no texto de partida (contrato do catálogo exige marcadores = declarados);
  o aviso passou a levar `payload.linkMinhasPerguntas` (vazio sem a variável de ambiente).
  **Achado que mudou o desenho:** o renderizador padrão do módulo de notificação escapa o corpo inteiro (tags do modelo incluídas) e gera `<br>`; um modelo HTML publicado por chave de aviso sairia como texto escapado. Pela regra 3
  do `email-templates.md` o produto injeta o próprio renderizador: `html-email-template.renderer.ts` (API e worker, cópias por não haver `packages/`) escapa **só os valores** (`interpolateEmailHtml`), valida com
  `findUnsafeEmailHtml` e gera o `text/plain` por `htmlToPlainText`; corpo sem tag, HTML inseguro e canal que não é e-mail seguem o renderizador padrão (nada muda para os avisos de texto). O envio do worker já deixava passar
  intacto o e-mail em HTML (`withStandardEmailLayout`). **Limite:** o SDK recusa variável dentro de tag (`placeholder_in_tag`), então o endereço entra como **texto** ("Endereço do portal: …"), não como botão; botão pediria
  variável de HTML do sistema no renderizador do worker (fora desta decisão).
  **Comando de publicação (NÃO executado; mudança de dados, pede aprovação):** `railway ssh` no serviço `api` do ambiente e `bun run apps/api-transportada/scripts/occurrence-mail-templates-publish.ts --company <uuid>` (plano, nada
  gravado) e depois o mesmo com `--confirm` (grava só os `create`; o modelo já existente no módulo, inclusive o texto de partida do seed, é `differs` e só muda com `--overwrite trip.contractor-assistant-answered`).
  Enquanto não for publicado, vale o texto de partida do seed (texto puro no modelo padrão de envio).
  Contratos novos: `assistant-answered-mail-template.contract.ts` (7: arquivo/assunto/régua/publicador `create`, lista fechada sem pergunta ou resposta, HTML de e-mail sem script/evento/iframe/form/flex/grid, renderização com valor
  escapado, inseguro/texto/outro canal no padrão) no agregador do portal; `assistant-answered-notifier.contract.ts` ajustado (payload com o endereço, sem endereço, marcadores do texto de partida); worker
  `html-email-template-renderer.contract.ts` (2). Gates: API `tsc` ok · eslint ok · prettier ok · contratos da API 16725 pass / 0 fail · worker `tsc` ok · eslint ok · `notification.contract.test.ts` 35 pass.
  **Mutações vistas vermelhas:** `resposta` acrescentada à lista fechada derruba 2 contratos; corpo escapado em vez de `interpolateEmailHtml` derruba o contrato de renderização.
- Decisão (2) do dono (03/12/2026): o **extrator do bot da 348 fica como está** (só a base `foldAssistantText` é comum, T4.7); a unificação com o extrator do assistente (que daria ao bot a tolerância a erro de digitação) fica **adiada**,
  sem mudança de comportamento do bot.
- T4.6 (03/12/2026): **painel e portal.** Painel (`apps/frontend-transportada`, módulo `portal-questions`): página "Perguntas do portal" em `/perguntas-do-portal`, permissão própria `portal-questions.answer` (item do menu só com ela), zebrada, busca primeiro, filtros, total, paginação no servidor, CSV e Excel "todos do filtro"/"só esta página", visão agrupada, resposta em diálogo e ações em massa (lotes de 100, resumo do que falhou); consome as rotas da T4.3. Portal (`apps/frontend-client`, módulo `assistant`): botão no cabeçalho com selo de respostas novas, folha (tela cheia no celular, painel lateral no computador, Esc fecha), sugestões, cartões por `type` com "abrir nota" (chave de acesso, pela navegação da T1.2), "ver todas" abre a lista já filtrada (`initialStatus`/`initialSearch`) e "Minhas perguntas" zebrada que marca a resposta como lida ao abrir. Só monta com `features.assistantEnabled`; nenhuma rota nova (usa `/client/me/assistant/questions`, escopo do próprio usuário). Sem modelo de IA pago.
  Cartão de tipo desconhecido ou malformado é descartado na validação, em vez de quebrar a folha.
  **Gates:** painel `bun run test` 1502 pass / 0 fail (21 testes novos), portal `bun run test` 265 pass / 0 fail (12 novos), `tsc --noEmit` e `eslint` limpos nas duas apps, `vite build` do portal ok, prettier ok. O `icon.tsx` do portal é cópia idêntica do painel (contrato de design system).
  **Mutações vistas vermelhas (portal):** ignorar `answerReadAt` na contagem de novas (1 vermelho); `true` no lugar de `assistantEnabled` em `main.tsx` (1); cartão desconhecido repassado sem validar (1); `see_all` sempre com `status: 'late'` (1).
  **Pendente de verificação visual:** não abri a folha no navegador (1366/768/375); a medição de sobreposição e alvo de toque da regra do revisor de telas fica para o revisor.
- T4.7 (03/12/2026): **entrega parcial, com desvio justificado.** O bot passa a usar a base de normalização comum (`foldAssistantText`, minúsculas + sem acento + espaços simples, exportada do normalizador do assistente);
  `normalizeContractorWhatsAppText` virou uma chamada dela, byte a byte igual ao anterior. **O extrator NÃO foi trocado:** as regras do bot são conservadoras de propósito (número solto só com palavra de pergunta, ajuda por palavra
  exata, chave só com 44 dígitos colados) e as do assistente são mais largas (tolerância a erro de digitação, intents); trocar mudaria o comportamento, e o aceite da tarefa é "sem mudar comportamento". Contratos do bot
  (`whatsapp-query.contract.ts`) verdes **sem edição de expectativa**; contrato novo de paridade (4 frases). Gates: `tsc` ok · prettier ok · contratos da API 16725 pass / 1 fail (`cargo-preview-workbook-dos`, conhecido).
  Decisão pendente do dono, se quiser unificar o extrator: aceitar que o bot ganhe a tolerância do assistente (mudança de comportamento, com contrato novo).
- T4.8 (03/12/2026): rotina diária `contractor-assistant-question.purge` no worker (lotes de 500, teto de 100 lotes, `FOR UPDATE SKIP LOCKED`; só `status <> 'pending'` com `handled_at` anterior a 180 dias; log só com contagens). A trava
  consultiva é a do relógio de rotinas (uma execução aberta por job). Migration aditiva `20261203212442` (CHECK de `job` nas duas tabelas + linha do relógio **ligada** — decisão de retenção é do dono; o assistente segue desligado por empresa), rollback manual e entrada
  no encadeamento de rollback do teste de migration. Catálogo de rotinas atualizado nos quatro lugares (API, cron, worker, painel) e nos três contratos.
  Gates: `tsc` (worker e API) ok · eslint ok · prettier ok · worker `bun run test` 3337 pass / 5 fail (todos `canhoto-read`/decoder, conhecidos com o Bun 1.4.5) · contrato 3 pass · integração 1 pass contra Postgres (banco `transportada_worker_integration` migrado) ·
  `database-migration.contract` 273 pass (migration + rollback + reaplicação) · catálogos API/cron/worker verdes.
  **Mutação vista vermelha:** o expurgo por `created_at` em vez de `handled_at` (apagaria a pendente velha) derruba a integração.
- T4.9:

## Fase 6 — Pedidos do dono de 03/12/2026

- T6.1 (03/12/2026): faixa de homologação de largura total, `position: sticky; top: 0`, fora do contêiner (o texto segue alinhado ao contêiner por `padding-inline`), fundo opaco (cobre misturado ao `--color-asphalt`, para não
  transparecer o conteúdo que rola) e `overflow-wrap: anywhere` para quebrar no celular — nas três apps (portal, painel, motorista). No painel a faixa passou a ser o **primeiro elemento do `ApplicationShell`**, acima da barra lateral, e o
  componente publica a altura real (ResizeObserver) em `--environment-banner-height`, que empurra a barra lateral (fixa/sticky). Contratos: CSS da faixa nas três apps, primeiro elemento da raiz, altura publicada.
  Gates: `tsc` ok nas três · eslint ok (portal, motorista; painel ver abaixo) · testes portal 238 / motorista 2411 / painel 9107+1502, 0 falha. **Mutação vista vermelha:** `position: static` na faixa do portal derruba o contrato.
  Não medido por JS em 1366/768/375: a revisão de telas é a T6.9, por agente separado.
- T6.2 (03/12/2026): zebra por token (`--zebra-row-background`, cinza da paleta a 7 %) no CSS base do portal: `ui-table` (menos a `data-table`, que já alternava só as linhas de dado e ganhou o mesmo token), lista de ocorrências por tipo, cartões de
  tempo por etapa e linhas do relatório. Contrato: o token é da paleta, cada seletor alterna o tom, e **toda `<table>` do portal usa a classe base `ui-table`** (tabela nova sem a classe reprova). No painel, "PDFs do portal" (`businessCalendar.module.css`
  `.table`) já alternava o tom por `nth-child(even)` (medido no código); a fila de perguntas do painel segue esse mesmo molde quando a T4.6 a criar.
  Gates: `tsc` ok · eslint ok · testes do portal 245 pass / 0 fail. **Mutação vista vermelha:** trocar `even` por `odd` na regra da `ui-table` derruba o contrato.
  Não medido em tema claro por JS: a revisão de telas (T6.9) mede o contraste AA nos dois temas.
- T6.3 (03/12/2026): ícone por status (barracão, caixa, empilhadeira, veículo, alerta, check, seta), veículo por categoria vinda da API, pino redondo que contém o ícone (36 px desktop, 44 px celular/toque), contador de grupo que abre a lista das notas. API: `vehicleCategory` em cada nota (`resolveContractorVehicleCategory`,
  join com `fleet_vehicles` pelo `trips.vehicle_id`; cavalo com carreta → `semitrailer`); a placa não é selecionada e um contrato de fonte proíbe `fleetVehicles.plate` e afins na consulta. Mapeamento e decisões em plan.md § B3. Contratos novos: API `vehicle-category.contract` (16 casos) + chave `vehicleCategory` na lista fechada da rota + integração
  (categoria, carreta, sem viagem e placa ausente do JSON); portal `map-icons.contract` (um ícone por status, categoria→ícone, fallback, reduced-motion, tamanhos, agrupamento, escopo negativo: placa nunca copiada).
  Gates: `tsc` ok (API e portal) · eslint ok (API e portal) · prettier ok · API `contractor-portal.contract.test` 467 pass / 0 fail · integração `contractor-portal.integration` 7 pass contra Postgres · portal `bun run test` 283 pass / 0 fail.
  **Mutações vistas vermelhas:** ignorar a carreta na política (`hasTrailer && false`) derruba o caso `tractor_unit` com carreta; tirar `.street-map__vehicle` do bloco `prefers-reduced-motion` derruba o contrato de animação.
  Não medido em 1366/768/375 por JS (T6.9, revisor separado). A grade de fallback agrupa mas não anima o veículo.
- T6.4 (03/12/2026): rota numerada por ordem relativa. API: `GET /client/me/delivery-routes` (política `buildContractorDeliveryRoutes`, consulta `listContractorDeliveryRoutes` com `selectDistinct`, recorte de participante + `taxIds` + empresa em toda junção, só viagens `dispatched`/`in_transit`, schema fechado). A posição real (`trip_stops.sequence`) só ordena e é descartada; a resposta não tem `position`, id de parada/viagem nem placa.
  Portal: `toDeliveryRoutes` (cópia campo a campo), `buildMapRouteLayer` (pino numerado, próxima destacada com o veículo, linha reta só entre as paradas dele), pino numerado/linha no mapa de ruas e na grade, legenda. Veículo na próxima parada (sem posição ao vivo na lista — plan.md § B4).
  Contratos: API `delivery-route.contract` (10: numeração relativa 2/5/9 → 1/2/3, entregue/devolvida/aberta, próxima, categoria, payload fechado, 403, 500 com excedente, recorte só por vínculo, fonte da consulta) + tenant-safety estendido à consulta nova + **integração** com a parada do vizinho entre as dele (numeração 1,2; a coordenada do vizinho ausente do JSON); portal `route-order.contract` (13).
  Gates: `tsc` ok (API e portal) · eslint ok (API e portal) · prettier ok · API suíte de contrato inteira 16765 pass / 1 fail (`cargo-preview-workbook-dos`, tempo sob carga; sozinho 427 pass / 0 fail) · integração `contractor-portal.integration` 8 pass contra Postgres · portal `bun run test` 296 pass / 0 fail.
  **Mutações vistas vermelhas:** tirar o filtro `taxIds` da consulta derruba a integração (a parada do vizinho aparece) e o contrato de fonte; `routeOrder: stop.order + 1` derruba o contrato do portal.
  Não medido por JS em 1366/768/375 nem em tema claro (T6.9, revisor separado).
- T6.5 (03/12/2026): `AutoRefreshBar` reutilizável (`useAutoRefresh` + funções puras em `autoRefresh.service.ts`) no Resumo e nas Entregas do portal. Padrão 60 s, piso 30 s; contagem "Atualiza em 0:45" com `aria-live="off"`, botão rotulado "Atualizar agora",
  "Atualizado às HH:MM" (24 h). Só invalida `DELIVERIES_KEY` (resumo, páginas e quebras do período): sem recarregar a página, filtro, rolagem e linha aberta ficam. Pausa com aba escondida (`visibilitychange`; ao voltar atualiza se o prazo passou), com
  detalhe aberto e enquanto a busca ainda não foi aplicada. Em 429 o intervalo dobra até 480 s e a tela diz "Atualização automática pausada por alguns minutos". **Volume:** as rotas do resumo, da lista e das quebras do portal não têm `rateLimit` por rota
  (só as de ocorrência, assistente e PDF têm); a 60 s cada usuário gera poucas consultas por minuto, e vários usuários da mesma contratante só somam isso — intervalo mantido, nenhum teto mexido.
  Gates: `tsc` ok · eslint ok · portal 252 pass / 0 fail. **Mutação vista vermelha:** `currentSeconds * 1` no backoff derruba o contrato do 429. Contagem/pausa testadas pela função pura (sem DOM no portal); a ligação nas telas por contrato de fonte.
- T6.6 (03/12/2026): "Mostrar Coletas no portal" por contratante. Migration `20261203224142_contractor_portal_pickups` (aditiva: `contractors.show_pickups_in_portal boolean not null default true` + backfill `false` para quem nunca teve `pickup_requests`, `true` para quem já teve), com `rollback.sql`, snapshot e asserção na cadeia de rollback (`contractor-assistant-question-purge-job-rollback` chama a nova primeiro). API: `resolvePickupScope`/`readPickupsEnabled` no repositório do portal, política `resolveContractorPickupScope`/`canContractorUsePickups`, erro **403 `CONTRACTOR_PICKUPS_NOT_ENABLED`** nas três rotas de coletas do portal (listar, pedir, cancelar) antes de ler ou gravar; `portal-features.pickupsEnabled` (algum cliente do recorte ligado; admin sem vínculo considera todos); `PUT /contractors/:id/portal-pickups` (`users.manage`, corpo estrito, auditoria `contractor.portal-pickups.changed` com antes/depois na mesma transação, mesmo valor não audita). Portal: a aba Coletas segue `pickupsEnabled` (`computeHiddenPortalTabs`); o portal deixou de chamar a lista de coletas só para decidir a aba (daria 403 em conta desligada) e a regra antiga "some se a lista veio vazia" foi trocada pela chave (senão contratante nova, com padrão ligado, nunca veria a aba para fazer o primeiro pedido). Painel: caixa "Mostrar Coletas no portal" na seção Acesso ao portal da ficha, com texto de ligado/desligado em pt-BR e en; a validação da resposta aceita `showPickupsInPortal` booleano opcional (lista, ficha e resumo).
  Contratos: API `contractor-portal/pickups-visibility.contract` (10: só o ligado entra no recorte, desligar um não afeta o outro, 403 com código estável nas três rotas sem tocar no repositório, sem vínculo segue `CONTRACTOR_NOT_BOUND`, `portal-features` com conta mista e só desligados); `delivery-clients-http/contractor.contract` (+4: leitura publica a chave, PUT com `users.manage` leva o `correlationId`, `settings.manage` não basta nem pelo PATCH, corpo estrito); `companies/contractor-portal-settings.contract` (cinco valores); migration `contractor-portal-pickups.static.contract` (2) e **asserção com backfill** em `database-migration.integration` (contratante sem coleta → `false`, com coleta → `true`, cadastro novo → `true`, rollback tira a coluna e a linha do diário, chamar de novo não faz nada, migration reaplica); integração `contractor-portal-pickups.integration` (4: auditoria antes/depois, outra empresa não altera, recorte misto/só desligado/desligar um não afeta o outro, admin sem vínculo). Portal `pickup-requests/pickups-tab.contract` (6: aba aparece ligada mesmo sem pedido, some desligada, some sem leitura das chaves, não mexe nas outras abas, resposta malformada vale desligado, main não consulta a lista); painel `contractor-portal-access.contract` (+3) e `contractor-contacts-response.contract` (+1).
  Gates: `tsc` ok (API, portal, painel) · eslint ok (API, portal) · prettier ok · API `bun run test` 16773 pass / 0 fail / 35 skip · migration (`database-migration.contract.test` com Postgres descartável) 275 pass / 0 fail · integração `contractor-portal-pickups` + `-settings` + `contractor-portal` 18 pass / 0 fail · portal `bun run test` 302 pass / 0 fail · painel `bun run test` 1502 pass / 0 fail.
  **Mutações vistas vermelhas:** trocar `NOT EXISTS` por `EXISTS` no backfill derruba o contrato estático e a asserção de `database-migration.integration` (`Expected: true / Received: false`); trocar o filtro `pickupsEnabled` do recorte por `[...bindings]` derruba 9 contratos (recorte, 403 nas três rotas, admin misto, `portal-features` só desligados); trocar a condição da aba por `false` derruba 3 contratos do portal.
  **Ação após o deploy (nada foi escrito em staging nem produção):** a migration já desliga sozinha quem nunca teve coleta. Para desligar a chave da contratante real que não usa coletas e que já tem pedido antigo: painel → Contratantes → ficha da contratante → seção "Acesso ao portal" → desmarcar "Mostrar Coletas no portal" (exige `users.manage`; fica na auditoria como `contractor.portal-pickups.changed`). Não medido em 1366/768/375 por JS (T6.9, revisor separado).
- T6.7 (03/12/2026): tempo médio por etapa da ocorrência, por tipo. API: `GET /client/me/delivery-breakdowns/occurrence-stages` (`parseContractorPeriod`, `deliveries.track`, schema `strictObject`, `no-store`), consulta `summarizeContractorOccurrenceStages` com **uma passada no banco**: subselect por ocorrência (aberta = `trip_document_occurrences.created_at`; primeira resposta = `min(created_at)` das mensagens `outbound` e `automatic = false` da conversa `contractor` da ocorrência; decidida = `trip_occurrence_cases.decided_at`; resolvida = primeira `resolved` por `seq`, nunca `created_at`) e agrupamento por tipo com `avg`/`count`. Etapa sem as duas pontas (ou invertida) fica nula e não entra na amostra; etapa com 0 amostras e tipo sem etapa não saem. Escopo: `buildScopeCondition` da 164 (nota do contratante, da viagem ou da chegada) + empresa + período por `created_at`, o mesmo do bloco de ocorrências do resumo. A conversa do motorista é interna e não conta como resposta (decisão registrada no código). Tempo em minutos inteiros; o portal formata com o `formatDuration` único do relatório ("3 min", "1 d 21 h"). Portal: seção `TimingSection` no Resumo (tabela zebrada do `BreakdownTable`, uma linha por tipo e etapa, planilha CSV com escape de fórmula, nota sobre reabertura).
  **Volume/índices (sem migration):** `occurrence_conversations_occurrence_participant_unique` (empresa, tipo, ocorrência, participante) e `occurrence_conversation_messages_conversation_created_idx` servem a primeira resposta; `trip_occurrence_resolution_events_document_latest_idx` (empresa, ocorrência) serve a resolvida; `trip_occurrence_cases_occurrence_unique` serve a junção da tratativa. Sem N+1: uma consulta por chamada.
  Contratos: API `delivery-timing-routes.contract` (5: payload fechado e sem documento, 400 de período, 403, 500 com excedente ou minuto fracionado, recorte só por vínculo) + tenant-safety estendido; **integração** `contractor-portal-timing` (2 contra Postgres: média por tipo com 1/1/2 amostras, aviso automático e resposta tardia ignorados, primeira resolução por `seq` com `created_at` mais tarde, conversa do motorista fora, tipo sem etapa omitido, ocorrência de outro período fora, **ocorrência do contratante vizinho no mesmo tipo fora da média**); portal `delivery-timing.contract` (formatação, etapa sem dado vazia, CSV, formatador único).
  Gates: `tsc` ok (API e portal) · eslint ok (API e portal) · prettier ok · API `bun run test` 16792 pass / 0 fail / 26 skip · integração timing 2 pass / 0 fail contra Postgres descartável · portal `bun run test` 306 pass / 0 fail.
  **Mutações vistas vermelhas:** tirar `m.automatic = false` (primeira resposta vira 1 min), ordenar a resolução por `created_at` (média vira 1455), tirar o filtro de escopo (a ocorrência do vizinho entra e a decisão passa a 2 amostras) e tirar o filtro do participante `contractor` derrubam a integração; no portal, trocar `durationText` por minutos crus e mudar o texto derrubam o contrato.
  Não medido por JS em 1366/768/375 (T6.9, revisor separado).
- T6.8 (03/12/2026): "Tempo no cliente". API: `GET /client/me/delivery-breakdowns/recipient-dwell` (mesmo molde da T6.7), consulta `summarizeContractorRecipientDwell` sobre a base única `withContractorScope` + `withRecipient`: por nota, duas laterais sobre `trip_stop_events` (a última baixa `delivered` da nota e a última chegada `arrived` da parada que **não passa da baixa**), as duas no momento `deliveredMomentSql` (`occurred_at` corrigido). Agregação no banco: `avg`, `percentile_cont(0.5)`, contagem e contagem acima de 60 min, agrupado pelo documento do destinatário (que nunca sai: só o nome), ordenado da maior mediana à menor, teto de 50 linhas + `recipientTotal`. Fora: par sem chegada, sem baixa ou com baixa antes da chegada (a lateral não acha chegada anterior); par com `recordedTogether` (chegada ou baixa) fora da conta e contado em `recordedTogether`. Portal: seção "Tempo no cliente" (zebrada, CSV) com a nota "N registradas juntas, fora da conta" quando > 0 e "Mostrando os 50 mais lentos de N" quando corta; duração pelo **mesmo** `formatDuration` da T6.7.
  **Volume/índices (sem migration):** as laterais usam `trip_stop_events_company_stop_created_at_idx` (empresa, parada, `created_at`) e filtram `kind` e nota nas poucas linhas da parada; sem N+1 (duas consultas por chamada, ambas agregadas).
  Contratos: API `delivery-timing-routes.contract` (+ dwell: payload fechado, 400, 403, 500 com `taxId` excedente, recorte só por vínculo) + tenant-safety (dwell passa por `withContractorScope`); **integração** `contractor-portal-timing` (+3 contra Postgres: Aurora média 75/mediana 75/1 acima de 1 h/2 entregas, Sol 10 min, ordem do mais lento ao mais rápido, `recipientTotal` 2, `recordedTogether` 1, cliente sem chegada/sem baixa/baixa antes da chegada ausente, **destinatário do contratante vizinho (500 min) e documentos ausentes do JSON**); portal `delivery-timing.contract` (+2: duração, nota das registradas juntas e do corte).
  Gates: `tsc` ok (API e portal) · eslint ok (API e portal) · prettier ok · API `bun run test` 16793 pass / 0 fail / 26 skip · integração timing + breakdowns 11 pass / 0 fail contra Postgres descartável · portal `bun run test` 308 pass / 0 fail.
  **Mutações vistas vermelhas:** tirar `not together` (a baixa junto entra com 0 min) derruba a integração; tirar o limite `<= baixa` da lateral da chegada (permanência negativa) derruba 2 testes; no portal, perder o texto "registradas juntas, fora da conta" ou trocar a duração por minutos crus derruba o contrato.
  Não medido por JS em 1366/768/375 (T6.9, revisor separado).
- T6.10 (03/12/2026): RF-X3, aba aberta do portal recarrega sozinha em versão nova. **Causa medida no build:** com `registerType: 'autoUpdate'` o `dist/sw.js` do portal saía **sem** `skipWaiting` incondicional e **sem** `clientsClaim` (só o `skipWaiting` por mensagem), então a versão nova ficava esperando; e a página nunca chamava `registerSW`: só o `registerSW.js` injetado registrava, sem `update()` periódico e sem recarga. Correção em `apps/frontend-client`: `workbox.skipWaiting/clientsClaim: true` (o `sw.js` novo traz `self.skipWaiting(),e.clientsClaim()`), `injectRegister: false`, `registerSW({ immediate: true })` em `main.tsx` (com `autoUpdate` o módulo do plugin recarrega **uma vez** no `activated` de versão nova, o equivalente ao `controllerchange`), `scheduleUpdateChecks` **copiado por valor do painel** (`appUpdate.service.ts`; intervalo 60 s, o do contador, e volta da aba visível, só com rede) e `workbox-window` 7.4.1 (mesma versão do painel, exigida pelo módulo virtual; `bun.lock` atualizado). O servidor já serve `index.html` com `no-cache` e só `/assets/` imutável (contrato trava isso). Aba e período do `PortalApp` voltam por `sessionStorage` (`portalSession.service.ts`, validado, falha de gravação não derruba a tela); filtro de situação e busca dentro da lista são estado da página e voltam ao padrão (desvio registrado). O painel e o motorista **não** têm recarga automática (só aviso "Recarregar", por escolha: formulário longo); o portal difere de propósito e copia só o agendamento.
  Contrato `test/shared/app-update.contract.ts` (15): configuração do SW (autoUpdate, injectRegister, skipWaiting, clientsClaim, sem `prompt`), cache do servidor, `main.tsx` (registerSW, immediate, scheduleUpdateChecks, sem onNeedRefresh/onNeedReload), o módulo do plugin recarrega uma vez no `activated`, intervalo 60 s, agendamento (intervalo, volta da aba, offline, oculta, falha não sobe), **paridade da função com o painel**, sessão (ida e volta, 5 entradas inválidas, storage que falha).
  Gates: `tsc` ok · eslint ok · prettier ok (código e specs) · `bun run test` 323 pass / 0 fail · `bun run build` ok (sw.js conferido).
  **Mutações vistas vermelhas:** sem a implementação (antes) o contrato falhava em 2; `skipWaiting: false` derruba a configuração; trocar `.catch` por `.then` no agendamento derruba "falha não sobe" e a paridade com o painel.
  **Pendente (não verificável localmente):** conferir em staging após o deploy que a aba aberta troca de bundle sozinha (a aba já aberta com o SW antigo só aprende na próxima abertura; depois dela vale sempre) e a tela de revisão T6.9.
- T6.9 (03/12/2026): revisão de telas independente do portal em staging (build `index-PitefYL1` e posteriores), medida por JS em 1366, 1150, 768 e 375 px. **Medidas do revisor (antes da correção) e correção:**

  | Largura         | Tela                  | Medida (antes)                                                                                                                      | Correção                                                                                                                                                                                                                                                                                                                      |
  | --------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | 375             | Resumo                | `scrollWidth` 233 px acima de `clientWidth`; `.occurrence-type` em grade `169px 0 334px`; `.panel` com right 368 para janela de 360 | `.occurrence-type` é uma coluna `minmax(0,1fr)` por padrão (3 colunas só de 640 px) e o texto quebra; `.report-grid` passou de `minmax(22rem,1fr)` (352 px, maior que a coluna de 343 px) para `minmax(min(22rem,100%),1fr)`                                                                                                  |
  | 768 e 375       | todas                 | 4 px de excesso por balão `_bubble_*` fechado fora da janela (right 757 > 753; 388 no celular)                                      | balão fechado é `display: none` (sai do layout) e abre com `display: block`                                                                                                                                                                                                                                                   |
  | 375             | Entregas              | lista ainda tabela (`ui-table data-table`, 493 px, em rolagem horizontal)                                                           | `ui-table--cards`: abaixo de 768 px cada linha é um cartão (rótulo/valor, pílula de situação, andamento, previsão, botão "Ver" de largura cheia), zebra pela linha, detalhe encaixado no cartão; vale também para Clientes atendidos e para as tabelas de relatório (`BreakdownTable`); `Meu perfil` já empilhava o documento |
  | 375             | cabeçalho e paginação | "Usar tema claro" 43x38, "Sair" 54x38, "Meu perfil", paginação ~80x38                                                               | `--control-height-compact` sobe para o token de alvo de toque (44 px) e o botão pequeno tem largura mínima de 44 px; a altura compacta e a largura natural voltam em 640 px (`min-width`)                                                                                                                                     |
  | 375 a 1366      | cabeçalho             | folga de exatamente 4 px entre tema, perfil e sair, e entre abas                                                                    | `gap` passou a 8 px (`--space-2`) nas ações da conta e nas abas                                                                                                                                                                                                                                                               |
  | 1366, 1150, 375 | Mapa geral            | pinos a 20-40 px se tapavam (folga de -24 a -43 px; pior no celular)                                                                | agrupamento por distância **na tela**, no zoom atual (`mapPixelClusters.service.ts`): raio = pino + 8 px (44 px no desktop, 52 px no celular, onde o pino tem 44 px); refeito a cada `zoomend`/`resize`                                                                                                                       |

  **Mapa, decisões.** (a) O mapa de ruas recebe as notas soltas e agrupa sozinho; a grade de fallback segue com `groupMarkers` (coordenada). (b) Algoritmo guloso por semente ordenada por id: o pino do grupo fica na posição da semente e nenhuma semente é absorvida por outra, então **dois pinos comuns quaisquer ficam a mais de um raio** (contrato com 400 pontos). (c) Clique em grupo aproxima o mapa até separar as notas (`fitBounds`, zoom máximo 18); no mesmo ponto (menos de ~1 m) ou a partir do zoom 17 abre a lista "N notas nesta região" (a mesma lista de antes, agora com o título do grupo). (d) Teclado e dica: o pino segue sendo `button` com `aria-label` e `title`; o grupo anuncia "N notas nesta região". (e) **Continuam soltos** a nota selecionada e a parada numerada da rota (T6.4; agrupá-las apagaria a seleção ou o número). Limite conhecido: um pino comum a menos de um raio de um desses dois ainda pode tocá-lo; o revisor deve medir isso na rota. Ícones de status (T6.3) e número da rota não mudaram.

  Contratos novos: `test/deliveries/pixel-clusters.contract.ts` (raio, junção a 20/40 px, grupo que já tem notas, varredura de 400 pontos sem sobreposição, selecionada/rota soltas, ligação com `zoomend`/`fitBounds`/botão) e `test/shared/mobile-layout.contract.ts` (alvo de 44 px, folga de 8 px, ocorrências empilhadas, balão fechado fora do layout, cartões nas três tabelas). O contrato antigo "responsividade só por min-width" continua valendo: o celular é o padrão e a tabela volta por `min-width`.
  Gates: `tsc` ok · eslint ok · prettier ok · `bun run test` 334 pass / 0 fail · `bun run build` ok.
  **Pendente:** nova rodada de medidas por JS pelo revisor após o deploy (as medidas "depois" saem dela; esta sessão não mede em navegador, o portal não tem Playwright).

## Fase 5 — Publicação

- T5.1: (p95 das rotas novas; prints finais)
- T5.2 (03/12/2026, achados da revisão de segurança):
  - **M1** relatórios sem teto. Rotas de quebras, rota, etapas da ocorrência, tempo no cliente, funcionalidades e GET + `:id/read` do assistente passam a gastar o balde `contractor-report` (Postgres, por empresa e usuário). **Conta:** a atualização automática refaz 4 relatórios por aba a cada 60 s = 20 por janela de 5 min por aba + 4 da carga inicial; duas abas ~48; teto **120** (60 não deixaria folga para três abas). `listStoppedRecipients` varre só as notas emitidas até 365 dias antes do limite de inatividade (`STOPPED_RECIPIENT_LOOKBACK_DAYS`, `issuedSince` no recorte): quem parou há mais que isso deixa de ser recomendação. `docs/SECURITY.md` ganhou os itens do teto global no roteador e do `zod` 4.4.3 (GHSA-mrhx-c7xc-m3w5), ambos abertos.
    Teste: `rate-limited-routes.contract` (balde nas 8 rotas) e `contractor-portal-breakdowns.integration` (janela de 365 dias). **Vermelho visto:** sem as rotas com `rateLimit` o contrato falha; sem o `gte(issuedAt, issuedSince)` a integração devolve "Casa Velha" fora da janela. Verde: contrato 33 pass, integração 7 pass, tsc/eslint/prettier ok.
  - **B1** recorte `all` do worker. `scope_kind = 'all'` tirava o recorte (PDF com comprovantes de todos). A API só grava `bound` (`CONTRACTOR_PROOF_EXPORT_SCOPE_KIND.bound`); o repositório do worker agora falha **fechado**: qualquer `scopeKind` diferente de `bound`, ou `bound` sem documentos, lança `ContractorProofExportPermanentError(INVALID_SCOPE)` (falha definitiva, sem nova tentativa). Migration `20261204000109_contractor_proof_export_scope_bound_only` (CHECKs `scope_kind in ('bound')` e `cardinality(scope_tax_ids) > 0`, nada apagado; `rollback.sql` devolve as antigas e entra primeiro na cadeia de rollback). `all` saiu da constante da API e da cópia do worker (o contrato de paridade compara as duas declarações).
    Teste: worker `contractor-proof-export.integration` (recorte `all` e sem documentos rejeitam com `INVALID_SCOPE`) + `contractor-proof-export-scope.static.contract` (migration e rollback) + lista de migrations. **Vermelho visto:** com a guarda desligada a integração falha (`INVALID_SCOPE` esperado, lista devolvida). Verde: integração do worker 13 pass, migration contra Postgres descartável 277 pass / 0 fail, tsc (API e worker) e eslint ok. Obs.: 5 testes do decodificador de canhoto (`threaded canhoto barcode decoder`, `leitura do canhoto contra o original`) falham no `bun run test` do worker nesta máquina; não tocam este código.
  - **B2** cidades de cobertura. `HAVING` ganhou `count(distinct nfe_participants.tax_id) >= 2` (`CONTRACTOR_COVERAGE_MIN_RECIPIENTS`) além das 3 viagens: cidade com um cliente só identifica o cliente do vizinho. O documento só existe dentro do `HAVING` (o contrato de fonte permite exatamente essa ocorrência e proíbe qualquer outra). Decisão registrada na spec (nº 9, confirmável pelo dono); I2 (motivo de devolução em texto livre) registrado como decisão aberta (nº 11).
    Teste: `contractor-portal-coverage.integration` (cidade com 20 viagens e 1 destinatário fora; 3 viagens e 2 destinatários dentro, faixa mensal; as demais cidades passaram a ter um destinatário por viagem) + contrato de fonte. **Vermelho visto:** com o piso trocado por `>= 0` falham 2 testes da integração (a cidade de um cliente aparece). Verde: integração 4 pass, contrato do portal 492 pass, tsc/eslint/prettier ok.
  - **B3** "Minhas perguntas" e "marcar lida" passam a exigir o recorte atual: `listOwn`/`markAnswerRead` filtram `contractor_id is null or contractor_id = any(scope.contractorIds)` (recorte vindo de `resolveScope`, nunca do cliente). **Resíduo conhecido:** pergunta feita com mais de um contratante no recorte (admin/vínculo múltiplo) grava `contractor_id` nulo e segue visível ao mesmo usuário; não há coluna de assinatura do recorte (exigiria migration), e a pergunta é do próprio usuário.
    Teste: `contractor-portal-assistant-questions.integration` (usuário ligado a A pergunta, o vínculo passa a B: não lê a pergunta de A e marcar lida é 404) + contrato das rotas (o recorte chega ao repositório). **Vermelho visto:** com o filtro do recorte trocado por `true` a integração falha. Verde: integração 9 pass, contrato do portal 492 pass, tsc/eslint/prettier ok.
  - **B4** PDF órfão no bucket. (a) Worker: se o arquivo subiu e o pedido não ficou `ready` (`markReady` falhou), `settleFailure` apaga o objeto da tentativa (melhor esforço; erro ao apagar não muda o desfecho) antes de agendar nova tentativa ou marcar `failed`. (b) Varredura: ao expirar um pedido apaga também as chaves de todas as tentativas (`<prefixo>/<empresa>/<pedido>/<n>.pdf`, n = 1..`attempt`, além do `object_key`), e por 1 h repete a limpeza dessas chaves para os pedidos `failed` (inclui o abandonado pela própria varredura); sem coluna nova nem migration (a chave é determinística; `deleteObject` é idempotente). **Risco aceito:** se o `UPDATE` de `markReady` confirmar e a resposta se perder, o pedido fica `ready` sem o objeto (download 404); janela de uma única linha, e o pedido some do histórico no vencimento.
    Teste: worker `generate-use-case.contract` (+3: apaga a chave da tentativa e agenda nova; esgotado também apaga e erro de apagar não muda o desfecho; falha antes do envio não apaga) e `contractor-proof-export.integration` (+1: abandonado com 5 tentativas, falho agora, expirado com `object_key` próprio apagam; falho há 3 h não é tocado). **Vermelho visto:** sem a linha de limpeza o contrato falha em 2; sem `purgeFailedExportObjects` a integração falha. Verde: contrato 26 pass, integração do worker 14 pass, tsc/eslint/prettier ok.
  - **B5** teto de pedidos de PDF em andamento e balde do reprocesso em massa. `DrizzleContractorProofExportRepository.request` conta os pedidos `pending|generating` do usuário depois de inserir o novo: acima de 3 (`CONTRACTOR_PROOF_EXPORT_MAX_IN_FLIGHT_PER_USER`) lança `ContractorProofExportInFlightLimitError` (**429**, código `CONTRACTOR_PROOF_EXPORT_TOO_MANY_IN_FLIGHT`) e a transação desfaz o insert; o pedido repetido (chave ativa) devolve o existente sem passar pela conta. Vale também para "gerar de novo" (usa o mesmo caso de uso). `POST /contractor-portal/proof-exports/retries` ganhou balde próprio `contractor-proof-export-admin` (10 por 5 min, Postgres). **Limite conhecido:** duas requisições simultâneas de chaves diferentes podem passar juntas da conta (leitura confirmada), então o teto real em corrida é 3 + poucas; o balde de 10 por 5 min limita o excesso. **Pendente fora do meu escopo:** a mensagem do portal para o código novo (`apps/frontend-client/.../proofExport.service.ts` só conhece `TOO_LARGE`); sem ela o portal mostra o erro genérico.
    Teste: `contractor-proof-export.integration` (+1: 3 pedidos entram, o 4º é recusado e não grava, o repetido volta o existente, outro usuário segue, falhar um libera vaga) e `proof-export-routes.contract` (429 com o código e os baldes das rotas). **Vermelho visto:** com o teto trocado por 999 a integração falha. Verde: integração 8 pass, contrato do portal + rotas com teto 526 pass, tsc/eslint/prettier ok.
  - **B6** `contractor-delivery-route.query.ts`: o `LIMIT 2000` ganhou `ORDER BY trips.id, trip_stops.sequence, trip_stops.id, nfe_documents.access_key` (todas as colunas estão no `SELECT DISTINCT`); o corte agora leva viagens inteiras em ordem estável em vez de linhas ao acaso. O teto virou parâmetro opcional (`rowLimit`, padrão 2000) para ser testável.
    Teste: nova `contractor-portal-route-order.integration` (6 viagens, teto 3: saem as 3 de menor id; arquivo registrado no `test:integration` do `package.json`). **Vermelho visto:** sem o `orderBy` falhou nas 3 rodadas seguidas; com ele passa. tsc/eslint/prettier ok, contrato do portal verde.
  - **B7** origem do realm sem variável. O padrão do repositório é o passo "Reconciliar realm" do deploy (`keycloak-reconcile.sh`, que já lê as variáveis do serviço `keycloak` por ambiente e reprova o release), não um entrypoint: a imagem do Keycloak roda `kc.sh` direto, e um guarda no boot derrubaria o login de **produção** (que ainda não tem `KEYCLOAK_CLIENT_ORIGIN`/`KEYCLOAK_DRIVER_ORIGIN`; o realm lá já existe e não lê o arquivo). O script agora extrai do `realm.json` todo `${KEYCLOAK_*ORIGIN}` e sai com `::error::` se qualquer um faltar ou vier vazio nas variáveis do ambiente, antes de qualquer escrita. Nenhuma variável de ambiente foi alterada. **Efeito a saber:** o próximo deploy de produção que rode esse passo reprova até as duas variáveis serem gravadas no `keycloak` de produção (registrado no runbook, § domínio próprio do Keycloak).
    Teste: `keycloak-realm.contract` (+1: as três origens do realm são as esperadas; cada uma ausente reprova com o nome na mensagem e nenhuma escrita). **Vermelho visto:** com o `if` do guarda desligado o teste falha. Verde: contrato de deploy 232 pass, tsc/eslint/prettier ok, `bash -n` ok.
- T5.3:

## Escaladas de modelo

| Task | De → para | Motivo |
| ---- | --------- | ------ |
