# Evidência — Spec 349 T0 (só leitura)

Lido em `staging` (commit `fa9a4ec7`, 01/12/2026). Nenhum código escrito, nenhuma consulta a produção. Caminhos relativos a `apps/api-transportada/src/` salvo indicação.

## Resumo: o que a spec acerta e o que precisa mudar antes da T1

1. **Molde da 279 serve para as regras, não para o envio.** O envio ao cliente da 279 só existe dentro do trilho de **ocorrência** (retorno da contratante + anexo da conversa). Uma nota sem ocorrência não tem `thread_id`, retorno nem anexo de conversa. Dá para reaproveitar o **e-mail transacional (outbox + worker)**, não o `forwardToClient`.
2. **`thread_id` é obrigatório** em `contractor_mail_messages` (`database/contractor-mail.schema.ts:472`, `notNull`, FK composta para `contractor_mail_threads`). Precedente sem ocorrência: a correção de endereço cria **uma thread por envio** com `subject_type = 'address_correction'` e `contractor_id` nulo (`address-correction/infrastructure/drizzle-address-correction-mail.repository.ts:279-319`). A T1 precisa de `subject_type = 'nfe_xml_delivery'` no CHECK `contractor_mail_threads_subject_type_check` (lista `CONTRACTOR_MAIL_THREAD_SUBJECT_TYPES`, `contractor-mail.schema.ts:279`) e de `reply_token_hash` (NOT NULL, unique). **Decidir:** o Reply-To da thread (resposta do cliente) cai onde? Hoje o 248 diz "a resposta nunca cai na conversa"; aqui também não deve cair em lugar nenhum além do contato do escritório do corpo do e-mail.
3. **Acrescentar `nfe_xml` em `DELIVERY_CLIENT_EMAIL_PURPOSES` vaza para o tipo de ocorrência.** `CLIENT_EMAIL_TYPES = ['off', ...DELIVERY_CLIENT_EMAIL_PURPOSES]` (`shared/delivery-client-email.constant.ts:35`) alimenta o CHECK de `company_occurrence_types.client_email_type` (`database/trip.schema.ts:3600`) e o zod `trips/presentation/occurrence.schema.ts:548`. Com a spec como está, um tipo de ocorrência poderia escolher `nfe_xml` para o botão do boleto. **Proposta T1:** manter a lista de propósitos de contato separada da lista de tipos de ocorrência (derivar `CLIENT_EMAIL_TYPES` da lista antiga, sem `nfe_xml`), e o CHECK `delivery_client_contacts_purpose_check` (`database/delivery-client-contact.schema.ts:91`) passa a usar a lista nova.
4. **A rota do motorista da spec não segue o padrão do app.** Hoje é `/me/trips/current/documents/:documentId/...` e `/me/trips/current/stops/:stopId/...` (`trips/presentation/me-trip.routes.ts:72-103`), não `/me/trips/:tripId/stops/:stopId/documents/:documentId/...`. `:documentId` é `trip_documents.id` (que aponta `nfe_document_id` e `stop_id`), não `nfe_documents.id`. Sugestão: `POST /me/trips/current/documents/:documentId/nfe-xml-delivery`.
5. **D2 (override por parada) pode se perder.** Parada é o par (cliente, endereço) (spec 197) e é **criada e apagada** pela reconciliação ao vincular/desvincular nota ou desviar endereço (`trips/infrastructure/drizzle-trip-stop-reconciliation.support.ts:54-70`, apaga quando `countLiveDocumentsAtStop` = 0). `trip_stops.nfe_xml_required` + destinatários por parada somem junto com a parada e **não** são copiados quando a parada nasce de novo. A T1/T4 precisa dizer: a reconciliação, ao criar parada, herda do cadastro; o override só vale enquanto a parada existir (e a tela avisa), ou o override mora em `trips` por (cliente, endereço). Recomendo a primeira, mais simples.
6. **D12 "quando a viagem é criada" é ambíguo.** Viagem nasce em rascunho, notas são vinculadas depois e há despacho em outro passo (`try-auto-dispatch-trip.use-case.ts`, `dispatch-trip.use-case.ts`; vínculo tardio em `trip-document-link-after-dispatch*.ts`). Gatilho no rascunho mandaria XML de rota que ainda pode mudar. **Pergunta ao Anderson:** o automático sai no **despacho** (recomendo) ou na criação do rascunho? O "vínculo tardio" (nota entra depois do despacho) já é um ponto claro.

## 1. Caso de uso da 279 (motorista envia o boleto ao cliente)

- `occurrence-conversation/application/driver-client-boleto-emails.use-case.ts`: `list` (e-mails mascarados por `emailId`), `send` (`forwardToClient`), `detected/sendDetected`. Régua: tripulação da viagem (`findMyOccurrence`), tipo ligado (`client_email_type` ≠ off, 409), encaminhamento ligado.
- Rota do app: `occurrence-conversation/presentation/me-client-boleto-emails.routes.ts` (leitura `trip.read`, envio `trip.report`, ambas escopo `company`). Rota do painel: `occurrence-conversation/presentation/occurrence-contractor-reply.routes.ts:61-62` e `:244-297` (envio `occurrences.resolve`, escopo `company`, `Idempotency-Key` obrigatório no header, corpo estrito via `EMAIL_BODY_SCHEMA`).
- Núcleo: `forward-contractor-reply-by-email.use-case.ts` (`forwardToClient`, `executeForwardToClient`). Idempotência: chave por (retorno, anexo, endereço) com tentativas `…:retry:N` até 5 (`deriveClientDeliveryKey`, `planClientAttempt`); limite por ocorrência `CONTRACTOR_REPLY_EMAIL_MAX_PER_OCCURRENCE`; endereço novo entra no cadastro só com `save` (`saveNewAddress`, limite 10 por tipo, `audit_logs` na mesma transação); resposta e log só com `maskEmailAddress`.
- Registro: `occurrence_contractor_reply_deliveries` (status `queued|sent|failed|skipped`, `reason`). A 349 precisa de tabela própria (`nfe_xml_deliveries`, D8), pois essa é presa a `reply_id`/`attachment_id` de ocorrência.
- **Reaproveitar:** `parseContractorReplyEmailAddress`, `maskEmailAddress` (`shared/email-address-mask.policy.ts`), `resolveMailSendReadiness` + `createMailSendReadinessError` (`contractor-mail/domain/mail-send-readiness.policy.ts`), `renderMail` (layout padrão do módulo de notificação), `saveClientEmail` (adaptar o `purpose`), limites de 10 por tipo e máscara.
- **Não dá para reaproveitar direto:** `forwardToClient` (exige ocorrência, retorno travado, `findClientEmailType`).

## 2. Leitura do objeto de XML no storage

- Nota: `nfe_documents.xml_object_id` (NOT NULL) + `xml_sha256` (NOT NULL, CHECK 64 hex) + `recipient_email` (nulo) em `database/nfe.schema.ts:346-347,344`; FK composta `(company_id, xml_object_id)` → `stored_objects`. Chave: `nfe_documents.access_key`; número `number`; valor `total_value`; emissão `issued_at`; protocolo `authorization_protocol`. **Emitente não é coluna da nota:** vem de `nfe_participants` (`role`, `database/nfe.schema.ts:420`); a T2 precisa ler o participante `emitter`.
- Leitura já feita no código: `DrizzleNfeDocumentRepository.findDocumentWithObject` (`nfe-documents/infrastructure/drizzle-nfe-document.repository.ts:482-500`, join `stored_objects` por empresa) e `NfeStorageGateway.getObjectStream({ bucket, key })` (`storage/infrastructure/nfe-storage-gateway.ts`). Leitor de XML de MDF-e é o molde pequeno: `mdfe-manifests/infrastructure/mdfe-xml-reader.gateway.ts`.
- **Quem lê e confere hash no envio já existe, no worker:** `loadAttachments` (`apps/worker-transportada/src/contractor-mail/application/send-contractor-mail-outbound-message.use-case.ts:392-420`) lê os bytes, confere `byteLength === sizeBytes` e `sha256` e, se falhar, o e-mail falha com `attachment_unavailable`. Basta o registro de anexo carregar `sha256 = nfe_documents.xml_sha256`; assim o "hash conferido contra `xml_sha256`" da spec sai de graça e **sem a API ler o XML**.
- **Ponto de extensão (T2):** o worker descobre anexos por `ContractorMailOutboundAttachmentsPort.list` (`apps/worker-transportada/src/occurrence-conversation/infrastructure/drizzle-conversation-mail-attachments.repository.ts`), que hoje procura em `occurrence_contractor_reply_deliveries` e em `occurrence_conversation_attachments` pelo `mail_message_id`. Falta uma terceira fonte: `nfe_xml_deliveries.mail_message_id → nfe_documents → stored_objects`, com `fileName = NFe<access_key>.xml`, `contentType = application/xml`, `available = status ≠ 'deleted' ∧ deleted_at is null`. `sizeBytes` precisa vir de `stored_objects` (não confirmei o nome da coluna; conferir na T1/T2).
- Limite de anexo por e-mail: `CONVERSATION_ATTACHMENT_LIMITS.email.document` (`occurrence-conversation/domain/conversation-attachment.policy.ts`); XML de NF-e fica muito abaixo, mas manter a checagem (`attachment_too_large_for_email`).

## 3. Serviço de e-mail com anexo

- Fila: `contractor_mail_messages` (`delivery_status = 'queued'`, `to_addresses`, `body_html/text`, `notification_template_key/version` — a correção de endereço grava as duas) + `contractor_mail_outbox` (`event_type = MESSAGE_SEND_REQUESTED_EVENT_TYPE`). Worker: `send-contractor-mail-outbound-message.use-case.ts` (anexos + logo inline), gateways `resend-mail.gateway.ts` e `sandbox-smtp-mail.gateway.ts` (Mailpit em staging). Lista de destinatários permitidos em staging: `EMAIL_ALLOWED_RECIPIENTS` (quem estiver fora sai do `To`; sem nenhum permitido a mensagem falha com `email_recipient_not_allowed`) — **atenção no T8:** os e-mails de teste têm de estar nessa lista.
- Um e-mail por destinatário (como a 279) ou um e-mail com vários `To`? A 279 manda um por endereço; `to_addresses` aceita lista. Recomendo um por endereço (resultado e bounce por endereço, idempotência por endereço), no máximo 5.
- Modelo: a correção de endereço (`address-correction/application/send-address-correction-mail.use-case.ts`) é o molde de **modelo do módulo de notificação sem ocorrência**; o modelo `nfe.xml-cliente` seguiria a chave e a publicação por script como `ocorrencia.contratante-aviso-manual` (spec 324; script exemplo `324-avisar-contratante-manual/staging-324-publica-modelo-aviso-manual.sh` nesta pasta de projeto). Resolução de variáveis: `resolveClientTexts` hoje é por ocorrência; a T3 precisa de um resolvedor por nota (variáveis: nota, emitente, motorista, data + valor e chave do corpo — **valor e chave não estão na lista fechada da spec: incluir ou tirar da caixa**).

## 4. Política de comandos do bot

- Comando curto de parada: `whatsapp-commands/domain/whatsapp-driver-command.policy.ts` (`interpretDriverStopCommand`, máx. 6 palavras, "saí/cheguei" + número da nota; `normalizeDriverCommandText` reaproveitável).
- Molde exato de "palavra-chave + número da nota": `whatsapp/application/whatsapp-group-boleto-resend.service.ts` (spec 292 T7): `interpretGroupBoletoResend` (regex `boleto` + `de novo|reenvi…`; número `\b\d{3,}\b`), `createGroupBoletoResend(ports).run(turn, documentNumber)` com `listPending`/`resend`, idempotência `whatsapp-group-boleto-resend:${turn.request.id}`, respostas `GROUP_BOLETO_RESEND_TEXT`. Fiação do grupo: `whatsapp/application/whatsapp-evolution-webhook.use-case.ts` (comentário na linha ~308 diz que painel/ocorrência/boleto é da conversa, nunca do bot). 1:1: `whatsapp-commands/application/whatsapp-command-driver.service.ts` + `register-driver-flow-actions.ts`, menu em `whatsapp-menu.policy.ts`/`whatsapp-driver-choice.policy.ts`.
- Para D9 ("enviar xml 17234", confirmar destinatários 1/2/3, expira em 10 min): a máquina de confirmação com passo seguinte já existe no fluxo do 1:1 (`whatsapp-flow-step.service.ts`, `whatsapp-dynamic-choice.service.ts`); no **grupo** o molde atual é de um turno só (sem estado). **Risco para a T6:** pedir confirmação no grupo exige guardar o pedido pendente (hoje não há para este comando); confirmar a escolha entre estado em tabela (com expiração) ou resposta de um turno só.
- Frase livre vs. comando de parada: `interpretDriverStopCommand` devolve `null` para frases com palavras fora do vocabulário, então "enviar xml 17234" não colide com "cheguei"; mas colide com a pergunta aberta/ocorrência em texto livre (`driver-open-question`) se o interpretador novo não rodar **antes** dela — a T6 deve registrar a ordem e testar.

## 5. `findPlan` de destinatários

- `findPlan` é do **aviso à contratante**, por ocorrência (`occurrence-conversation/application/send-automatic-occurrence-mail.use-case.ts:124` porta; `infrastructure/drizzle-occurrence-mail.repository.ts:828`). Devolve contatos da **contratante** (`contractor_contacts`), tipo da ocorrência e grupo. **Não serve** para a 349: o destinatário aqui é o **cliente de entrega** (`delivery_client_contacts`, chave `(company_id, tax_id)`, `channel = 'email'`).
- Ordem de D5 precisa de um leitor novo: (1) destinatários da parada → (2) `delivery_client_contacts` `purpose = 'nfe_xml'`, `channel = 'email'` → (3) `nfe_documents.recipient_email` → (4) informado. O molde de leitura/ordenação é `listClientEmails` (`drizzle-contractor-reply-email.repository.ts`) e `delivery-clients/presentation/delivery-client-email.schema.ts`.
- Cliente da nota: `findDeliveryClientTaxId` liga ocorrência → destinatário; para a 349 o `tax_id` vem do participante `recipient` da nota (ou do `delivery_client` da parada). Parada com mais de uma nota/cliente (spec 197 já fala em ambiguidade em outros lugares): a spec diz "um e-mail por nota, até 5"; os destinatários do cadastro são os do **cliente da nota**, não do cliente da parada.

## 6. Permissão da mensagem ao cliente

- Painel: **`occurrences.resolve`** (escopo `company`) no envio do boleto ao cliente (`occurrence-contractor-reply.routes.ts:62`). Leitura: `fleet.read`.
- Motorista: **`trip.report`** (escopo `company`) para enviar, `trip.read` para listar (`me-client-boleto-emails.routes.ts:26-27`), mais a checagem de tripulação no caso de uso.
- Conclusão para D4: "nenhuma permissão nova" é viável **se** o painel usar `occurrences.resolve`; mas essa permissão é "resolver ocorrência", e quem envia XML sem ocorrência pode não ter. **Pergunta/decisão:** reutilizar `occurrences.resolve` (zero migration de permissão, recomendado) ou criar `nfe.xml.send`. Recomendo reutilizar na T1 e deixar a permissão própria como melhoria.
- Motorista da viagem: não existe leitor pronto "o motorista X carrega esta nota?" fora da ocorrência (`findMyOccurrence`); a T2 precisa de um por (viagem atual, `trip_documents.id`, `trip_drivers`).

## 7. Contrato de paridade das frases de andamento

- A linha do tempo (spec 158) é vocabulário **fechado** de `kind`s: `trips/application/trip-timeline.types.ts:22-71` (`TRIP_TIMELINE_KINDS` + `TRIP_TIMELINE_KIND_PRIORITY`), teste `test/trip-application/trip-timeline-vocabulary.contract.ts`, consultas por fonte em `trips/infrastructure/trip-timeline-*.query.ts` (uma `union` de fontes), frases no painel em `apps/frontend-transportada/src/modules/trip/shared/tripTimelineMap.constant.ts` + `tripTimeline.service.ts` + `trip.types.ts:392` (e i18n pt-BR/en). Resposta da rota: `trips/presentation/trip-timeline.schema.ts`.
- Para "frase fixa na linha do tempo" (D8) é preciso: novo `kind` (ex.: `document.nfe_xml_sent`) + prioridade + fonte `nfe_xml_deliveries` + redação (`trip-timeline-redaction.support.ts`: sem endereço em claro) + frase pt-BR/en + atualizar o contrato de vocabulário. **Isto é mudança de contrato de duas aplicações (api e painel);** entra na T1 (contrato) e T4 (painel), não na T2.
- Paridade app/bot/painel: hoje não há arquivo único de frases. As frases do bot ficam em constantes `*_TEXT` por serviço (ex.: `GROUP_BOLETO_RESEND_TEXT`, padrão da 300 em `whatsapp-commands/domain/whatsapp-bot-speech.constant.ts`/`.policy.ts`); as do app ficam no i18n do `frontend-driver`. **Proposta T1:** a API devolve o **código** do resultado (`sent | already_sent | failed | not_sent:<motivo>`) e cada canal tem a frase própria; um teste de contrato garante que os três canais cobrem todos os códigos (mesmo molde do vocabulário da timeline).

## 8. Outras leituras úteis para as próximas etapas

- Cadastro do cliente (`delivery_clients`) e contatos: `database/delivery-client.schema.ts`, `database/delivery-client-contact.schema.ts` (unique `(company, tax_id, purpose, lower(address))`, `created_by_kind` ∈ office/driver, `source_occurrence_id` nulo quando vem do cadastro — para a 349 vem nulo).
- Staging/runbook: `docs/runbooks/producao.md` e `docs/ops` existem; T8 deve registrar lá qualquer passo em produção (regra do projeto).
- Script de publicação de modelo: ver o exemplo desta pasta de projeto (324) e `ops-scripts/` no repositório.

## Decisões/perguntas para o Anderson (resumo)

1. D12: automático sai no **despacho** ou no rascunho? (recomendo despacho + vínculo tardio)
2. Permissão do painel: reutilizar `occurrences.resolve`? (recomendo sim)
3. Override por parada some se a parada for recriada: aceitar e avisar na tela? (recomendo sim)
4. Um e-mail por destinatário (recomendo) ou um e-mail com todos no `To`?
5. Valor e chave de acesso na caixa do e-mail: entram na lista fechada de variáveis?

## Ajustes que sugiro no tasks.md

- **T1** inclui: `subject_type = 'nfe_xml_delivery'` no CHECK de threads; separar lista de propósitos de contato da lista de tipos de ocorrência; rota `/me/trips/current/documents/:documentId/nfe-xml-delivery`; novo `kind` da linha do tempo + contrato de vocabulário; código de resultado único.
- **T2** inclui: terceira fonte de anexo no `ContractorMailOutboundAttachmentsPort` do **worker** (mudança em `worker-transportada`, não só na API); leitor "motorista carrega esta nota"; leitor de destinatários de D5.
- **T6** inclui: decidir estado do pedido pendente no grupo (tabela com expiração) antes do código.

## T1 — contrato e migration (01/12/2026)

Decisões do Anderson aplicadas: o automático sai no **despacho** e no vínculo tardio (nunca no rascunho); o painel usa
`occurrences.resolve` e o motorista `trip.report`; um e-mail por destinatário; o override por parada vale enquanto a parada
existir (aviso na tela fica para a T4).

O que entrou:

- Migration `drizzle/20261201200604_nfe_xml_delivery` (aditiva): `delivery_clients.needs_nfe_xml`,
  `trip_stops.nfe_xml_required` (nulo = segue o cadastro), `purpose = 'nfe_xml'` no CHECK de `delivery_client_contacts`,
  `subject_type = 'nfe_xml_delivery'` no CHECK de `contractor_mail_threads` (sem contratante, como `setup_test`), tabelas
  `trip_stop_nfe_xml_recipients` e `nfe_xml_deliveries`. O `rollback.sql` recusa (`P0001`) com qualquer linha gravada nas
  tabelas novas, parada com override, cliente marcado, contato `nfe_xml` ou thread `nfe_xml_delivery`.
- Vocabulário: a lista de propósitos de contato (`DELIVERY_CLIENT_CONTACT_PURPOSES`) ficou separada da de tipos de
  ocorrência (`CLIENT_EMAIL_TYPES`). O módulo de e-mails do cliente (279) e o leitor da ocorrência filtram os propósitos
  antigos, porque o parser do painel recusa a lista inteira com propósito desconhecido: o `nfe_xml` só aparece depois da
  T4 (painel primeiro, ADR-0081 §9).
- Domínio `src/nfe-xml-delivery/`: erros, política (nota cancelada/denegada → 409, CA07; motorista só alcança nota da
  viagem atual ainda vinculada → 404; chave idempotente `nfe-xml:<nota>:<sha256(endereço)>`, sem a parada, CA06;
  reenvio/nova tentativa numeradas; teto de 3 pedidos por nota por dia → 429), porta do caso de uso, corpo estrito e as
  duas rotas (`POST /me/trips/current/documents/:documentId/nfe-xml-delivery` e
  `POST /trips/:id/documents/:documentId/nfe-xml-delivery`), com o mesmo balde de rate limit.
- Recorte do staging-refresh: as duas tabelas novas saem vazias (`empty`), por terem endereço de e-mail.

Fica para a T2: registrar as rotas no `main.ts` com o caso de uso, a terceira fonte de anexo no worker, o leitor
"motorista carrega esta nota" e o `kind` da linha do tempo (`document.nfe_xml_sent`, que muda contrato do painel e por
isso vai com a T4).

Correção de leitura do T0: `address_correction` **exige** contratante no CHECK de threads; quem não exige é só
`setup_test`, e agora `nfe_xml_delivery`.

Testes (de `apps/api-transportada`, Postgres 16 local na 55432):

- `bun --env-file=../../.env.test test ./test/nfe-xml-delivery.contract.test.ts ./test/rate-limited-routes.contract.test.ts ./test/database-migration.contract.test.ts` → 334 pass / 0 fail.
- `bun run db:test` → 298 pass / 0 fail (migration, recusas do rollback, rollback, reaplicação e cadeia).
- Suíte de contrato completa → 16138 pass / 10 fail antes da política do staging-refresh; a política corrigiu 1 (8/8 no
  arquivo). Os 9 restantes são de pedágio com `ERR_POSTGRES_CONNECTION_REFUSED` na 65432, banco que não roda neste
  ambiente; nenhum toca código desta task.
- `bun run lint` e `bun run typecheck` limpos.

## T4 (API do painel, PR separado antes do painel)

- `delivery_clients.needs_nfe_xml` entra na leitura (`needsNfeXml`) e na edição do cliente de entrega (corpo estrito).
- Rotas novas do painel, `src/nfe-xml-delivery/`: `GET /trips/:id/nfe-xml-stops` (`trip.read`) devolve por parada o
  cadastro (marca, e-mails `nfe_xml` mascarados) e o override; `PUT /trips/:id/stops/:stopId/nfe-xml` (`trip.manage`)
  grava `required` (nulo segue o cadastro), contatos do cadastro, linhas mantidas (`keepRecipientIds`), e-mails digitados (até 5 no total) e `saveToClient`
  (marca + e-mails novos no cliente, limite de 10 do tipo). Só antes de a viagem sair (409 depois). Auditoria sem
  endereço em claro.
- O `purpose = nfe_xml` nas rotas de e-mails do cliente (279) continua fechado de propósito: abre junto com o painel.
- Testes: contrato das rotas (`test/nfe-xml-delivery/trip-stop-routes.contract.ts`) e integração contra Postgres
  (`test/integration/trip-stop-nfe-xml.integration.ts`, 3 pass).

## T3 — modelo `nfe.xml-cliente` (01/12/2026)

- Arquivo: `apps/api-transportada/src/nfe-xml-delivery/nfe-xml-mail-templates/xml-cliente.html` (assunto `NF-e {{nota}} — XML de {{emitente}}`, caixa com nota, emitente, valor e chave, aviso do arquivo original, assinatura e contato do escritório; sem CPF, telefone do motorista nem rastreio). Template de `previews.html`, tela 6.
- Lista fechada (resolve a pergunta 5 do T0: **valor e chave entram**): `nota`, `emitente`, `motorista`, `data`, `valor`, `chaveAcesso`, `transportadora`, `contatoEscritorio`; nenhuma variável de HTML do sistema. Régua e renderização em `nfe-xml-delivery/domain/nfe-xml-mail-template.{constant,policy}.ts` (`assessNfeXmlClientMailTemplate`, `buildNfeXmlClientValues`, `renderNfeXmlClientMail`).
- Publicador (`occurrence-mail-templates-publish.service.ts` e script) lê o modelo; Dockerfile copia a régua e a pasta.
- Teste: `test/nfe-xml-delivery/mail-template.contract.ts` (arquivo, régua, publicador `create`, escape, assunto, dinheiro). Rodados: `nfe-xml-delivery`, `expenses`, `deploy`, publicador de modelos, lint e typecheck, verdes.
- Staging: `staging-349-publica-modelo-nfe-xml-cliente.sh` (simulação; `--confirm` grava v1). Ainda **não rodado**.

## T2 — envio, rotas e anexo no worker (01/12/2026)

**Feito (API):**

- `SendNfeXmlToClient` (`application/send-nfe-xml-to-client.use-case.ts`) sobre a porta de transação
  `nfe-xml-delivery-transaction.port.ts` e o repositório `drizzle-nfe-xml-delivery.repository.ts`. Uma transação por
  toque: conversa (`contractor_mail_threads`, `subject_type = 'nfe_xml_delivery'`, sem contratante, uma por
  destinatário, `subject_id` = id do registro), mensagem, outbox e `nfe_xml_deliveries`, mais o contato guardado.
- Destinatários: os de D5 quando o pedido vem vazio (só a automação), ou os pedidos — contato do cadastro, linha da
  parada (`{ stopRecipientId }`), e-mail da nota (`{ nfeRecipient: true }`) ou digitado (com `saveToClient`, que grava
  `nfe_xml` com auditoria `delivery-client-email.created`, endereço mascarado). Repetido no mesmo pedido sai uma vez.
- Idempotência em dois níveis: o toque (`idempotency_records`, operação `nfe-xml-delivery.send`, impressão digital;
  mesma chave com outro pedido é `409 NFE_XML_IDEMPOTENCY_KEY_REUSED`) e o endereço (política da T1: "já enviado",
  `:retry:N` depois de falha, `:resend:N` com "enviar de novo").
- "Não enviado" com motivo em vez de erro: `mail_not_ready` (Resend não verificado ou modelo `nfe.xml-cliente`
  inutilizável), `xml_unavailable`, `attachment_too_large`, `no_recipient` (automação), `document_not_authorized`
  (automação). Pedido manual de nota cancelada/denegada é `409`.
- Limite D7: 3 pedidos que enfileiram algo por nota por dia de Brasília (`429`); "já enviado" nunca conta.
- E-mail renderizado pelo modelo da T3 (`nfe-xml-mail-template.policy.ts`); `nfe-xml-mail.policy.ts` só decide o que
  bloqueia o envio (assunto, área de mensagem, HTML inseguro), o valor a 2 casas meio para cima em `bigint`, a data de
  São Paulo e o primeiro nome do motorista.
- `GET` no mesmo caminho do `POST` (motorista `trip.read`, escritório `fleet.read`): opções de destinatário
  mascaradas por grupo de D5 com o pré-marcado, histórico (20) e `dailyRemaining` — o formato combinado com a T5.

**Feito (worker):** o XML da nota é a terceira fonte de anexo do e-mail (`nfe_xml_deliveries.mail_message_id` →
`nfe_documents.xml_object_id`), nome `NFe<chave>.xml`, `application/xml`, conferido pelo `xml_sha256` do pedido;
sem cadeia de resposta e com `Reply-To` do e-mail do escritório (mesma regra do encaminhamento da 248). O envio fecha o
registro em `sent` (`sent_at`) ou `failed` com o motivo traduzido (`attachment_unavailable` → `xml_unavailable`,
destinatário fora da lista do ambiente → `recipient_not_allowed`, resto → `send_failed`).

**Testes:**

- API contratos: `test/nfe-xml-delivery/send-use-case.contract.ts` (18 casos: fila, CA06, retry/resend, D7, quatro
  motivos de "não enviado", CA07 motorista e escritório, D5, guardar, D12) e `mail-policy.contract.ts`; suíte
  completa da API 16183 pass / 0 fail.
- API integração: `test/integration/nfe-xml-delivery-send.integration.ts` (Postgres descartável: enfileira, replay,
  "já enviado", contato guardado com auditoria sem endereço, estado mascarado, outra empresa 404).
- Worker contratos: `test/contractor-mail/nfe-xml-failure-reason.contract.ts`; integração
  `test/integration/nfe-xml-delivery-outbound.integration.ts` (anexo, `Reply-To`, `sent`, `xml_unavailable`, outra
  empresa). Os 5 `fail` da suíte do worker (leitor de código de barras do canhoto) são do ambiente local e falham
  igual sem esta mudança.

**Fica para depois:**

- `bounced` (e-mail que volta depois de aceito) ainda não fecha o registro: o webhook do Resend não toca
  `nfe_xml_deliveries`.
- Fila que morre por erro passageiro esgotado deixa o registro em `queued` (mesmo limite das entregas da 248).

### T2 — a frase na linha do tempo (01/12/2026)

- API: kind `document.nfe_xml_sent` (prioridade 8, último do vocabulário), fonte
  `trips/infrastructure/trip-timeline-nfe-xml.query.ts` (uma linha por destinatário de `nfe_xml_deliveries`, filtrada
  por `company_id` e `trip_id`, sem ponto). O item leva `nfeXmlDelivery { addressMasked, reason, status }`: o endereço só
  sai por `maskEmailAddress`. Canal: app → `driver_app`, bot → `whatsapp`, painel → `backoffice`, automático → `null`
  com `isSystemActor`.
- Painel: o kind, a chave exata `nfeXmlDelivery` (recusada em qualquer outro kind), estados e motivos como cópia por
  valor das listas da API (paridade em `test/trip/timeline-nfe-xml.contract.ts`), frase pt-BR/en por estado
  ("Nota 456/1: XML enviado para c**_@c_**.com.br", "na fila", "não enviado (motivo)"), ícone `send`, tom feito /
  andamento / problema, fora do mapa. A linha reaproveita o componente da linha do tempo, sem tela nova.
- Testes: API contratos `trip-schema` + `trip-application` 560 pass / 0 fail; integração
  `nfe-xml-delivery-send.integration.ts` (a linha do tempo mostra os dois destinatários mascarados, outra empresa não
  vê) + `trip-timeline.integration.ts` + `trip-retire-stop.integration.ts`: 49 pass / 0 fail. Painel `bun run test`
  9064 + 1502 pass / 0 fail; typecheck e lint limpos.
- Prints (1440 e 375, claro e escuro): `prints/timeline-xml-*.png`, gerados por
  `apps/frontend-transportada/test/nfe-xml-timeline-prints.smoke.spec.ts` (fora do smoke da CI).

## T2b — envio automático no despacho e no vínculo tardio (01/12/2026)

**Decisão do Anderson (01/12):** o automático sai no **despacho** da viagem, nunca no rascunho (a rota ainda muda), e no
vínculo tardio de nota (spec 257). Substitui o "na criação da viagem" de D12.

**Feito (API):**

- `nfe-xml-delivery/application/send-automatic-nfe-xml.service.ts`: `onTripDispatched` (todas as notas vivas da viagem,
  `released_at is null`) e `onDocumentsLinked` (só as que entraram). Cada nota é um `SendNfeXmlToClient` da automação
  (`recipients: []`, canal `auto`, sem usuário), em série, com a chave `nfe-xml-auto:<trip_documents.id>`: despacho
  repetido, gatilho repetido e vínculo tardio da mesma nota devolvem o primeiro envio. Nunca lança: falha de uma nota vai
  a log `nfe_xml_automatic_delivery_failed` só com ids e código, e as outras seguem.
- `SendNfeXmlToClient`: a automação só age em nota **viva** de parada **marcada** (`trip_stops.nfe_xml_required`, senão
  `delivery_clients.needs_nfe_xml`, D1/D2). Fora disso devolve `results: []` sem gravar nada, nem a idempotência (não é
  "não enviado": não havia o que enviar). Marcada sem e-mail nenhum: `skipped`/`no_recipient` (CA08). App, painel e bot
  não dependem da marca (D4).
- Gancho do despacho: `DrizzleTripRouteRepository` ganhou `hooks.afterDispatch`, chamado **depois do commit** e só por
  quem despachou (a corrida perdida, `DispatchAlreadySettledSignal`, não chama). Todo despacho passa por ali (botão do
  escritório, app do motorista, aprovação pelo WhatsApp, despacho sozinho da spec 185), e as três instâncias do
  `main.ts` recebem o gancho. Dispara e esquece: a resposta do despacho não espera o e-mail.
- Vínculo tardio: `createTripUseCase` ganhou `onDocumentsLinkedAfterDispatch`, chamado depois da escrita com os
  `tripDocumentId` de `link.linked` (lote todo pulado não chama). Cobre também a nota de canhoto retido que muda de
  viagem já despachada (spec 321).

**Testes:**

- Contratos: `test/nfe-xml-delivery/automatic-delivery.contract.ts` (despacho, vínculo tardio sem repetir, falha isolada
  com log sem mensagem), `send-use-case.contract.ts` (+2: automação só em parada marcada, override da parada vence o
  cadastro, nota solta não grava, escritório não depende da marca) e `trip-application/trip-use-case.contract.ts`
  (vínculo tardio chama só com notas que entraram). Suíte completa da API: 16198 pass / 0 fail.
- Integração (Postgres descartável): `test/integration/nfe-xml-automatic-delivery.integration.ts` — o `dispatch` real do
  repositório com o gancho: cliente marcado com e-mail sai uma vez (`queued`, `auto`, `automation`, 1 outbox), marcado
  sem e-mail fica `skipped`/`no_recipient`, cliente sem marca e nota solta não gravam, segundo despacho não chama o
  gatilho, gatilho e vínculo tardio repetidos não duplicam. Rodados junto: `nfe-xml-delivery-send`, `trip-auto-dispatch`,
  `trip-lifecycle`, `trip-dispatch-load-remaining` (30 pass).

**Limites conhecidos:**

- O gatilho roda no processo da API depois do commit; se o processo cair entre o commit e o envio, a nota fica sem o
  automático (sem varredura). O botão do motorista e do escritório continua valendo.
- Marcar a parada depois do despacho não envia sozinho (D12: só despacho e vínculo tardio).

### T6 — "enviar xml" pelo bot (01/12/2026)

- Fluxo `apps/api-transportada/src/whatsapp/application/whatsapp-group-nfe-xml.service.ts`, passos `xml.choose`,
  `xml.confirm`, `xml.address`, `xml.merge` no registro do roteador do grupo (o 1:1 é o mesmo fluxo, 308 D1). Portas em
  `whatsapp/infrastructure/whatsapp-group-nfe-xml.adapter.ts`: notas vivas da viagem atual (`readCurrent`, a mesma do
  alcance do envio), estado por `ReadNfeXmlDeliveryState` e envio por `SendNfeXmlToClient` com
  `requester { kind: 'driver', channel: 'whatsapp' }` em nome da conta do motorista dono do pedido. Chave
  `whatsapp-nfe-xml:<pedido>`.
- Comando: "enviar xml 17234", "mandar xml da nota 17234 para o cliente", "reenviar xml 17234" (`resend: true`, D7). Sem
  número: a parada atual com uma nota só usa ela; senão lista numerada (acima de 10 notas, pede o número). Menu ganha
  "Enviar XML ao cliente" quando o fluxo está montado. No 1:1 de quem importa XML (308 D2.4), "enviar xml" sem número
  nem "cliente" continua sendo o menu de sempre.
- Confirmação (D9): "Mando o XML da NF 17234 para a\*\*\*@loja.com.br? 1 Sim · 2 Outro e-mail · 3 Cancelar". Sem e-mail
  nenhum, pede o e-mail. E-mail digitado com cadastro existente diferente pergunta 1 Cadastrado e o novo · 2 Só o novo ·
  3 Só o cadastrado (D13); nada sai antes da resposta. O e-mail digitado não é guardado no cliente pelo bot
  (`saveToClient: false`).
- Resposta no mesmo chat, uma mensagem: enviados, "já recebeu às HH:MM" (Brasília) com a dica "enviar xml de novo",
  "não enviado: motivo" com frase por código (`GROUP_NFE_XML_REASON_TEXT`, paridade com `NFE_XML_DELIVERY_REASONS` no
  teste). Recusas: nota fora da viagem atual (CA07), cancelada/denegada, teto diário, falha.
- Expiração: resposta mais de 10 min depois do pedido não envia ("O pedido do XML expirou").
- Testes: `test/whatsapp/group-nfe-xml.contract.ts` (16 casos, CA04 de ponta a ponta pelo roteador); API `bun run test`
  16 224 pass / 0 fail; typecheck, lint e prettier limpos.

**Fica para depois:** "todas" as notas da parada num pedido só; guardar pelo bot o e-mail digitado no cadastro do
cliente; o fluxo antigo do 1:1 da Meta (`whatsapp-commands`) não ganhou o comando (o 1:1 do Evolution, sim).

## Prints T4 e T5 (T7)

Prints reais (dados fictícios, API simulada) em 1440 e 375, claro e escuro, em `specs/349-xml-ao-cliente/prints/`:

- Painel, cadastro do cliente (marca "Precisa receber o XML da nota" e e-mails do tipo "XML da nota"): `painel-cliente-xml-{desktop,mobile}-{light,dark}.png`.
- Painel, parada da rota (marca, e-mails): `painel-rota-parada-xml-{desktop,mobile}-{light,dark}.png`; editando, com e-mail digitado e "Guardar esta escolha no cadastro do cliente": `painel-rota-parada-xml-editando-{desktop,mobile}-{light,dark}.png`.
- App do motorista: parada destacada com o menu "Mais ações" aberto (`motorista-xml-menu-*`), folha de envio aberta (`motorista-xml-folha-*`) e estado enviado (`motorista-xml-enviado-*`), todos `-{desktop,mobile}-{light,dark}.png`.
- Linha do tempo (T2): `timeline-xml-*`.

Como gerar (a partir da raiz do repositório, com o `.env` carregado):

```bash
cd apps/frontend-transportada && VITE_SMOKE_AUTH_BYPASS=true PLAYWRIGHT_TEST_MATCH=spec-349-panel-prints.smoke.spec.ts bunx playwright test
cd apps/frontend-driver && PLAYWRIGHT_DRIVER_PORT=53112 VITE_DRIVER_APP_URL=http://localhost:53112 VITE_SMOKE_AUTH_BYPASS=true PLAYWRIGHT_TEST_MATCH=nfe-xml-prints.smoke.spec.ts bunx playwright test
```

Os dois specs ficam fora do smoke da CI. O do painel precisa de algo respondendo `/health/live` na porta da API do Playwright (ou `PLAYWRIGHT_REUSE_EXISTING_API_SERVER=true` com a API de pé). A revisão independente (T7) ainda é um passo à parte.

## T8 — staging (02/12/2026)

Validado em **staging** pela API real (deploy de `7c12bbf4f`, T2b incluso) com fixtures fictícias `TESTE-349` (3 clientes e
2 de cadastro, 9 notas, 4 viagens, 2 usuários Keycloak de teste). Método, armadilhas e script: `docs/runbooks/producao.md`
5.63. Saídas em `tmp/ops/saidas/`: `349-t8-staging-run-20261202T002606Z.txt` (CA01–CA03, CA06–CA09),
`349-t8-staging-observe-20261202T002636Z.txt` (CA05), `349-t8-worker-diag-20261202T002645Z.txt` (anexo no bucket),
`349-t8-staging-cleanup-20261202T002700Z.txt` (limpeza). O e-mail não passa pelo Mailpit: sai pelo Resend e só chega ao
endereço de `EMAIL_ALLOWED_RECIPIENTS` (o de teste do Anderson); a prova é `delivery_status = sent` + `provider_email_id`.

| CA   | Resultado                     | Prova                                                                                                                                                                                                                                          |
| ---- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CA01 | passou                        | `GET /trips/:id/nfe-xml-stops`: parada do cliente marcado com `effectiveRequired: true` e o e-mail do cadastro (mascarado)                                                                                                                     |
| CA02 | passou                        | `PUT` com `saveToClient:false`: cliente continua sem marca e sem contato, 1 override na parada; com `saveToClient:true`: contato gravado no cadastro                                                                                           |
| CA03 | passou                        | `POST /me/trips/current/documents/:id/nfe-xml-delivery` (motorista): `201 queued`, depois `sent`; o `GET` mostra a linha `app` com o estado                                                                                                    |
| CA04 | **não exercitado em staging** | só existe o contrato (`group-nfe-xml.contract.ts`, 16 casos, CI). O bot só fala pelo webhook do Evolution (token por empresa) e responde a um número de WhatsApp real; não há simulador. Fica para teste manual do Anderson com o celular dele |
| CA05 | passou                        | worker conferiu o anexo e enviou (`sent`, `provider_email_id`, modelo `nfe.xml-cliente v1`); `xml_sha256` do registro igual ao da nota; leitura direta do bucket: 8.935 bytes e sha256 iguais ao registrado                                    |
| CA06 | passou                        | mesma chave devolve o mesmo `requestId` (1 linha no banco); chave nova com o mesmo destinatário devolve `200 already_sent`; depois de "não enviado" (sem e-mail) o motorista envia digitando e-mail (`201`)                                    |
| CA07 | passou                        | outra viagem: `404` (envio e leitura); nota cancelada: `409 NFE_XML_DOCUMENT_NOT_AUTHORIZED` no app e no painel; 0 envios indevidos                                                                                                            |
| CA08 | passou                        | despacho: cliente marcado com e-mail = 1 envio `auto`/`automation` (`sent`); marcado sem e-mail = `skipped` / `no_recipient`; cliente sem marca e nota cancelada = nada; segundo despacho não duplica                                          |
| CA09 | passou                        | escritório enviou em viagem `completed` (`201`); motorista enviou com a viagem `dispatched`; nenhum bloqueio por status                                                                                                                        |
| CA10 | **pendente (T7)**             | prints reais do painel e do app existem (T4/T5); falta a revisão independente da T7                                                                                                                                                            |

**Bugs de produto encontrados:** nenhum (sem PR de correção). Observações, não bloqueantes:

- Worker: o `catch` do consumidor de e-mail registra só `reason=transient`, sem a causa. Na primeira tentativa a causa
  (bucket de produção inexistente em staging) só apareceu reproduzindo a leitura à mão. Vale logar o código do erro.
- Repetir o `POST` com a **mesma** chave devolve a resposta guardada, com o mesmo `201` e `queued` da primeira vez
  (não `200`); o contrato diz que o `200` é "todos já tinham recebido", que só vale para chave nova.

**Limpeza (feita):** entregas, mensagens e fila de e-mail, chaves de idempotência, viagens, paradas, notas, clientes e contatos
de teste, motorista, vínculos e identidades, usuários `teste349-*` no Keycloak e `directAccessGrantsEnabled` do
`transportada-spa` de volta a `false`. Contagem de linhas por tabela da empresa idêntica à de antes
(`snapshot_diferencas_apos_limpeza: []`). Viagem despachada e `audit_logs` exigiram a transação com
`session_replication_role = replica` só nos ids das fixtures (5.63, item 4). Quatro e-mails de teste foram entregues ao
endereço permitido; nenhum a cliente.

## T7 — revisão independente

A revisão visual independente devolveu "mudanças necessárias". Defeitos e tratamento:

| #   | Defeito                                                                                                                                        | Tratamento                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | App do motorista: "Enviar XML ao cliente" / "Enviar o XML de novo" eram link sublinhado com ícone de compartilhar numa barra com trilho grosso | Corrigido: `Button` de contorno com ícone de envio (como o "Enviar ao cliente" da 279), sem trilho; a linha de estado "XML enviado às HH:MM para N e-mails." segue como texto separado                                                                                                                                                                                                               |
| 2   | Folhas de envio com checkbox/radio nativos (azuis)                                                                                             | Corrigido: `Checkbox` da casa copiado por valor para `frontend-driver/src/components/ui/checkbox.tsx` (ADR-0075 §7, o painel já o tem; o painel não tem radio). O par "Só enviar / Enviar e guardar" virou uma única caixa "Guardar este e-mail no cadastro do cliente" (mesmo comportamento: marcada = `saveToClient`). Vale para as folhas da 349, da 279 e do WhatsApp (que usava a mesma classe) |
| 3   | Rótulos "E-mails do cliente" e "O que fazer com este e-mail?" encostados nas caixas                                                            | Corrigido: espaço sob `.legend` e `.addLabel`; o segundo rótulo saiu com o radio                                                                                                                                                                                                                                                                                                                     |
| 4   | Painel, "editando" desktop: "Guardar esta escolha…" marcada e esmaecida; mobile desmarcada                                                     | Sem bug de produção: o `Editor` inicia `saveToClient=false` e a caixa só fica desabilitada com `isSaving`. O print pegava a transição de 0,14 s da caixa recém-marcada. O gerador agora confirma marcada e habilitada e espera 500 ms; o print novo mostra marcada e nítida nos dois tamanhos                                                                                                        |
| 5   | Mobile: pílula "SÓ NESTA ROTA" e lixeira quebravam abaixo do e-mail longo                                                                      | Corrigido: linha sem quebra, endereço trunca com reticências e `title` com o endereço completo; pílula e lixeira ficam ao lado                                                                                                                                                                                                                                                                       |
| 8/9 | Prints do painel cortados; `timeline-xml-*` cortados à direita                                                                                 | Recapturados com `fullPage: true` (parada da rota e linha do tempo)                                                                                                                                                                                                                                                                                                                                  |

Prints regenerados: `motorista-xml-*` (12), `painel-rota-parada-xml-*` e `painel-rota-parada-xml-editando-*` (8), `timeline-xml-*` (4); e, na 279, `2-folha-com-emails-guardados-375.png`, `3-adicionar-email-enviar-e-guardar-375.png`, `4-resultado-do-envio-375.png`, `5-email-invalido-375.png`, `6-sem-sinal-na-fila-375.png` (a folha mudou). O spec da 279 foi ajustado para a caixa nova.

Pendente: no spec de prints da 279, três cenários já falhavam antes desta correção e seguem iguais (cartão com 4 botões em vez de 2; tipo `off`; faixa da conversa) — seus prints não foram regenerados. Ainda na mobile, o endereço truncado fica curto ao lado da pílula larga.

### T7 — segunda rodada

Nova revisão visual pediu três ajustes, todos corrigidos e com os prints regenerados:

- Painel, mobile: o e-mail digitado só nesta rota aparecia truncado (`compr…`). Agora o endereço ocupa a linha inteira (quebra com `overflow-wrap: anywhere`) e a pílula "Só nesta rota" e a lixeira ficam na linha de baixo; a lixeira tem alvo de toque de 44×44 px. A partir de 40rem (desktop) a linha continua única, como antes.
- App do motorista, estado enviado: "e-mails" não quebra mais no hífen (hífen não separável U+2011 nas quatro frases `state.queued_*` e `state.sent_*`; o spec de prints usa o mesmo caractere).
- App do motorista, folha de envio: o aviso "O cliente já tem e-mail cadastrado…" saiu de cima da caixa "Guardar este e-mail no cadastro do cliente" e fica logo abaixo da lista de e-mails do cliente, antes de "Outro e-mail do cliente".

Prints regenerados: `painel-rota-parada-xml-editando-{desktop,mobile}-{light,dark}.png`, `motorista-xml-folha-{desktop,mobile}-{light,dark}.png`, `motorista-xml-enviado-mobile-{light,dark}.png` (o desktop do enviado não mudou).

## Pendências fora da 349

Pré-existentes, achadas na revisão T7, fora do escopo desta spec:

- 2026-12-01 — Mobile: a tabela de clientes fica cortada em `DeliveryClientWorkspace.page.tsx`.
- 2026-12-01 — O textarea "Observações" do cadastro do cliente tem estilo diferente dos demais campos.

## Correções pós-T8 (02/12/2026)

As duas observações da T8 viraram correção, com teste escrito antes (vermelho) e depois verde.

- **Idempotência (api):** a mesma chave repetida agora responde `200` com o pedido guardado (mesmo `requestId` e estados);
  `201` só na criação. O caso de uso marca `replayed: true` no retorno do replay e a rota o retira do corpo (contrato
  de resposta intacto). O bot (T6) e a automação usam o mesmo caso de uso e só leem `results`, sem mudança.
  Testes: `routes.contract.ts` (200 sem `replayed` no corpo), `send-use-case.contract.ts` e `nfe-xml-delivery-send.integration.ts`.
- **Log e classificação (worker):** o `catch` do consumidor de e-mail passa a registrar `errorName` e `errorCode` (código
  estável do provedor, ex.: `OBJECT_STORAGE_UNAVAILABLE`), nunca a mensagem (que pode ter endereço ou chave de objeto).
  Bucket ou chave que o provedor recusa (`OBJECT_STORAGE_INVALID_BUCKET`/`_INVALID_KEY`) deixou de ser "transitório":
  a leitura do anexo devolve `undefined`, o envio falha uma vez com `attachment_unavailable` e o registro fica "não
  enviado" com `xml_unavailable` (motivo já exibido à equipe). Objeto inexistente (`NoSuchKey`/`NotFound`/`NoSuchBucket`)
  já era permanente via `head`. Indisponibilidade do bucket continua transitória. Limite: o provedor converte qualquer
  outra falha em `OBJECT_STORAGE_UNAVAILABLE`, então a causa fina de rede/permissão segue fora do alcance do worker.
  Testes: `attachment-storage-failure.contract.ts` e `outbound-consumer.contract.ts`.

## Correções do e-mail (pós-T8)

E-mail de teste de staging ("NF-e 349002") mostrou três defeitos no corpo e no envelope:

| #   | Defeito                                                                                  | Correção                                                                                                                                                                                                                                                                                                                        |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | "Fale com o escritório: ." (`contatoEscritorio` vazio)                                   | `findOfficeContact` lê o e-mail/telefone cadastrados da empresa; sem nenhum, cai no remetente do e-mail da contratante (`contractor_mail_settings.sender_address`); a política ainda troca valor vazio pelo nome da transportadora. Teste: `mail-policy.contract.ts`.                                                           |
| 2   | "entregue por {{motorista}} em {{data}}" era falso no envio automático no despacho       | Texto: "Segue em anexo o XML da NF-e {{nota}}, da carga transportada por {{transportadora}}. Enviado em {{data}}." Vale nas três origens. `motorista` saiu do catálogo de variáveis (única lista, a do editor); `data` passa a ser a data do envio.                                                                             |
| 3   | Staging não se anunciava (regra global `generic-products.md` §7, `feature-review.md` §9) | Não existia no pipeline. Worker, `send-contractor-mail-outbound-message.use-case.ts`: com `APP_ENV` diferente de `production`, "[Teste]" no assunto e no nome do remetente e a faixa "🚧 Ambiente de homologação — dados de teste" no HTML e no texto, nos dois transportes. Testes: `outbound-homologation-marks.contract.ts`. |

Gates: `tsc` da API e do worker, `bun test` de `nfe-xml-delivery` (108) e `contractor-mail` (261), eslint e prettier nos arquivos alterados. A resposta automática de recibo de XML (`nfe-xml-receipts`) tem envio próprio e não passa por este pipeline.
