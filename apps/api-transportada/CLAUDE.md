## api-transportada

Histórico completo, medições datadas e narrativas de defeitos: `docs/ai-context/api-transportada.md`
(referenciado abaixo como "docs/ai-context § <início da frase em negrito>" — use grep pelo trecho
citado para achar o parágrafo exato).

Módulo de domínio = até 4 camadas em `src/<modulo>/`:

- `presentation/` — `*.routes.ts` (`defineRoute`), `*.schema.ts` (Zod). Única camada que vê
  `Request`/`Response`.
- `application/` — `*.use-case.ts`, `*.service.ts`, `*.port.ts`.
- `domain/` — regras puras, `*.error.ts`, `*.policy.ts`. Sem I/O.
- `infrastructure/` — `drizzle-*.repository.ts`, `*.mapper.ts`, `*.gateway.ts`.

Módulos: `addresses`, `address-correction`, `billing`, `business-calendar`, `cargo-receiving`, `companies`, `contractor-mail`,
`contractor-portal`, `cte-batches`, `cte-issuance`, `cte-profiles`, `fleet`, `freight`,
`freight-calculations`, `freight-regions`, `freight-rules`, `identity`, `mdfe-manifests`,
`nfe-documents`, `nfe-imports`, `nfse-callbacks`, `nfse-invoices`, `nfse-profiles`, `notification`,
`occurrence-conversation`, `operations`, `routing`, `storage`, `trips`, `view-preferences`,
`whatsapp-commands`, `health`.
Transversais: `config`, `database`, `http`, `logging`, `observability`, `server`, `shared`.

⚠️ **O pedido de correção de endereço (`address-correction/`) nunca edita `nfe_addresses` nem o XML**
— é um registro à parte (`address_correction_requests`), e a contratante é sempre resolvida pelo CNPJ
do emitente dentro da `companyId` do token, nunca do payload (spec 150).

⚠️ **O envio de e-mail à contratante não depende de `contractor_mail_settings.status`** — depende de
`sending_verified_at` (lista de verificação) e de existir um `contractor_mail_templates` ativo do
tipo (spec 150 T401/T402, `resolveMailSendReadiness`). ⚠️ **Rota que dispara e-mail declara
`rateLimit: { store: 'postgres', scope, maxRequests, windowSeconds }`** e aparece em
`test/rate-limited-routes.contract.test.ts` — hoje só as duas de `contractor-mail` (spec 150 T406).

**E-mails do cliente de entrega** (spec 279 T2): `GET|POST /delivery-clients/:taxId/emails` e `PATCH|DELETE …/:emailId` (`fleet.read`/`fleet.manage`), tipos em `shared/delivery-client-email.constant.ts`. A resposta só leva `addressMasked`; o endereço em claro fica no banco e no corpo do `POST`. A escrita trava o cliente (`FOR UPDATE`) para o limite de 10 por tipo (`422`) e a duplicata (`409`) valerem sob concorrência, e audita (`delivery-client-email.*`, endereço mascarado) na mesma transação. Detalhe: `specs/279-*/evidence.md` § T2.

**Contatos do cliente, uma tabela só** (spec 281 T3b): a tabela da 279 virou `delivery_client_contacts` (`channel` `email` | `whatsapp`, número em E.164, `source_occurrence_id`) e o tipo de ocorrência ganhou `client_channel` (`off`/`email`/`whatsapp`/`both`, padrão `email`: nada da 279 muda). ⚠️ `delivery_client_emails` agora é uma **visão** só das linhas `email`, para a API e o worker antigos atravessarem o deploy; código novo lê a tabela e filtra `channel = 'email'`, nunca a visão. Ela sai numa migration futura, depois que a 281 chegar à `main`. Detalhe: `specs/281-*/evidence.md` § T3b.

**WhatsApp pelo Evolution — configuração e QR** (spec 281 T4): tabela `whatsapp_evolution_settings` (uma por empresa, ao lado do `whatsapp_channels` da Meta), rotas `GET|PUT /company-settings/whatsapp-evolution`, `GET …/connection` e `POST …/qr` (`settings.manage`). A chave da instância vai selada (AAD `transportada:whatsapp-evolution:v1:${companyId}:${settingsId}`) e **nunca** sai da API: a resposta só leva `apiKeyConfigured`, e o QR é pedido ao Evolution pela API (`evolution-connection.gateway.ts`, pacote `@adatechnology/evolution-whatsapp-provider`) e devolvido com `cache-control: no-store`; a tela renova no ritmo de `refreshAfterSeconds` até o estado virar `open`. Ligar exige `acknowledgeRisk` (RF7; o CHECK do banco também recusa `active` sem o aviso). O endereço digitado passa por `evolution-base-url.policy.ts` (origem pública em https, ou http só em `*.railway.internal`; sem IP, localhost, caminho nem usuário) por ser SSRF. Auditoria em `audit_logs` (`whatsapp-evolution.settings.saved|connection.changed|qr.requested`), só com nomes de campo e estado, nunca valor, chave ou QR.

**Boleto por WhatsApp ao cliente** (spec 281 T5): alvo `client_boleto_whatsapp` em `occurrence_contractor_reply_deliveries` (número **E.164** no `address`, `provider_message_id` único por empresa = `key.id` do Evolution). Rotas `POST /trip-occurrences/:id/contractor-reply/whatsapp-delivery` (`contactIds` do cadastro `delivery_client_contacts` canal `whatsapp` tipo `boleto` e/ou `number` digitado, `save`; `Idempotency-Key`), `POST …/whatsapp-deliveries/:deliveryId/resend` ("Tentar de novo"/"Reenviar", `Idempotency-Key`), `GET …/whatsapp-options` (`occurrences.resolve`/`fleet.read`) e, no app, `GET|POST /me/trips/current/occurrences/:id/client-boleto-whatsapp[/send]`. Exige `client_channel` `whatsapp`/`both` e o Evolution `active`; senão `409 OCCURRENCE_CLIENT_WHATSAPP_OFF`, `404 WHATSAPP_EVOLUTION_NOT_CONFIGURED` ou `409 WHATSAPP_EVOLUTION_DISABLED` — **todo erro `WHATSAPP_*` quer dizer "ofereça o e-mail"**. ⚠️ Duas fases: a reserva (`queued`, `audit_logs` `contractor-reply.whatsapp-delivery.requested` com número mascarado) numa transação com o retorno travado; a chamada ao Evolution **fora** dela (`evolution-document-sender.gateway.ts`), fechada em `sent` — com o aviso `client_boleto_whatsapp_sent` na conversa do motorista, canal `whatsapp`, com o `provider_message_id` para o webhook da T6 — ou `failed` (`whatsapp_number_not_found` 400, `whatsapp_disconnected` 401/403/404/rede ou instância fora do `open`, `send_failed` 5xx, `attachment_too_large_for_whatsapp` > 25 MB). Se o fechamento falhar depois do envio, a entrega fica `queued` de propósito (nunca vira "Tentar de novo"). Idempotente por (retorno, anexo, número); teto de 5 por ocorrência, 6 tentativas por número e o `daily_cap` da empresa no dia de Brasília (`429 WHATSAPP_DAILY_CAP_REACHED`). Número normalizado em `contractor-reply-whatsapp-number.policy.ts` (DDI 55 quando falta) e só sai mascarado (`+55 ••••8888`). Detalhe: `specs/281-*/evidence.md` § T5.

**WhatsApp pelo Evolution — webhook** (spec 281 T6): `POST /public/whatsapp-evolution/:webhookId` (anônima, id opaco) recebe o Evolution da empresa. O Evolution **não assina o corpo**: a prova é o segredo por empresa no cabeçalho `x-transportada-webhook-token`, gerado pela API, selado em `whatsapp_evolution_settings.webhook_secret_envelope` (AAD `transportada:whatsapp-evolution-webhook:v1:…`, diferente do da chave) e comparado em tempo constante; id desconhecido, envelope que não abre e segredo errado dão o mesmo 401 sem corpo, e o resto é 200. Só depois disso o corpo vira dado, e o `instance` do evento tem de ser o configurado. Mensagem (`messages.upsert`, só chat de pessoa, nunca a própria) passa pela política `evolution-attribution.policy.ts`: resposta citando uma mensagem da conversa (motorista dela, contato com aceite, ou **o número a que a entrega do aviso foi feita** — `system_notice.deliveryId` → `occurrence_contractor_reply_deliveries.address`, gravado pela T5), única conversa aberta do contato, e todo o resto em `occurrence_conversation_unassigned` (nada é recusado; teto por número no serviço). Gravação idempotente pelo `unique` de `provider_message_id` no canal `whatsapp`, como a Meta. Status (`messages.update`: enviada/entregue/lida/falhou) vai por `applyProviderMessageStatus`, que só avança; conexão (`connection.update`) grava o último estado; toda entrega autenticada grava `last_webhook_at`. O webhook é apontado pela API (`setWebhook` do SDK) no primeiro QR da instância ativa e de novo depois que endereço, instância ou chave mudam; `POST /company-settings/whatsapp-evolution/webhook` (`settings.manage`) aponta de novo **trocando o segredo**. Sem `API_PUBLIC_URL` receber funciona, apontar é recusado (`WHATSAPP_EVOLUTION_WEBHOOK_URL_MISSING`). Log só com empresa, contagens e motivo.

**Linha do tempo do boleto por WhatsApp** (spec 281 T9): cada tentativa do alvo `client_boleto_whatsapp` entra na linha do tempo da ocorrência como `contractor.client.whatsapp` (status e motivo, sem número, texto nem anexo). Ela não muda etapa; só `sent` é marco. A consulta é `listClientWhatsappSources` em `trip-occurrence-timeline.query.ts`, com o mesmo `reply_id` do retorno. O painel lê o tipo em `tripOccurrenceTimeline.service.ts`; o motivo de falha é o da lista de motivos do cliente, espelhada no painel.

**O grupo de WhatsApp do motorista, 1 para 1** (spec 292 T1): tabela `fleet_driver_whatsapp_groups` (`group_jid` `…@g.us` + `group_name` só rótulo), com `unique (company_id, driver_id)` e `unique (company_id, group_jid)` — o grupo é a identidade do motorista para o bot, então um grupo nunca está em dois motoristas (`409 FLEET_DRIVER_WHATSAPP_GROUP_TAKEN`, também sob concorrência: o unique decide) e apagar a ficha apaga o vínculo (cascade). Rotas `GET|PUT|DELETE /fleet/drivers/:id/whatsapp-group` (`fleet.read` / `fleet.manage`, auditadas em `audit_logs`) e `GET /fleet/whatsapp-groups` (`fleet.manage`): a lista de grupos do número conectado (`listGroups` do gateway → `GET /group/fetchAllGroups/{instância}?getParticipants=false`), cada um com o motorista dono quando já tem. Evolution sem configuração/desligado/fora do ar: `404 WHATSAPP_EVOLUTION_NOT_CONFIGURED`, `409 WHATSAPP_EVOLUTION_DISABLED`, `502 WHATSAPP_EVOLUTION_UNREACHABLE`. A política de refresh do staging é `keep`. Quem lê o grupo para atender (webhook, T3) vem depois.

**O aviso de ocorrência no grupo da contratante** (spec 318, etapa API): `contractor_occurrence_channels` (canal `email` padrão | `whatsapp_group`, grupo, número marcado, `email_fallback`). Com o canal de grupo, o aviso automático (`send-automatic-occurrence-mail.use-case.ts`) posta no grupo pelo Evolution da empresa com a marca (`sendEvolutionTextWithMention`) e **não** manda e-mail; falha passageira repete na hora (3x), a reserva por e-mail sai com `email_fallback`, e o resultado mora em `idempotency_records` (operação `occurrence-contractor-group.send`, chave `occurrence-auto-mail:<id>`) — é dele que saem a idempotência, a linha do tempo (`contractor.group.whatsapp`) e o filtro da varredura do worker (`failed` volta à fila). Texto: versão `whatsapp` da chave do tipo, senão `ocorrencia.contratante-grupo` em Notificações, com lista fechada de variáveis (`contractor-occurrence-group.policy.ts`: contratante, cliente, endereço de entrega, valor da nota e vencimento pedido entram desde 11/11/2026; nunca CPF, CNPJ nem telefone). RF5: um grupo tem um dono só, motorista ou contratante — as duas escritas tomam `lockWhatsappGroupIdentity` e conferem a outra tabela (`409 CONTRACTOR_OCCURRENCE_GROUP_TAKEN` / `FLEET_DRIVER_WHATSAPP_GROUP_TAKEN_BY_CONTRACTOR`). Rotas `GET|PUT /contractors/:id/occurrence-channel`, `POST …/test` (balde Postgres próprio) e `GET /contractor-occurrence-channels/whatsapp-groups`, todas `settings.manage`.

**O bot atende no grupo do motorista** (spec 292 T3–T5, só Evolution). O webhook lê grupo: lista de permissão pelo grupo da ficha (`findDriverByGroup`, antes de qualquer chamada ao Evolution), marcação do bot por número **e por `@lid`** (traduzido por `GET /group/participants`, cache em memória; o SDK 0.3.0 só casa por número) e a regra do dono (`decideGroupMessage`). A sessão (`whatsapp_group_requests`, um aberto por grupo pelo índice único parcial, prazo `group_request_timeout_seconds`) encadeia o fluxo `createGroupOccurrenceFlow`: nota → tipo (`isOfferedToDriver`, só ativo) → observação → confirmação → `registerDriverOccurrence` com o autor = conta do motorista do grupo. Resposta ao grupo sai fora do webhook (`createEvolutionGroupReplySender`), no ritmo da 289. Runbook: `docs/runbooks/evolution-staging.md`.

**O bot atende o motorista no chat direto** (spec 308 T2, só Evolution): o 1:1 de motorista ativo (`findActiveDriverByPhone`, ficha única pelo telefone) vai ao `receiveDirect` do `groupInbound` como "grupo de um só" (`<número>@s.whatsapp.net`): sem marcação, sem frase de chamada, sem `lidDirectory`, e o `createEvolutionGroupReplySender` não marca ninguém fora de `@g.us`. Fica no painel (`receiveMessage`) quem não é motorista e a citação que casa numa conversa (`quotesConversation`); o teto é o mesmo balde do painel (`consumeDirectLimit`). Runbook: `docs/runbooks/evolution-staging.md`.

**O atendente assume o chat do bot** (spec 319 T2, só domínio e tabelas por enquanto): módulo `whatsapp-inbox/`, separado da ocorrência (RF8, contrato `test/whatsapp-inbox/separation.contract.ts`). `whatsapp_chats` (um por empresa e JID: `…@g.us` ou `<número>@s.whatsapp.net`, **nunca `@lid`**; `state` `bot`|`operator`, dono e vencimento obrigatórios quando assumido) e `whatsapp_chat_messages` (autor `driver`/`member`/`bot`/`operator`/`phone`, `provider_message_id` único por empresa, status que só avança). Assumir é um `UPDATE … WHERE` atômico (o segundo atendente recebe `409 WHATSAPP_CHAT_ALREADY_TAKEN_OVER` com quem segura); vencido conta como `bot` já na leitura (`resolveWhatsAppChatAttendance`) e o lote grava `expired` (`expireDue`). Prazo por empresa em `whatsapp_evolution_settings.chat_takeover_timeout_seconds` (padrão 1800). Quem chama: `createWhatsAppChatTakeoverService`. Detalhe e o uso por task: `specs/319-*/evidence.md` § T2. **A guarda (T3, RF2)** é `createWhatsAppChatTakeoverGuard` (`holdIfTakenOver`): chat assumido não chega ao bot, só grava a mensagem recebida (`driver`/`member`). No grupo ela roda dentro de `groupInbound.receive`, logo depois da lista de permissão (antes do áudio, da mídia e do Evolution); no privado, em `routeDirect`, só para motorista, depois da citação da ocorrência e **antes** do teto. Desfecho `taken_over`, contado em `takenOver`. Falha ao perguntar quem atende segue com o bot; falha ao gravar mantém o bot calado. Detalhe: § T3.

**O bot ouve áudio, mas só segue com confirmação** (spec 292 T9): `whatsapp/application/whatsapp-bot-audio.service.ts` responde "estou escutando", baixa o áudio, manda transcrever ao worker (`worker-bot-audio-transcriber.gateway.ts` → `POST /internal/bot-audio-transcriptions`, `WORKER_INTERNAL_URL` + `BOT_AUDIO_TRANSCRIPTION_TOKEN`; sem os dois o bot diz que não ouve áudio) e mostra o texto com 1 Sim / 2 Não. "1" reentra no fluxo como texto digitado; o pendente é da memória do processo (10 min, uma réplica). No grupo só ouve quem tem o pedido aberto ou o áudio que cita o bot (`readGroupAudio`); no individual da Meta, todo número vinculado. Nunca loga o texto. Frase de chamada (`WHATSAPP_BOT_WAKE_PHRASE`, `domain/bot-wake-phrase.policy.ts`): áudio no grupo sem `@` é transcrito calado (`bot.listen`) e, sem a frase, descartado sem resposta; com ela, o resto vira `bot.offer`. Runbook: `docs/runbooks/evolution-staging.md`.

**A foto sem "entreguei" é lida como canhoto** (spec 294 T4.8, ADR 0113 §5): `whatsapp-commands/application/whatsapp-canhoto-recognition.service.ts` (decisão em `domain/whatsapp-canhoto-recognition.policy.ts`) manda a foto ao OCR local do worker (`worker-canhoto-reader.gateway.ts` → `POST /internal/bot-canhoto-reads`, mesmo token do áudio) com as notas abertas do motorista. Exato e único liga ao canhoto da nota (`receiveCanhotoPhoto`, mesma baixa e mesmo `pending` de sempre); aproximado, ambíguo ou sem número pergunta, com a foto esperando no bucket privado (`whatsapp_canhoto_questions`, uma por motorista, vence em 30 min). Entra pela fachada `combineWhatsAppDriverCollections`, então grupo e individual herdam. `CANHOTO_OCR_ENABLED` (`isCanhotoOcrEnabled`): ligado fora de produção, desligado em produção; rota ausente no worker = foto calada. Nunca guarda nem loga o texto lido.

**Os eventos da entrega pelo WhatsApp passam por uma camada só** (spec 293 T11): `whatsapp-commands/application/whatsapp-driver-events.service.ts` (saí, cheguei, entreguei, devolvi, ocorrência) recebe motorista, conta e nota/parada e devolve um resultado tipado (`registered` com os detalhes da baixa, `already_registered` ou `refused` com o motivo: portão de estado, nota/parada fora da viagem, outra parada a caminho, campo exigido pelo tipo, motorista sem ficha ou sem acesso). As portas são as funções das rotas `/me` com `channel: 'whatsapp'` (`whatsappDriverEventPorts` em `main.ts`); erro que não é de negócio sobe. A conversa individual (`register-driver-flow-actions.ts`) e o grupo (`whatsapp-group-occurrence.adapter.ts`) já chamam por ela. ⚠️ **As falas ficam em `whatsapp-driver-event-speech.service.ts`**, com duas plateias: `driver` (as frases da 144) e `group` (chaves `group*` do catálogo editável: só o número da nota, nunca nome, endereço, documento nem valor). Saí/cheguei miram a parada por `whatsapp-driver-stop.policy.ts` (a caminho vence; senão as pendentes na ordem do roteiro; a parada é citada pela primeira NF). Ainda não ligados aos canais: saí/cheguei (T12/T14) e o lançamento por outro membro do grupo como evento do escritório (T13).

**A entrega pelo WhatsApp colhe as provas antes da baixa** (spec 293 T15): `whatsapp-delivery-preparation.service.ts` abre a entrega em preparo da nota (`whatsapp_delivery_preparations`, uma `open` por nota pelo índice único parcial) e pergunta só o que `resolveDeliveryProofChecklist` tira da configuração resolvida do comprovante (`resolveProofFieldSettings`, a mesma do app): `off` nunca, `optional` uma vez com "pular", `required` insiste, localização só oferecida, assinatura obrigatória manda ao app. Faltou obrigatório, não fecha. Completo: 1/2, baixa pela camada T11 (chave `whatsapp-delivery-preparation:<id>`) e as fotos viram comprovante pelo `attachDeliveryProof` (`variant: 'original'`). As provas valem do grupo ou do individual, ligadas pela nota. No grupo, a foto/localização do motorista (telefone da ficha) entra por `handleMedia` da porta do grupo (`readGroupMedia` lê o corpo cru; o SDK 0.3.0 só lê texto). ⚠️ As falas (`whatsapp-delivery-proof-speech.constant.ts`) nunca levam dado do cliente nem o nome de quem recebeu. Runbook: `docs/runbooks/evolution-staging.md`.

**A ocorrência que pede foto, número ou valor é colhida, não recusada** (spec 293 T15): `whatsapp-occurrence-draft.service.ts` abre a ocorrência em coleta (`whatsapp_occurrence_drafts`, uma `open` por motorista) quando `resolveOccurrenceDraftChecklist`, sobre a exigência efetiva do app (`resolveDocumentOccurrenceRequirements`), pede foto, número do documento do cliente ou valor pago **da ocorrência**; assinatura, produtos e valor por item obrigatórios ficam no app (`begin` devolve `null` e o canal segue a recusa de sempre). Completa, registra pela camada T11 com `attachmentObjectIds`/`referenceNumber`/`declaredAmount` (chave `whatsapp-occurrence-draft:<id>`). A foto vira upload confirmado de ocorrência pelo mesmo `confirmOccurrenceUpload` (`whatsapp-occurrence-photo.adapter.ts`, reduz a JPEG acima de 512 KiB). Os canais só falam com `combineWhatsAppDriverCollections`, que manda foto e texto para a coleta certa (ocorrência que pede aquilo, senão entrega em preparo). Runbook: `docs/runbooks/evolution-staging.md`.

**O IP do cliente vem do salto conhecido** (ADR-0076 §6, spec 191): `createClientIpResolver` lê só o
cabeçalho de `CLIENT_IP_SOURCE` — padrão `x-real-ip`, que o edge do Railway sobrescreve (medido).
Nunca o começo de `x-forwarded-for`, que é do cliente; `cf-connecting-ip` só com Cloudflare
obrigatória (hoje ela é só DNS). Ausente ou não-IP vira o balde único `unknown`. O resolvedor do
ambiente é **injetado** (`resolveClientIp` nas dependências da rota) em todo ponto que grava IP em
trilha ou chaveia limite — nenhuma rota importa um resolvedor próprio. O limitador em memória tem
teto de 50 000 baldes.

Fluxo de request: `src/main.ts` (composition root) → `server/server.service.ts` (`Bun.serve`, limite
2 MiB) → `http/request-handler.service.ts` (correlation-id, 1 MiB → 413, CORS) →
`http/router.service.ts`: autentica → `matchRoute` → `tenantContext.resolveCompany` → `authorize` →
`route.execute` → `parse` (Zod) → `handle` → use-case → repositório.

O CORS (`applyCorsHeaders`) expõe `access-control-expose-headers: Date, Retry-After, Content-Disposition`
(`CORS_EXPOSE_HEADERS` em `src/shared/api.constant.ts`) só à origem permitida: sem `Date` o app do motorista não lê o
relógio da resposta e o desvio (spec 234) nunca é medido; sem `Content-Disposition` todo download (CT-e XML/ZIP,
relatórios, PDFs) perde o nome que o servidor decidiu, porque painel e API são origens diferentes — sem erro nenhum, só
o nome de fallback. Rota nova que devolve cabeçalho que o cliente lê entre origens entra nessa lista. Contrato da lista
exata em `test/cors.contract.test.ts`; o smoke do CT-e do painel lê o valor deste arquivo em vez de fingi-lo.

**Expurgo de posição por empresa** (spec 239): tabela `company_location_retention_settings`, rotas
`GET`/`PUT /company-settings/location-retention` (`settings.manage`), carência 24 h, `retention_days 30–90`. Detalhe:
docs/ai-context/api-transportada.md § "Spec 239" e `docs/SECURITY.md` § "2026-10-02".

**Multi-tenant:** Bearer JWT (Keycloak/JWKS) → identidade externa por issuer+subject →
`tenantContext.resolveCompany` busca membership ativo; sem membership → 403. Todo repositório recebe
`context.companyId` e filtra por ele. Testes de isolamento em
`test/*-schema/tenant-safety.contract.ts` são **obrigatórios** em qualquer mudança de query.

**Dias úteis por cidade** (spec 238 T1.1, ADR-0096): `src/business-calendar/domain/` — política pura
(`buildBusinessCalendar`, `isBusinessDay`, `explainDay`, `addBusinessDays`, `countBusinessDays`), datas civis em texto,
sem relógio nem fuso, recusa tipada `BUSINESS_CALENDAR_*`. Detalhe: docs/ai-context § "Spec 238 T1.1".
Dado do calendário (T1.2, ADR-0096 §5): `municipal_holiday_rules` (regra "todo ano"), `state_holidays`,
`company_business_calendar_settings`; `municipal_holidays` só com datas fixas e `kind`/`source_rule_id`. UFs e vocabulário
em `src/shared/business-calendar.constant.ts` (o schema não importa de domínio). CHECK aceita NULL: exija `is not null`
à parte. Detalhe: docs/ai-context § "Spec 238 T1.2".
Escrita e rotas (T1.3, ADR-0096 §6): regra "todo ano" gera as datas fixas de 10 anos (`DO NOTHING`; 29/02 só nos
bissextos; sem rotina, `POST /municipal-holiday-rules/materializations` completa o horizonte); a digitada vence e a gerada só
se mexe pela regra (409). `loadRules` lê as digitadas (`source_rule_id IS NULL`), nunca as geradas. Rotas
`/municipal-holiday-rules`, `/state-holidays`, `/company-settings/business-calendar` e as antigas `/municipal-holidays`
(`settings.manage` para escrever; auditoria na mesma transação, lock por empresa). Sem OpenAPI nesta API. Detalhe:
docs/ai-context § "Spec 238 T1.3".
Correções da revisão (T1.3b): `POST /municipal-holidays` devolve `adoptedFromRuleId`; `PATCH`/`GET` da regra devolvem
`typedHolidaysKept` (a digitada que a regra não conhece mais); editar a regra só apaga as geradas do ano corrente em diante;
auditoria só quando muda; `POST /state-holidays` idêntico é 200. A migration foi editada no lugar (não publicada) e os
comandos de `municipal_holidays` vão no fim do lote. Detalhe: docs/ai-context § "Spec 238 T1.3b".
Feriados da FeriadosAPI (spec 252 T2.2, ADR-0100 §3): migration `20261009040622_holiday_provider_import` — cache **global** do
fornecedor (`holiday_provider_fetches`/`_entries`/`_monthly_usage`, sem `company_id`, nunca por rota), demanda/cursor/supressões
por empresa (`holiday_import_cities`, `company_holiday_import_settings`, `holiday_import_suppressions`) e `provider_entry_id`
em `municipal_holidays`/`state_holidays` (nunca junto com `source_rule_id`; no estadual só `once`). Todo nome de constraint
é explícito (o da FK do municipal teria 67 bytes). A rotina `holiday.provider.pull` nasce **pausada de fábrica** em
`job_schedules`. O `rollback.sql` **recusa** com feriado importado, supressão ou execução aberta. ⚠️ A CHECK de `job` do schema
vem do catálogo TS: o snapshot da migration já traz o nome novo, então o contrato `schema-snapshot` fica vermelho até a T2.3
pôr `holiday.provider.pull` nas quatro cópias — a migration só vai ao ar com o catálogo. Detalhe: `specs/252-*/evidence.md` § T2.2.
`nfe_addresses` tem índice `nfe_addresses_company_participant_idx (company_id, participant_id)` em migration **própria** (`20261009160300_nfe_addresses_participant_index`, só staging autorizada): a FK composta não indexa o lado filho. ⚠️ Em **produção**, criar o índice antes `CONCURRENTLY` à mão (a migration usa `IF NOT EXISTS`, recusa índice INVÁLIDO e vira no-op); o migrador roda em transação e não aceita `CONCURRENTLY`. Planos e passos: `specs/252-*/evidence.md` § "Índice de nfe_addresses".
Gestão da importação (T4.1, ADR-0100 §4): a linha importada (`provider_entry_id` preenchido) **não é digitada**. `POST` na mesma data
e `PATCH` de nome/tipo a **adotam** (zeram `provider_entry_id`; `isSameTypedHoliday` nunca vale para ela; estadual igual, `POST` devolve 200; **mudar a data**
da estadual importada é `409 HOLIDAY_IMPORT_DATE_LOCKED`); `DELETE`
a **desliga** (`holiday-import-disable.support.ts`: apaga a linha, grava `holiday_import_suppressions`, audita `holiday-import.disabled`,
regenera a data da regra do dia; `409 HOLIDAY_IMPORT_PAST_DATE` antes de hoje, D7). **Todo `DELETE` de digitada/adotada com data ≥ hoje também grava a supressão**
(`suppressDeleted*Holiday`, `suppressionId` na auditoria; data passada, `yearly` e código fora do padrão do cache não gravam). `remove` recebe `today` (dia civil de São Paulo, do
relógio injetado — `resolveToday`) além de `currentYear`. `typedHolidaysKept` conta só `provider_entry_id IS NULL`. Rotas novas
`/holiday-imports/{status,cities,suppressions}` (`settings.manage`, ler e escrever; `POST` desliga por `{ holidayId, scope }` `.strict()`,
`DELETE …/suppressions/:id` restaura — a data volta na próxima execução diária, a API não relê o cache; `GET /suppressions` e `/cities` paginadas, `/status` sem query,
`removedByProvider` = `{ items ≤ 200, truncated }`, `lastRun` = `{ outcome, finishedAt } | null` (último ciclo ENCERRADO de `holiday.provider.pull`, lido de `job_executions` em
`holiday-import-last-run.query.ts` — só o desfecho do catálogo e a data, nunca contador, erro nem correlação) e `pairs.planRestricted` (pares da empresa com
`last_error_code = 'provider_plan_restricted'`, subconjunto de `failed`); **removidos e supressões listam só `holiday_on >= hoje`** — dia civil de São Paulo do relógio injetado —,
porque desligar data passada é sempre 409 e restaurá-la prometeria o que a D7 nunca cumpre; o total da supressão conta só o que aparece). ⚠️ **As três tabelas globais do cache só
são importadas por `holiday-import-status.query.ts`, `holiday-import-removed.query.ts` e `holiday-import-usage.query.ts`** (contrato
`test/business-calendar-schema/holiday-import-global-isolation.contract.ts`): rota, repositório de escrita e qualquer outro módulo
que as importe reprova. `GET`, `POST` e `PATCH` de `/municipal-holidays` e `/state-holidays` devolvem `origin: 'typed' | 'imported'` em cada feriado (`imported` =
`provider_entry_id` preenchido; `typed` no resto, a gerada por regra e a adotada inclusive — a gerada segue distinta por `generatedByRuleId`); o id
do cache nunca sai. ⚠️ **Regra de ordem de publicação: a API com `origin` NÃO vai antes do painel da T5.2** (cumprida em staging em 2026-10-09: painel `9d8e285d9`,
depois a API `c315477a3`; **em produção vale de novo**: no `deploy.yml` o `deploy-frontend` tem `needs: deploy-api`, então um único PR `staging → main` sobe a API antes do painel e abre uma janela em que a aba Calendário de produção recusa as listas; o painel vai num PR antes, ou a janela é aceita por decisão do usuário). Os guardas do painel
publicado (`businessCalendarGuards.validation.ts`) são de chaves **exatas** e recusariam a resposta com a chave nova; o painel da T5.2 aceita
`origin` como opcional. Publicar: painel, depois API. Detalhe: docs/ai-context § "Spec 252 — `origin` nas listas". ⚠️ **`lastRun` e `pairs.planRestricted` seguem a mesma regra:** o painel
publicado tem guardas de chaves exatas do `status`, então o painel com os campos opcionais (cartão de status honesto) vai ANTES da API.
O aviso de feriado (T4.2, ADR-0100 §6): `HolidayReason` e as regras do calendário ganham `origin` (`code|typed|rule|imported`; regra sem origem
vale `typed`; o mapper lê `provider_entry_id` — importada — e a regra "todo ano" é `rule`; o filtro de `readTypedHolidays` não muda).
`holiday-warning.policy.ts` (pura) avisa o dia que fecha **por feriado** (domingo, e sábado quando não é útil, são o aviso de fim de semana
que já existe) no formato **`{ date, cityIbgeCode: number, cityName?, reasons: [{ name, origin, scope }] }`** — o painel e o app do motorista
já validam exatamente isto: `cityIbgeCode` **numérico**, `cityName` **ausente** (nunca `null` nem `""`) e o nome do nacional é a chave estável
(`christmas`). `holiday-warning.reader.ts` (`readHolidayWarnings`) custa as **4 leituras do calendário em série, uma vez só** para todas as
cidades, ou **+0** com `knownCalendars` que cubram os anos (recusa tipada por cidade em `refusals`, nunca derruba as outras); **descarta o item com data fora de
`[ano-1, ano+2]` antes de carregar a cobertura** (`referenceYear` do chamador — o repositório recebe o relógio —, para uma ETA absurda não recusar a leitura inteira); **não importa nem cita
`delivery-deadline`** (contrato `holiday-warning-isolation`). `POST /business-calendar/day-checks` (`fleet.read`, até 200 `{ cityIbgeCode
(string), date }` `.strict()`, responde só os dias que fecham por feriado; calendário recusado é 422). No detalhe da viagem
(`trip-holiday-warning.support.ts`) `stops[].holidayWarnings` só existe com o relógio injetado, para parada **não concluída com ETA**: data = dia civil
de São Paulo da ETA, cidade = 1º segmento do `address_key` (`readStopCityCode`), `cityName` do endereço da nota **só se o código dele for o da
parada**; reaproveita os calendários do prazo da 236 (`calendarSink`) — **+0 ou +4**, nunca +10. Falha da leitura só tira o aviso (`try/catch`, log
`trip_holiday_warning_unavailable` com `code: 'read_failed'`, ids e contagem, coalescido): `GET /trips/:id` responde igual. A nota do motorista e o prazo não leem o aviso.
⚠️ `stops: stopRecords.map(` só pode aparecer uma vez em `drizzle-trip.repository.ts` (`stop-label-refresh.contract` indexa o primeiro). Detalhe:
docs/ai-context § "Spec 252 T4.2".
`GET /me/trips/current` também avisa (spec 252 T4.3, ADR-0100 D12): `stops[].holidayWarnings`, no mesmo formato do detalhe, **chamado pelo caso de uso**
(`find-current-driver-trip.use-case.ts` → `attach-driver-stop-holiday-warnings.service.ts`), nunca pelo repositório da leitura, e **sem** `trip-holiday-warning.support.ts`
(que carrega o prazo da 236): usa `DrizzleHolidayWarningRepository` (`readHolidayWarnings` direto) e `DrizzleDriverStopHolidayContextRepository` (UMA consulta: ETA,
`address_key` e o endereço da nota). Só parada **não concluída**; data = dia civil de São Paulo da ETA, ou **hoje** com a parada em andamento (`arrived_at` ou
`en_route_since`) — **com ou sem ETA** (ADR D12); sem ETA e sem começar, nada; `cityName` só se o código do endereço da nota for o da parada. Custo: **+5 consultas fixas** (1 de contexto + 4 do calendário, em série) sobre as 25 da leitura,
com 1 ou 30 paradas; +1 com parada aberta mas nenhuma que avise (sem ETA e sem começar), +0 sem parada aberta. Falha ou calendário recusado só tira o aviso e loga `driver_holiday_warning_unavailable` (ids e contagem). A nota,
a pontualidade do comprovante, `missingAfterHours` e o repositório da leitura **não citam** `business-calendar` nem `holiday-warning` — nem em comentário (contrato
`driver-holiday-warning-isolation`). Detalhe: docs/ai-context § "Spec 252 T4.3".
A chave da FeriadosAPI e o liga/desliga (spec 262, ADR-0102; Fases 2 e 3 em staging): tabela da INSTALAÇÃO `holiday_provider_settings` (sem `company_id`; chave
selada A256GCM com AAD `…holiday-provider-token:v1:${settingsId}`, dica de 4 caracteres, `version`, orçamento NULL = o padrão 4500 — o `GET` devolve o valor
efetivo e `budgetOrigin`). Rotas `GET` (`settings.manage`) e `PUT`/`DELETE …/token` (`holiday-import.configure`, só `company-admin`, balde `postgres`
`holiday-provider-settings` de 10/h por empresa+usuário, **não** global) em `/holiday-imports/provider-settings`, e `GET|PUT /company-settings/holiday-import`
(`settings.manage`; upsert só de `is_enabled`). Só `drizzle-holiday-provider-settings.repository.ts` importa a tabela (contrato
`holiday-import-global-isolation`); `settingsId` é gerado antes de selar; nada de chave em resposta, log ou auditoria. A escrita é permissão dedicada
`holiday-import.configure` (só `company-admin`, **no fim** de `TRANSPORTADA_PERMISSIONS`: o painel compara a lista em ordem); recusas `400 HOLIDAY_PROVIDER_TOKEN_INVALID`,
`409 HOLIDAY_PROVIDER_SETTINGS_VERSION_CONFLICT`, `500 HOLIDAY_PROVIDER_TOKEN_UNAVAILABLE`; auditoria `holiday-provider-settings.{saved,token-removed}` e
`holiday-import.enablement-changed` (a trilha cai na empresa do ator, sem chave, dica nem envelope). ⚠️ A API **não vai a `main` antes do painel da Fase 1**
(a permissão nova derruba o `/auth/me` do painel antigo) e `CORS_EXPOSE_HEADERS` é só `Date`, então o `Retry-After` do 429 não chega ao navegador. Detalhe:
docs/ai-context § "Spec 262 (Fases 2 e 3)", `docs/SECURITY.md` e `specs/262-*/evidence.md`.
O prazo de entrega por nota (spec 236 T1.2, ADR-0096 §6): `documents[].deliveryDeadline` no detalhe da viagem (só no `TripDocumentDetail`),
derivado na leitura da **cópia** do prazo na chegada, com o calendário da cidade do destino físico (desvio manual por cima) carregado **uma vez
por viagem**: +0 consultas sem chegada, exatamente +6 com candidata (desvio, entrega e as quatro do calendário, **em série**). O relógio é
injetado (`clock` em `DrizzleTripRepository`, só em `main.ts`); sem ele o campo não é calculado. Recusa do calendário vira `null` com
`warn` só de ids e código. Detalhe: docs/ai-context § "Spec 236 T1.2".

**O XML da NF-e ao cliente** (spec 349 T2): `SendNfeXmlToClient` (`nfe-xml-delivery/`) é a porta única de app, painel, bot e
automação. Cada destinatário é um e-mail próprio pela fila da contratante (`contractor_mail_threads.subject_type = 'nfe_xml_delivery'`,
sem contratante) e uma linha de `nfe_xml_deliveries`; o worker anexa o XML pelo registro e fecha `sent`/`failed`. O que não sai é
`skipped` com motivo, nunca silêncio. `GET` no caminho do `POST` dá opções mascaradas e histórico. **Automático (T2b):** depois do
commit do despacho (`DrizzleTripRouteRepository` `hooks.afterDispatch`) e do vínculo tardio (`onDocumentsLinkedAfterDispatch`),
chave `nfe-xml-auto:<vínculo>`, só nota viva de parada marcada; nunca no rascunho. Detalhe: `specs/349-*/evidence.md` § T2 e § T2b.

## O nome da empresa tem uma escolha só (display_name_mode)

`company_fiscal_profiles.display_name_mode` (`trade_name` padrão | `legal_name`, por empresa/CNPJ, editado em Configurações → Empresa)
decide o nome mostrado onde ele só é lido: e-mails de ocorrência e de correção de endereço, PDF da fatura, demonstrativo de ocorrência,
descrição do barracão e `units[].displayName` da rota pública da landing (de onde saem a marca do painel, do app do motorista, do login
Keycloak e dos e-mails de código). **Toda tela que mostra o nome da empresa chama `resolveCompanyDisplayName`**
(`companies/domain/company-display-name.policy.ts`); fantasia vazia cai na razão social nos dois modos. Documento fiscal (CT-e, MDF-e,
NFS-e) **nunca** passa por ali: `xNome`/`razaoSocial` é sempre a razão social. `PATCH /company-settings` sem `displayNameMode` não mexe
na escolha (o painel publicado antes dela não a conhece). Publicar: a API aceita a chave ausente, mas o painel publicado tem guarda de
chaves exatas no perfil — o painel desta mudança aceita a resposta com e sem a chave.

## Banco

Schemas em `src/database/*.schema.ts`, agregados em `database.schema.ts`. Migrations SQL versionadas
em `drizzle/`. `bun run db:generate --name x` · `db:check` · `db:migrate` · `db:seed:local`. O
startup **não** roda migrations; rollback é manual, ao lado da migration.

**Migration à mão é permitida, sem snapshot não** (13/09/2026). Toda pasta nova de `drizzle/` leva
`snapshot.json` do schema TS; `db:generate` diffa contra o último, e dez migrations à mão sem ele
fizeram o gerado recriar tabelas já aplicadas. O `db:check` **não** pega isso — quem pega é
`test/database-migration/schema-snapshot.contract.ts`. Receita e histórico: docs/ai-context §
"Migration à mão é permitida".

**O pre-deploy reprova quando sobra migration pendente** (19/09/2026): `migrate()` sozinho só sabe
dizer "eu rodei", nunca "não sobrou nada" — em staging isso deixou 22 migrations da imagem sem
aplicar por dias, com rotas de viagem/frota/caixa/webhook em 500 (SQLSTATE 42703). `runPreDeploy`
agora chama `assertMigrationsAreComplete` (`migration-completeness.service.ts`) logo depois de
`migrate()` e antes de provisionar/semear; migration pendente lança `MigrationsPendingError` e aborta
o deploy inteiro. Detalhe completo: docs/ai-context § "O pre-deploy reprova quando sobra migration".

**O banco falha rápido, e diz por quê** (spec 137, incidente 11/09/2026): `database-client.service.ts`
monta o Bun SQL com pool e prazos explícitos (`DATABASE_POOL_MAX`, `DATABASE_CONNECT_TIMEOUT_SECONDS`,
`DATABASE_QUERY_TIMEOUT_MS` abaixo do `REQUEST_TIMEOUT_SECONDS`); consulta que passa do prazo vira
**503 `DATABASE_UNAVAILABLE`** com log, nunca silêncio até o timeout do servidor. `prepare: false` é
correção de causa medida (instruções preparadas do Bun SQL travavam sob concorrência), não enfeite —
religar exige medir de novo numa versão nova do Bun. Detalhe completo (armadilhas de `idleTimeout` e
`cancel()`): docs/ai-context § "O banco falha rápido".

**O catálogo de tipos de ocorrência nasce vazio no banco — o pre-deploy só faz bootstrap**
(21/09/2026, revisão de idempotência no mesmo dia): `company_occurrence_types` estava vazia em
staging e produção; a migration que criou a tabela
(`drizzle/20260903140000_company_occurrence_types/migration.sql`) nunca teve `INSERT`, e o catálogo
que existia fixo em `shared/trip-occurrence.constant.ts` nunca foi gravado — nenhuma instalação
conseguia registrar ocorrência de galpão ou de rua, porque a tela não tinha tipo para oferecer (o
`PUT /company-settings/occurrence-types` existe, mas não tem consumidor no frontend). `runPreDeploy`
agora chama `seedOccurrenceTypeCatalog` (`database/occurrence-type-catalog-seed.service.ts`, catálogo
em `shared/occurrence-type-catalog.constant.ts`) depois de migrar/provisionar/semear templates: para
cada `companies` com catálogo **vazio**, grava os sete tipos pt-BR (três de `separation`, quatro de
`delivery`), de uma vez. ⚠️ **Não é sincronização** — a primeira versão comparava por `(stage,
name)` e "preenchia o que faltasse" a cada deploy, o que ressuscitava tipo renomeado pela
transportadora (renomear é suportado pela tela de cadastro; o nome novo nunca batia com o catálogo,
e o antigo voltava a cada deploy). Hoje **empresa com qualquer tipo cadastrado — ativo, aposentado,
um só que seja — fica intocada para sempre**; só quem nunca cadastrou nada recebe o catálogo, e uma
vez só. Prova viva contra Postgres: `test/integration/occurrence-type-catalog-seed.integration.ts`.

**Perfil fiscal sem sequência de CT-e é leitura válida** (15/09/2026): o refresh de staging trunca
`fiscal_sequences` e mantém `company_fiscal_profiles`. `GET /company-settings` respondia 500 com
`Error` genérico, e a causa não chegava ao log. Hoje `findCompanySettings` devolve a linha que o
PATCH gravaria (ambiente do perfil, série 1, número 1, versão 1). Falha de persistência das
configurações é `CompanySettingsPersistenceError` (`DiagnosableError`), então a mensagem sai no
`http_request_failed`. ⚠️ `new Error` cru no caminho de uma rota perde o motivo no log.

## Pedágio — o catálogo e o extrato (specs 090, 154)

**Catálogo de praças (spec 090, spec 154 RF1/RF2):** `GET /v1/toll-booths` devolve o catálogo
paginado (padrão 20, teto 100 por página) com busca por nome e operador da praça, mostrando para a
empresa do contexto o valor efetivo e a origem de cada campo (`catalog | manual`) — precedência é
ajuste manual do operador vence catálogo público. Permissão: `fleet.read`. Resumo: total de praças,
data do catálogo (`observed_on`), estado (`empty | stale | current`), e contagem de praças sem tarifa
por eixo conhecida para a empresa (inclui o efeito do ajuste manual). **Nenhuma praça do catálogo é
apagada por operação do produto** — a recarga (D7) nunca remove linha nenhuma de `toll_booths`: uma
praça que sumiu do extrato novo continua com `catalogKnown: true` e a data antiga
(`toll-booth-reload.integration.ts`). `catalogKnown: false` vem de outro lugar:
`list-toll-booth-catalog-seen-rows.service.ts` marca assim o ajuste "órfão" — a praça vista que a
empresa já ajustou, mas que não tem (ou nunca teve) linha correspondente em `toll_booths`.

**Extrato registrado e recarga (spec 154 RF3/RF3b/RF4):**

- `GET /v1/toll-booths/extracts` lista os extratos (dataset, data, contagens, quem subiu e quando foi
  recarregado). Do mais novo para o mais antigo. Permissão: `settings.manage`.
- `POST /v1/toll-booths/extracts?dataset=<dataset>&observedOn=<AAAA-MM-DD>` recebe o JSON do
  extrator (array puro de praças), grava no bucket em modo `create-only` (resubida de bytes idênticos
  responde 409 na linha, não do objeto), registra a linha em `toll_booth_extracts`, sha256 e
  contagens. Responde `409` se o par `(dataset, observedOn)` já existe. Permissão: `settings.manage`.
- `POST /v1/toll-booths/reload?dataset=<dataset>&observedOn=<...>` recarrega a partir de um extrato
  registrado — lê o objeto do bucket, valida sha256, executa o seed existente em transação global
  (uma recarga por vez, responde `409` se outra está em andamento), grava ator e data da recarga na
  linha, registra ação em `audit_logs`. Responde `404` se o extrato não existe, `409` se o objeto
  sumiu do bucket (marca `missing_object_observed_at`), `409` se sha256 diverge, `409` se há nó
  repetido. Permissão: `settings.manage`. **Idempotente**: rodar de novo com o mesmo extrato deixa
  `toll_booths` inalterada (nem `updated_at` muda).

## Identidade e permissões

- **Recuperação de senha** (`POST /password-resets`, `.../confirm`) são as únicas rotas anônimas;
  a primeira responde `204` sempre, para não permitir enumeração de usuário. Código de uso único,
  expira em 15 min, envelope no worker carrega só referência. ⚠️ Sem rate limit (`docs/SECURITY.md`).
- **Admin define senha por rota própria** (`PUT /company-users/:id/password`, `users.manage`) e
  responde `204` sem eco. `temporary` é campo obrigatório do corpo, não padrão escondido. Piso de 12
  caracteres (mais alto que o fluxo de recuperação, porque quem digita é um terceiro). Sem rate limit.
  ⚠️ Definir senha **não habilita** a conta: o convite nasce `enabled: false` no Keycloak.
- **Ativação manual** (`POST /company-users/:id/activation`, `users.manage`) é a saída quando o
  código do convite não chega: senha opcional (com ela, `temporary` obrigatório) → vínculo ativo →
  `setEnabled(true)` → convite `pending` vira `accepted` → trilha `company-user.activated` (sem a
  senha). Repetir converge. Botão "Ativar agora" na linha do convidado e no painel de senha da edição.
- **O login do convite nasce do nome** (16/09/2026): `buildUsernameCandidates`
  (`identity/domain/generated-username.policy.ts`) — primeiro nome + último sobrenome, minúsculo,
  sem acento, com ponto (`deisy.coimbra`); partícula (`da`, `dos`…) não é sobrenome. Em uso
  (`listTakenUsernames`, unicidade da instalação), tenta os sobrenomes anteriores e depois
  `deisy.coimbra2…99`; sem candidato válido, o id interno. O mesmo valor vai ao Keycloak e à ficha.
- ⚠️ **Keycloak 26 não aceita `PUT /users/:id` só com `attributes`** (reproduzido na 26.5.2 com o
  realm de produção, 16/09/2026): sem `username` responde 400 "User name is missing", e com o
  `username` sem e-mail e nome **apaga os dois**. Toda edição de perfil termina regravando
  atributos, e dava 500. Corrigido na fonte em `@adatechnology/keycloak-admin@1.0.1`:
  `updateAttributes` e `setProfilePicture` leem a conta e regravam a representação completa. Troca
  de nome/e-mail/login/`enabled` segue parcial. O contrato do comportamento continua em
  `test/user-administration-application/keycloak-full-representation.contract.ts`.
- **Reconciliação com o Keycloak** tem duas divergências que não somam num botão só —
  `missingSomewhere` (existe de um lado, `POST /reconciliation/sync` conserta) vs `withoutProfile`
  (existe dos dois lados sem ficha, `POST /reconciliation/profiles` conserta). As duas rotas sempre
  devolveram `{…, skipped}` com a razão de cada pulo — razão nova precisa de rótulo em
  `users.sync.skipReason` no frontend.
- **A pessoa e o vínculo dela são chaves diferentes**: `CompanyUserView.id` é o usuário,
  `membershipId` é `user_company_memberships.id` — é o **vínculo** que a frota referencia (motorista).
  `toCompanyUserView` é o único ponto de conversão.
- **O separador é papel próprio** (`trip.manage`, não `fleet.manage` de carona): quatro permissões —
  `invoices.read`, `fleet.read`, `trip.read`, `trip.manage`. Não cadastra frota, não fatura, não emite
  fiscal, não reporta entrega (`trip.report` é do campo). ⚠️ `trip.read` **é** pedido por rotas: as
  leituras `/me` do motorista (`me-trip.routes.ts`, recortadas pelo vínculo) e o fluxo de leitura do
  motorista no WhatsApp. `GET /delivery-charges` e `GET /delivery-clients/:id/charge-rules` **não**
  recortam pelo vínculo e por isso são do escritório: `trip.financials` desde a spec 243 D1 (antes
  `trip.read`, achado da spec 156 T15 em `docs/SECURITY.md`; contrato
  `test/delivery-clients/charge-read-policy.contract.ts`). A leitura de viagem da empresa segue em `fleet.read`
  (ou `anyPermission`, abaixo); migrá-la para `trip.read` migra `driver`, `aggregate` e `separator`
  juntos. `test/separator-role.contract.test.ts` lista as rotas alcançáveis por
  extenso — rota nova de frota/faturamento/CT-e reprova ali até decisão por escrito.

- **Token de serviço não carrega `company_id`** (ADR-0047, emenda 2026-11-05). O verificador
  (`keycloak-jwt.gateway.ts`) exige assinatura, emissor, `aud=transportada-api`, `exp` e `sub` de todo
  token e **não** exige `company_id`; quem exige é `AuthenticationService`, para todo token que não é
  service account. Service account = papel de realm exato `transportada-service` **e** `azp` em
  `SERVICE_CLIENT_IDS` (env da API, padrão os dois clients do worker) **e** sem `company_id`; papel com
  outra forma é 401. `typ` precisa ser `Bearer`. Serviço: empresa só por `x-company-id`, validada contra
  a membership do usuário sintético (403 sem ela), e rota de membership recusa. `AuthorizationService`
  separa os lados: `SERVICE_ONLY_PERMISSIONS` só para serviço, serviço só para elas (403 nos dois
  sentidos). Papel de serviço não se atribui a gente (`user-administration.schema.ts`, 400), e a
  membership sintética não ganha papel de gente (409 `COMPANY_USER_IS_SERVICE_ACCOUNT`). Pôr `company_id` de volta no
  `requiredClaims` derruba todas as chamadas do worker em 401 — foi o que aconteceu até 05/11/2026.
  Contrato com JWT assinado de verdade: `test/service-token.contract.test.ts`. Num ambiente novo, cada
  client de serviço precisa do mapper de audiência no Keycloak (passos na emenda). O MDF-e automático só
  liga com `MDFE_AUTO_ISSUE_ENABLED=true` no worker **e** na API (padrão `false`; a rota responde 404
  `MDFE_AUTO_ISSUE_DISABLED`).

## A lista de viagens diz ocupação e lucro (spec 259)

`GET /trips` traz `occupancy` e `amounts.costTotal/marginTotal/marginPercentage/hasGaps`, calculados **em lote por página** pela
mesma conta do detalhe (`buildValuationFromContext`, `resolveTripOccupancyFromFacts`) — nunca uma segunda implementação. Sem
`trip.financials` o custo nem é lido. `occupancy` ausente = não calculada; `null` = sem veículo. Rascunho sem rota congelada sai
`hasGaps`. Detalhe: docs/ai-context § "Spec 259".

## Viagem (trips) — máquina de estados

`trips.status`: `draft → route_planned → separating → loading → dispatched → in_transit →
completed` (ou `cancelled`), **derivado** do estado das notas exceto em três transições manuais
(criar, `plan-route`, `cancel`) — **`dispatch` também é derivado quando a carga fecha** (spec 185,
ADR-0074): `tryAutoDispatchTrip` roda depois do commit da escrita que fecha a carga (carregar nota,
linha ou lote, pelo web ou pelo WhatsApp, e a ocorrência que deixa a última nota pendente para trás),
nunca com `force`, e nunca faz a escrita comitada falhar — um gate recusado vira `autoDispatch.blocked`
(`TRIP_HAS_UNSCHEDULED_STOPS`, `TRIP_HAS_NO_ROUTE`, `TRIP_AUTO_DISPATCH_FAILED`) na resposta da
escrita, não um erro dela. Os cinco pontos de escrita que tentam o gatilho recebem
`autoDispatch: { logger, repository }`. `checkTripDocumentTransition`/`checkTripTransition`
(`trips/domain/trip-state.policy.ts`) são a única fonte da máquina; toda transição é idempotente por
desenho. O botão "Despachar" aceita `loadRemaining` (separa e carrega o que falta na mesma transação
do despacho); `force` e `loadRemaining` juntos → 400. `dispatched` é porta de não-retorno (bloqueia
vincular/desvincular/reordenar, roteiro congela em `trip_dispatch_snapshots`); só `cancel` sai dali.
`TripStop` é **derivada** — nunca criada à mão — via `reconcileStopOnLink`/`reconcileStopOnUnlink`,
agrupando pelo endereço normalizado do destinatário, nunca pelo CNPJ.

**`dispatch()` trava na ordem da ADR-0068 §2** (spec 185): primeiro as escritas nas notas (carregar
o que `loadRemaining` pediu, liberar o forçado e o deixado para trás), depois a viagem com
`FOR NO KEY UPDATE` e a reconferência de `checkTripTransition`, e só então snapshot/ETA e o
`trips.status` por compare-and-set. Corrida de dois despachos: quem perde recebe
`DispatchAlreadySettledSignal`, desfaz a própria transação e devolve `unchanged`, nunca erro.
`readDispatchReadinessDocuments` + `resolveDispatchReadiness` (`trips/domain/dispatch-readiness.policy.ts`)
são a fonte única da conta de "carga fechada" — despacho manual, gatilho automático e
`leavesBehindOnDispatch` do detalhe da viagem leem a mesma consulta.

⚠️ `return`/`deliver` só depois de `dispatched`; `separate`/`load` exigem roteiro planejado —
tratar os três como um `isEditable` só oferece o botão exatamente quando ele dá `409`. Guarda:
`test/trip/state-gates.contract.ts` (frontend).

**O escritório dá baixa em nome do motorista** (spec 156, ADR-0067): permissão própria
`trip.report-on-behalf` (`company-admin`, `operator`, `finance`; nunca `trip.manage`, que o separador
tem, nem `trip.report`, que é a chave das rotas `/me`). Rotas com o `tripId` no caminho, alvo
resolvido pela empresa do contexto (outra empresa → 404; sem motorista → 422 `TRIP_WITHOUT_DRIVER`;
`driverId` fora da tripulação → 422 `DRIVER_NOT_ON_TRIP`) e os mesmos casos de uso do motorista com
`{ target }`: `POST /trips/:id/confirm-load` (spec 185, ADR-0074 §5: continua aceito e idempotente,
mas `allowed-actions` não o oferece mais — "Conferir carga" saiu da tela), `…/start-route`,
`…/stops/:stopId/arrive` (`arrivedAt`
opcional), `…/stops/:stopId/occurrences`, `…/documents/:documentId/field-delivery` (multipart,
`deliveredAt` obrigatório), `…/field-return` (JSON, `returnedAt` opcional), `…/field-proof`
(multipart) e `…/documents/field-occurrences` (lote multipart); leituras `GET /trips/:id/allowed-actions`
(`anyPermission`), `GET /trips/:id/field-delivery-documents` e `GET /trips/field-delivery-settings`.

⚠️ **A baixa de entrega não espera o despacho** (spec 182 RF3, decisão do usuário em 24/09):
`checkTripAcceptsDocumentWork` (`trip-state.policy.ts`) parou de exigir `isTripDispatched` para
`deliver` — `field-delivery` responde 200/201 com a viagem em `route_planned`/`separating`/`loading`,
não só depois do despacho. Deliberadamente contraria a leitura física do estado: serve para corrigir
registro ou lançar entrega feita por fora da viagem. `return` (`field-return`) **não mudou** —
devolução continua exigindo rua. `trips.status` não avança sozinho nesse caminho (a derivação só
promove a `on_delivery_route`/`completed` a partir de `isTripDispatched`); despachar continua
sendo o gesto do barracão. A ocorrência na linha da nota (`fieldOccurrence`) e na parada
(`STOP_ALLOWED_ACTION.occurrence`) também deixaram de exigir despacho/rua
(`trip-allowed-actions.policy.ts`, RF1/RF2) — só a chegada (`arrive`) continua exigindo
`isTripOnRoad`.

- Todo registro grava `channel` (`driver_app | office | whatsapp`, e `backoffice` em
  `trip_status_events`) e, no `office`, `on_behalf_of_driver_id` (CHECK + FK composta com índice
  parcial); `actor_user_id` é sempre quem clicou. `operation` em `trip_field_reports` com prefixo
  `office.`; mesma chave de outro ator ou operação → 409 `TRIP_FIELD_REPORT_KEY_REUSED`.
- Nota já `delivered`/`returned` no canal `office` → 409 `DOCUMENT_ALREADY_SETTLED` **antes** da
  janela e da transição (o motorista segue idempotente). A hora informada tem janela: nem futuro, nem
  antes do despacho congelado (sem ele, `trips.created_at`) — `DELIVERED_AT_*`, `RETURNED_AT_*`,
  `ARRIVED_AT_*`. A baixa deriva `on_delivery_route` (ADR-0058 §3); a parada sem chegada ganha
  `arrived_at` da primeira baixa; parada e viagem fecham com a maior hora das notas.
- `field-proof` substitui só o canhoto do próprio escritório; o do motorista → 409
  `TRIP_DELIVERY_PROOF_ALREADY_CAPTURED`. Assinatura `required` exige foto **e** nome do recebedor
  (422); documento do recebedor entra selado e mascarado.
- Upload dentro da transação, com limpeza do objeto se ela desfizer (`runWithStoredObjectCleanup`);
  arquivo até `OFFICE_PROOF_MAX_BYTES` (960 KiB, abaixo do corpo de 1 MiB), bytes conferidos contra o
  tipo, lista fechada de campos e um `file` só. `audit_logs` na transação da ação (nunca no reenvio
  nem em `changed: false`). Rate limit no Postgres: lote 30/300 s, notas 300/300 s, viagem/parada
  120/300 s (`test/rate-limited-routes.contract.test.ts`).
- **Encerrar a viagem também é `trip.report-on-behalf`** (spec 156 T8c, ADR-0067, emenda
  2026-09-20): `POST /trips/:id/close` deixou de ser `trip.manage` — o separador monta a viagem, mas
  não é quem confirma que a entrega acabou. Nota em aberto (nem `delivered`, nem `returned`, nem
  liberada) exige `reason` no corpo; sem ele, 422 `TRIP_CLOSE_REASON_REQUIRED`
  (`trip-close.policy.ts`). `trips` grava `closed_at`/`closed_by_user_id`/`close_reason`, e a
  auditoria (`office.trip.close`) mira a própria viagem, não um motorista — encerrar não é "em nome
  de" ninguém, então não usa `insertTripFieldOfficeAudit`. ⚠️ As três colunas registram o
  **encerramento manual pelo botão**, nunca "fim da viagem": `deriveTripStatus` também leva `status`
  a `completed` sozinho, quando todas as notas fecham, sem passar por `POST /trips/:id/close` — nesse
  caminho as três ficam `null`. Viagem `cancelled` recusa o encerramento com 409
  `STATE_TRANSITION_NOT_ALLOWED` (spec 158 T12: `close` passou a consultar `checkTripTransition`). `deliverDocument` (porta, caso de uso e
  repositório) saiu junto: gravava `delivered_at` sem tocar em `separation_status` e sem chamador
  desde a T8b.
- `anyPermission` (`['fleet.read', 'trip.report-on-behalf']`) só em cinco `GET` de viagem e no
  `allowed-actions`; o roteador derruba o boot se ela aparecer fora de `GET`. Sem `fleet.read`,
  `driverTaxId`/`driverEmail`/`driverPhone` saem nulos.

**A lista do motorista carrega a viagem recém-concluída por 15 minutos** (spec 225, relato do
usuário em 02/10). `listActiveTrips` (`drizzle-current-driver-trip.repository.ts`) passou de "status
ativo" para "ativo **ou** terminal com `updatedAt` dentro de
`RECENTLY_CONCLUDED_TRIP_WINDOW_MINUTES`". Sem isso o app nunca lia `completed`: o status sumia da
resposta no mesmo instante em que passava a valer, e o aviso de reatribuição do PWA disparava em
toda viagem terminada.

⚠️ Três coisas que a janela **não** mudou, e cada uma foi decisão:

- `readCurrent` (a viagem que os toques de campo alcançam, `startFieldTrip`/ADR-0058) continua só
  com os ativos — "iniciar trajeto" não pode mirar viagem terminada.
- A coluna é `updatedAt`, não `closedAt`: `closedAt` nasce com `closedByUserId` (spec 156/ADR-0067)
  e é **null** quando o motorista conclui pelo app. `trip_status_events.occurredAt` seria exato e
  custaria subconsulta num endpoint lido a cada 30 s por motorista.
- O fluxo "Minha viagem" do WhatsApp (`register-driver-flow-actions.ts`) come do mesmo
  `findCurrentDriverTrip` e usa `trips[0]`: ganhou filtro próprio de `TRIP_TERMINAL_STATUSES`, senão
  ofereceria a viagem concluída como em andamento.

**O motorista relê o canhoto da própria nota** (pedido do usuário, 01/10):
`GET /me/trips/current/documents/:documentId/proof` — mesmo caminho do `POST` que envia, com
`trip.read` em vez de `trip.report`. Devolve só `{ id, kind, createdAt, downloadUrl, expiresAt,
thumbnailUrl? }`, URLs assinadas de 5 min pelo mesmo `createDeliveryProofDownloadGateway` do
escritório; **nada de quem recebeu, documento mascarado, veredito ou distância** — a rua reconhece a
própria foto, auditar é do painel. ⚠️ `trip.read` vale para a empresa inteira: quem recorta é
`findReachableDocument` (a consulta da spec 179 T202) **dentro** do caso de uso
(`read-driver-delivery-proof.use-case.ts`), e nota fora das viagens dele responde como inexistente
(OWASP API1/BOLA). Entrega sem canhoto é lista vazia, nunca erro.
`test/trip-delivery-proof/driver-proof-read.contract.ts`,
`test/integration/driver-delivery-proof-read.integration.ts`.

**A leitura do canhoto é interruptor da empresa, não do destinatário** (spec 156 T13, ADR-0069):
`company_delivery_proof_settings.canhoto_ocr_enabled` (padrão `false`, sem coluna na tabela de
exceções) sai no `GET`/`PUT /company-settings/delivery-proof` (`settings.manage`; no `PUT` o campo é
opcional e ausente não mexe). O escritório lê **só** o interruptor em `GET
/trips/field-delivery-settings` (`trip.report-on-behalf`, rota exata antes de `/trips/:id`).

**Toda troca de `trips.status` grava `trip_status_events`** (spec 158, ADR-0068): um só escritor,
`recordTripStatusChange`, na mesma transação e só quando mudou; `SELECT … FOR NO KEY UPDATE`
**imediatamente antes** do `UPDATE trips` (nunca `FOR UPDATE`: deadlock com o `FOR KEY SHARE` das
inserções com FK para `trips`). ⚠️ **Escritor novo de `trips.status` reconfere
`checkTripTransition` depois do lock e escreve por compare-and-set** (`where status = <o status
travado>`, spec 158 T13): a precondição do caso de uso foi lida fora da transação, e sem isso a
corrida gravava em `trip_status_events` uma transição que a política proibia. Corrida perdida
responde 409 `STATE_TRANSITION_NOT_ALLOWED` — nunca 404, e nunca silêncio. Canal decidido na composição: web `backoffice`, WhatsApp do operador
`whatsapp`, motorista `driver_app`, escritório em nome do motorista `office`. Contrato estático
`test/trip-schema/trip-status-writers.contract.ts` reprova `update(trips)` com `status` sem o evento.
⚠️ Em `trip_document_events`, `channel = 'driver_app'` é **canal não registrado** (histórico anterior,
ADR-0068 §4). `GET /trips/:id/timeline` (`TRIP_FIELD_READ_POLICY`) junta seis fontes com cursor
`(occurred_at com µs em texto, prioridade do kind, id)`, **tudo decrescente** — o cursor por `Date`
perdia itens gravados no mesmo `now()`.

**Cancelar devolve a carga** (spec 102): `markCancelled` marca `released_at` nas notas ainda
vinculadas na mesma transação do status — mas **libera é marcar, nunca apagar** a linha de
`trip_documents` (é a prova histórica do que aconteceu), e `stop_id` **não** é zerado. Nota entregue
não volta ao pool. ⚠️ Toda consulta que decide "nota disponível" filtra por `released_at`, nunca pelo
status da viagem — `findTripLinks` não filtrava isso e 324 vínculos liberados ficaram invisíveis para
a montagem de roteiro (medido 2026-09-08); o padrão correto é `buildActiveTripLinkFilters`.

**Retirar a parada do rascunho deixa histórico** (`POST /trips/:id/stops/:stopId/retire`, `trip.manage`, corpo opcional `{ note }`): desvincula numa transação todas as notas vivas da parada, pelo mesmo caminho do `DELETE /trips/:id/documents/:documentId` (`releaseDocumentWithin`: reconcilia a parada, limpa a rota gravada, pede a planta; o caso de uso recongela rota e pedágio). Só antes do despacho (`checkTripAcceptsLinkage`); parada com nota já entregue responde 422 `TRIP_STOP_HAS_DELIVERED_DOCUMENT`, parada de outra viagem 404 `TRIP_STOP_NOT_FOUND`. Cada desvínculo manual — de uma nota ou da parada — grava uma linha em `trip_document_release_events` (ator, canal, `scope` `document|stop`, rótulo da parada e motivo) e a linha do tempo a lê como `document.released` (`documentRelease`). Cancelar a viagem e deixar nota para trás no despacho **não** escrevem aí. ⚠️ O painel publicado descarta o `kind` que não conhece (spec 206 D12), então a API pode ir antes do painel.

**A nota que não coube vai para a fila de revisão, por botão** (spec 148 T7):
`trip_document_reviews` (`pending → moved | swapped_in | relinked`, sem ENUM), rotas em
`trip-document-review.routes.ts` — `POST /trips/:id/cargo-layouts/:layoutId/release-unplaced`,
`GET /trip-document-reviews`, `…/:id/swap-suggestions`, `…/move-preview`, `…/move`, `…/swap`.
Soltar marca `released_at`; `time_budget` e `notMeasured` nunca soltam (D11); planta com hash velho
é 409; a trava é só o despacho (`checkTripAcceptsLinkage`), CT-e não trava (D13). Mover/trocar
aplicam **a mesma mudança** na prévia (transação desfeita) e na ação — é isso que faz o hash bater.
⚠️ Todo vínculo novo (`linkDocument`, lote, aceite) fecha a entrada pendente como `relinked` (D12,
`closePendingReviewsOnLink`). O aceite da proposta leva `releaseUnplacedFromLayoutIds` (vincula e
solta na mesma transação). ⚠️ Teste contra Postgres usa `createDatabaseProvider` (`prepare: false`):
com `createDrizzleProvider` cru a transação da prévia parava ociosa para sempre (spec 137).

**A nota tem dois endereços de destino, só um diz onde o caminhão para** (spec 073):
`<enderDest>` é cadastro do cliente, `<entrega>` é onde a carga é deixada. Precedência **desvio
manual → `<entrega>` → `<enderDest>`**, decidida por `resolvePhysicalDestination`
(`nfe-documents/domain/physical-destination.policy.ts`, cópia por valor no worker, contrato de
paridade). ⚠️ A linha divisória é ler ou não o **endereço**, nunca o nome do consumidor: quem decide
_lugar_ segue esse seam (parada, solver, MDF-e, geocoding); quem decide _quem_ continua no
destinatário (CT-e, NFS-e, faturamento, regra de frete, portal do contratante — inclusive
`delivery-clients`, que **não** foi convertido de propósito).

**Sem barracão configurado, a rota parte do endereço fiscal da empresa** (spec 097 D7):
`resolveDepotOrigin` decide (configuração vence), com cópia por valor no worker e contrato de
paridade; a resposta de geometria diz a fonte em `depot.originSource`. Nada grava
`company_route_optimization_settings` hoje. Detalhe: docs/ai-context § "O barracão sem configuração".

**Chave de acesso é filtro de listagem, não rota nova** — `GET /nfe-documents?accessKey=` dentro do
`companyId` do contexto, padrão alfanumérico (`^[0-9]{6}[A-Z0-9]{12}[0-9]{26}$`, nunca `\d{44}`).

**A listagem de notas abre pela última atualização** (14/09/2026): `GET /nfe-documents` ordena por
`updated_at desc, issued_at desc, id desc`, servida por `nfe_documents_company_updated_issued_id_idx`.
O cursor é `<updated_at>::<issued_at>::<id>` com microssegundos (texto via `to_char`, nunca `Date`,
que truncaria e pularia nota); o cursor antigo `<iso>::<uuid>` é `400`. ⚠️ Nada atualiza
`nfe_documents.updated_at` depois do insert (reimportação é `onConflictDoNothing`; status, caixa,
viagem e CT-e gravam em outras tabelas) — na prática a ordem é a da importação. Evento fiscal que
muda status `authorized → cancelled` ou `unsigned → denied` **atualiza `updated_at` e sobe a nota ao
topo** (spec 149 D10), via `applyStatusChange` no worker sob lock por `(company_id, access_key)`.

**Endpoint `GET /v1/nfe-documents/:id/events` (spec 149 D19):** permissão `invoices.read`, retorna
cursorpage de eventos e mudanças de status (`{ data: [...], page: { nextCursor } }`, mesmo padrão de
`GET /nfe-documents`). Origem
(`manual`/`automatic`), ator/solicitante e snapshot gravados. Acesso entre empresas (nota de outra
empresa) retorna **404**. Evento antigo (sem origem/ator/snapshot) aparece com "origem desconhecida"
e "status anterior não registrado". Ator sem membership ativa na empresa devolve `{ removed: true }`
sem id/nome. Nome e texto de CC-e nunca em log. Índice `(company_id, document_id, changed_at desc,
id desc)` suporta paginação eficiente.

**CHECK `nfe_documents_authorization_protocol_presence_check`** (migration H1b, spec 149 D4): exige
protocolo só da nota `authorized` (`("status" <> 'authorized') or ("authorization_protocol" is not null)`),
permitindo `unsigned`/`cancelled`/`denied` sem protocolo — para a nota `unsigned` poder ser cancelada
ou denegada no mesmo insert (evento que chega antes da nota).

⚠️ Telefone (`nfe_addresses.phone`) e e-mail (`nfe_participants`, tabela **diferente** — telefone é do
endereço, e-mail é da parte) do destinatário existem para a viagem ligar antes de sair; servidor
sempre serve o cru, máscara/cópia é do frontend (`formatStoredPhone`). Detalhe completo: docs/ai-context
§ "O telefone do cliente" e § "O e-mail do destinatário".

**Consentimento de rastreamento e posição ao vivo** (ADR-0050 §5, spec 063; leitura acrescentada
pela ADR-0075 §8, spec 189 T7.4): `GET`/`PUT /me/location-consent` (`me-location.routes.ts`,
`REPORT_POLICY` = `trip.report` escopo `company`) leem/gravam `{ acceptedAt: string | null }`. O
`GET` (`createReadLocationConsentUseCase`, `trips/application/read-location-consent.use-case.ts`) é
"a leitura que faltava ao `PUT`", que já existia — a app do motorista precisava mostrar o estado do
interruptor sem inferir de nenhum outro dado. As duas rotas, e também `POST
/me/trips/current/location` (`recordLocation`, sem id de viagem — o servidor resolve a viagem do
motorista), resolvem o motorista pelo **vínculo** da conta autenticada, nunca do payload; sem
cadastro de motorista, `409 DRIVER_NOT_REGISTERED` (`DriverNotRegisteredError`) — é configuração
pendente do escritório, não "nunca consentiu", e a app distingue as duas telas. Retirar o
consentimento apaga o rastro na mesma transação (`fleet_drivers.location_sharing_consent_at`), e o
rastro morre com a viagem (`purgeByTrip`, no fechamento e no cancelamento). Contratos:
`test/trip-http/location-tracking.contract.ts`, `test/integration/me-location-consent.integration.ts`.

## Ocorrência da nota — tratativa e cobrança (spec 164)

**A ocorrência é append-only; o estado mora ao lado.** `trip_document_occurrences` nunca ganha
coluna de status — quem sabe onde aquele fato está é `trip_occurrence_cases` (uma linha por
ocorrência), e cada mudança grava `trip_occurrence_case_events`, escritor único, na mesma transação,
só quando mudou (molde de `trip_status_events`, ADR-0068). **A nota nunca é presa por isso**:
`separation_status` segue com os cinco valores de sempre, nenhuma ação some da listagem, o despacho
não é bloqueado — o que a leitura ganha é `openOccurrenceCase`/`hasOpenOccurrence`, marcador
**derivado**, nunca uma escrita nova em `trip_documents`. Quem reintroduzir esse acoplamento quebra o
contrato de regressão de `GET /trips/:id/allowed-actions` (tem de continuar byte a byte igual com
tratativa aberta). ⚠️ **Exceção opt-in da ADR-0074 §4** (spec 185): tipo de ocorrência com
`leaves_document_behind = true`, ocorrência aberta (sem tratativa, ou tratativa fora de
`returned_to_warehouse|closed|cancelled`) sobre a nota inteira, e nota ainda não carregada — essa
nota **é liberada** no despacho (`released_at`), com o motivo "Ocorrência: <tipo>" em
`snapshot.leftBehind`. É a única forma da tratativa afetar o despacho; nota `loaded` com a mesma
ocorrência continua carga.

**A tratativa tem dois escritores, e são papéis diferentes.** `occurrences.resolve`
(`company-admin`/`operator`/`finance`, nunca `separator` nem `trip.manage` — validar a própria
ocorrência seria autoaprovação, o mesmo erro que a ADR-0067 fechou) conduz `recorded → under_review →
(returned_to_warehouse | awaiting_contractor)` e fecha `decided → closed`. `occurrences.decide`
(só no papel `contractor`, nunca em papel interno) é do contratante no portal, e só alcança
`awaiting_contractor → decided`.

**Quem pegou a tratativa é derivado, não coluna** (spec 164, `occurrence-case-taken-by.support.ts`): é o ator da
transição **mais recente `→ under_review`** (ação `review`, a única porta da tratativa para a frente; `recorded` só
nasce na abertura e `returned_to_warehouse`/`closed`/`cancelled` são terminais, então hoje há no máximo um). Sai em
`case.takenBy { displayName, takenAt } | null` do feed e do detalhe (`GET /trip-occurrences[/:id]`) — só o nome do
perfil, nunca e-mail, telefone nem CPF —, sempre ligado ao `company_id` da própria tratativa e ao ator `internal`.
Caso cancelado antes do `review` fica `null`. Na linha do tempo, evento de ator `contractor` sai com `name: null` (o
operador vê "Contratante", nunca a conta do portal). O portal da contratante **nunca** importa perfil nem o histórico
(contrato negativo em `test/trip-schema/tenant-safety.contract.ts` + `trip-occurrence-case.integration.ts`). Chave nova
em resposta: o painel publicado tolera (`isCaseView` não é de chaves exatas), mas a ordem da ADR-0081 §9 vale — painel
com `takenBy` opcional antes, API depois.

**A fronteira de visibilidade do portal é do SQL, não da tela.** `contractor-occurrence.query.ts` faz
`inner join` com `trip_occurrence_cases` filtrando `status in ('awaiting_contractor', 'decided',
'closed')` **dentro da consulta**, somado ao recorte de `ContractorScope` (ADR-0050 §4). Tratativa
`recorded`/`under_review`/`returned_to_warehouse` não existe para o portal — não é escondida na
serialização, não chega na query. Contrato negativo obrigatório em
`test/*-schema/tenant-safety.contract.ts` para qualquer mudança nessa leitura.

**A cobrança de ocorrência reusa `delivery_charges`, e o discriminador é `charge_type` +
`occurrence_id`, nunca `origin`.** `origin = 'occurrence'` já existia antes desta spec (ocorrência de
parada, spec 060 D4c) — o que distingue mercadoria devolvida de taxa de entrega é `charge_type =
'returned_goods'` com `occurrence_id` preenchido (FK composta `(company_id, occurrence_id)`). A
cobrança nasce `recorded` direto (nunca `suggested` — um operador com `occurrences.resolve` acabou de
digitar valor por valor) e a ponte fica em `DrizzleOccurrenceSettlementChargeRepository`: regravar o
acerto **atualiza a mesma linha** enquanto ela estiver `recorded`; a partir de `submitted` é imutável,
409 `DELIVERY_CHARGE_TRANSITION_NOT_ALLOWED`. Prova ponta a ponta contra Postgres (acerto → cobrança →
lote por seleção → demonstrativo, sobre as mesmas linhas):
`test/integration/occurrence-charge.integration.ts`.

**O demonstrativo de ressarcimento não é documento fiscal.** É um PDF (`pdfkit`, molde de
`invoice-pdf.gateway.ts`) gerado **uma vez**, no fechamento do `extra_charge_batches` (nunca
recomputado na leitura) — não entra em `billing_*`, não vira CT-e (`cte_*`), não vira NFS-e
(`nfse_*`) e não toca `fiscal_sequences`. `occurrence-statement.use-case.ts` e o teste acima provam
isso por **contagem de linhas antes e depois**, não por ausência de erro — é o jeito certo de provar
"não escreveu nada" nesta base. A foto da ocorrência que ilustra o demonstrativo virou, por causa
disso, um segundo motivo para os cinco anos de retenção da spec 161 D9: enquanto o demonstrativo for
contestável, a foto que o sustenta precisa sobreviver ao mesmo prazo (`docs/SECURITY.md`, achado
22/09/2026).

## A ocorrência tem duas conversas (spec 183)

`occurrence-conversation/` guarda, por ocorrência, **uma** conversa com a contratante e **uma** com o
motorista (unique `(company_id, occurrence_kind, occurrence_id, participant)`). Os canais são
e-mail (spec 143), WhatsApp, app do motorista e portal. Histórico, medições e defeitos investigados:
docs/ai-context § "A ocorrência tem duas conversas".

- **A conversa nunca decide (D4).** Nada do módulo escreve em tratativa, cobrança ou acerto; o
  contrato `conversation-never-decides.contract.ts` reprova até **citar** as tabelas e os casos de
  uso da 164. Quem precisa saber se a tratativa encerrou lê pelo fragmento que `trips` exporta
  (`trips/infrastructure/terminal-occurrence-case.query.ts`), nunca pela tabela.
- **Conversa "aberta" é derivada, não gravada** (T903, C2). Nenhuma conversa fecha, e a leitura do
  portal cria a conversa de toda ocorrência visível — `status = 'open'` sozinho não diz nada.
  - Para a atribuição do WhatsApp (RF9) e para as candidatas da fila de não atribuídas vale
    `attributableContractorConversation`: a tratativa não chegou a estado terminal (a definição
    da T206).
  - Na atribuição automática, a conversa também precisa ter mensagem.
- **Anexo em três passos** (`conversation-attachment.service.ts`):
  1. **Pedido:** URL de PUT assinada de 15 min. A chave é um token de 256 bits, sem id interno,
     porque a URL vai ao portal.
  2. **Ligação:** feita na transação da mensagem. Confere o pedido `pending`, o alvo, o prazo, o
     teto e os bytes, e **copia os bytes conferidos para uma chave final nova** (T903, S1: a URL de
     subida segue valendo, e um PUT tardio trocaria o arquivo). A chave da subida é apagada.
  3. **Leitura:** URL de 5 min, `attachment`.
  - Tetos por canal; o e-mail soma até 25 MB.
- **Quem escreveu é decidido na leitura** (`identifyContractorSender`, RF16), e editar o contato
  corrige mensagens antigas. No e-mail, **só o DKIM alinhado** casa o `From` com o cadastro
  (`dkim_result = 'aligned'` em `contractor_mail_messages`). Sem ele, a identidade é `unknown` com
  `unverified` (T903, S2), e a mensagem continua na conversa.
- **A conversa do motorista segue o destinatário de agora** (T903, C1):
  - o envio da operação passa a conversa ao motorista principal atual (`retarget`), e a conta
    anterior deixa de lê-la;
  - a resposta de quem não é o destinatário é 409 `OCCURRENCE_CONVERSATION_DRIVER_CHANGED`;
  - a tripulação **não é fixa**: troca-se até `route_planned` (spec 217) e, com a viagem na rua,
    por `POST /v1/trips/:id/crew-transfers` (spec 249, ADR-0097; janela: na rua e concluída), que grava
    `trip_crew_events`;
    a conversa segue o motorista principal de agora.
- **A viagem na rua recebe notas** (spec 257, exceção do ADR-0043 §2): `POST /v1/trips/:id/documents/after-dispatch`
  (`trip.report-on-behalf`, janela `dispatched`/`in_transit`/`on_delivery_route`) grava `trip_document_link_events`;
  a nota entra `loaded`, sem mexer em status, rota, pedágio nem ETA. Viagem cancelada solta as notas.
- **O aviso automático à contratante** (T802, `emails_contractor` do tipo):
  - dispara e esquece depois do commit, nos cinco caminhos de registro, **em série** (T903, C4);
  - um por ocorrência (chave `occurrence-auto-mail:<id>`), sem autor, com a mensagem `automatic`;
  - o primeiro e-mail da ocorrência trava `['occurrence-mail-thread', empresa, kind, ocorrência]`
    antes de procurar a thread (T903, C3), porque sem isso o aviso e um envio manual simultâneos
    davam 23505.
- **Rotas que enviam declaram `rateLimit` no Postgres** e aparecem em
  `test/rate-limited-routes.contract.test.ts`: e-mail, app, portal, uploads e a resposta do
  motorista (`driver-occurrence-conversation-send`, 30/300 s).
- **O cliente é o terceiro participante** (spec 283, contrato em `specs/283-*/contract.md`). A conversa `client` nasce
  só pelo gatilho `occurrence_client_conversation_sync_trigger` na entrega da 248 (alvos `client_boleto_*`), uma
  mensagem por entrega (`client_delivery_id`); nunca crie a conversa do cliente em código. Ela não guarda id de
  provedor nem `mail_message_id` (a thread do e-mail é da contratante): o status chega pela entrega em
  `applyProviderMessageStatus`. A leitura só a mostra com `occurrences.resolve`, sempre com destino mascarado.
- Logs só com ids, códigos e contagens. Isolamento:
  `test/occurrence-conversation-schema/tenant-safety.contract.ts`.
- **O motorista vê o estado do retorno da contratante na nota** (spec 248 T5.4): `GET /me/trips/current` traz `documents[].registeredOccurrences:
[{ id, contractorReply: { status } | null }]`, só das ocorrências da nota que abriram retorno (a nota sem retorno não leva a chave). **Mínimo e sem dado pessoal**: id da
  ocorrência e `status` do vocabulário de `occurrence-contractor-reply.constant.ts` — nada de prazo, endereço, anexo nem nota do operador. Montado pelo caso de uso
  (`attach-driver-document-contractor-replies.service.ts`), **depois do recorte pelo vínculo** e só com as notas das viagens dele (BOLA: nota ou viagem alheia nunca
  entra na consulta), em UMA consulta com `company_id` nas duas tabelas (`drizzle-driver-document-contractor-reply.repository.ts`); só a rota do app recebe a
  dependência (o fluxo do WhatsApp não). Falha da leitura só tira o campo (`driver_contractor_reply_unavailable`, contagem sem id). Contratos:
  `test/trip-domain/driver-document-contractor-reply.contract.ts`, `test/integration/driver-document-contractor-reply.integration.ts`. ⚠️ **Ordem de publicação
  (ADR-0081 §9): o app do motorista (guarda tolerante) vai ANTES desta API** — o app anterior descarta a chave que não conhece e não quebra, mas só o app novo a mostra.

## Fleet — ficha do motorista e geocodificação

**A ficha do motorista guarda dado de pessoa física que hoje ninguém lê** (`birth_date`,
`license_number`, endereço residencial, trio do RG) — fica em claro: a ADR-0039 (criptografar) foi **revogada** em 2026-11-05, porque perder a chave é
perder o dado. Não propor cifra de coluna. CNH é única por empresa só quando preenchida (índice parcial). Órgão do RG é
lista fechada `IDENTITY_DOCUMENT_ISSUERS`, cópia por valor API/frontend.

**A nota do motorista é derivada na leitura, nunca gravada** (ADR-0070, spec 159):
`DrizzleDriverScoreRepository` lê numa consulta só o último `delivered` de cada nota nos 90 dias (só
`channel = 'driver_app'`, nota não devolvida, desde `score_effective_since` — sem retroatividade) das
notas dos motoristas pedidos, e `computeDriverScore` decide os pontos. O motorista do evento é
`on_behalf_of_driver_id` → `reported_by_driver_id` → vínculo da conta (evento antigo). Sai em
`GET /me/trips/current` (`score` e `pendingProofs`, que lista a foto pendente até de viagem
`completed`), em `GET /fleet/drivers` (`score` por item, uma leitura por página) e em
`GET /fleet/drivers/:id/score` (nota + penalidades, `fleet.read`, 404 para motorista alheio). Foto
substituta fica com a pior pontualidade; a do escritório não classifica (spec 159 T11). ⚠️ Posição da
foto nunca sai nessas respostas — só motivo, pontos e datas — e cai aos 90 dias pelo expurgo do worker.

⚠️ **Entrega sem posição não desconta a foto que tem posição** (spec 351, revoga a D4c da 234): `isAway` só é verdadeiro sem posição
na **foto** ou com as duas posições longe; sem posição no **evento** não há distância, e a foto só é julgada pelo horário
(`on_time`/`late`), em qualquer canal. Foto sem posição continua `away`. O histórico não é regravado: a nota lê
`readProofPunctuality`, que tira o `away` da linha gravada quando a foto tem posição e o evento não; os selos de pontualidade das telas
seguem lendo a coluna e mostram "longe" nas fotos antigas. Ou seja: a foto antiga mantém o selo "longe" enquanto a nota já a perdoa (o selo lê a coluna gravada).

⚠️ **A nota do motorista também ganha** (spec 352, empilhada na 351): `score = clamp(0, 100, 100 − penalidades + ganhos)`, o teto 100
não muda. Ganhos por nota (mesma seleção de hoje: foto obrigatória, 90 dias, `score_effective_since`, nota não devolvida; valores por
empresa em `company_delivery_proof_settings`, 0 a 20, padrão 1): `app_delivery` (entrega `driver_app`), `ordered_flow` (app, **fluxo na
ordem**), `punctual_photo` (app, foto `on_time` após `readProofPunctuality` **e** com posição própria) e `whatsapp_punctual_photo`
(WhatsApp, mesma foto; teto 1 contra 3 do app). **Fluxo na ordem** = na parada (`stop_id`) da última entrega há um `arrived` com
`recorded_together = false`, nenhum evento da parada com `recorded_together = true` (cobre a confirmação de fora de ordem da 294, que não
é gravada) e a entrega não é `late_registration` (`buildFlowInOrderSql`; veredito por parada). **Penalidade segue só do app**: a consulta
lê `driver_app` e `whatsapp`, `computeDriverScore` só penaliza o app, e entrega só pelo WhatsApp não cria nota (`null`).
`GET /fleet/drivers/:id/score` devolve `gains` (kind, nota, pontos, data) ao lado de `penalties`; `GET /fleet/drivers` e o snapshot do
app seguem só com o número. ⚠️ **Painel antes da API** (a ficha antiga recusa a chave `gains`); o painel novo aceita a API com e sem
os quatro campos de configuração e os `gains`. Nome de constraint do Postgres passa de 63 caracteres e é cortado em silêncio: os
`CHECK` dos ganhos têm nomes curtos (`*_app_bonus_check` etc.).

⚠️ **O momento do evento do motorista é `tappedAt + clockOffsetMs`, só com posição e só quando
`resolveOccurredAt` devolve `corrected`** (spec 234). Relógio ruim (futuro, mais de 30 dias, campo
faltando) **descarta a correção e NUNCA recusa o evento** — recusar vira `422` e o app deixa o motorista
descartar a entrega. **Sem posição na entrega, só a entrega do app do motorista conta como longe, em
todo cliente** (D4c: `findDeliveryContext.isDeliveryRecordedByDriver`, de `trip_stop_events.channel =
'driver_app'`); a baixa do escritório e a entrega pelo WhatsApp (hoje sem ponto, ADR-0081 §3.1) não punem. A nota e a pontualidade leem o momento por `deliveredMomentSql`
(`database/delivered-moment.support.ts`), nunca por `captured_at ?? recorded_at` solto, e a flag de
pontualidade nasce de `kind === 'corrected'`, nunca de "o campo veio". Os esquemas `.strict()` exigem
**API antes do app**: campo novo no app antes de a API aceitar dá `400` em todo relato. Limite antifraude
em `docs/SECURITY.md`; detalhe em `docs/ai-context/api-transportada.md` § "O momento do evento do motorista".

**O endereço se mede uma vez** (ADR-0061, spec 084) — geocodificação em lote, por decisão explícita,
nunca recalculada a cada leitura. Separação grafia × lugar (`street-comparison.policy.ts`) é o que
torna o relatório de endereços legível. **O CEP corre em paralelo** (spec 186): banco da instalação,
BrasilAPI `/cep/v2`, AwesomeAPI, ViaCEP e — com `GOOGLE_MAPS_API_KEY` — o Google Geocoding (pago, e
resposta de outro CEP é descartada) partem juntos, vence o primeiro endereço **completo** e os
provedores perdedores são abortados (`raceCompletePostalCodeSuggestion`); a v2 fica pela coordenada,
mesmo levando ~2 s. A busca textual ainda sai do navegador
(Photon). **Cidade é lista do IBGE, não texto livre** (`fleet/shared/municipality.service.ts`),
casada por `normalizeVehicleCatalogName` para tolerar grafia divergente entre planilha e IBGE.

### O documento do motorista (spec 091)

`fleet_driver_attachments` guarda CNH, RG, comprovante de endereço e outros na ficha — **sem criptografia de aplicação** (ADR-0039 revogada em 2026-11-05); o arquivo vai ao bucket privado como os demais anexos. Rotas em `fleet/presentation/fleet-driver-attachment.routes.ts`: listar (`GET .../attachments`, `fleet.read`: tipo, data, quem anexou e `hasSuggestion`, nunca conteúdo), anexar/substituir (`POST`, `fleet.manage`, multipart, 1,5 MiB, tipo pela **assinatura**; nome ou tipo declarado que a contradiz é 400) e remover (`DELETE`, 204); abrir o arquivo é `GET .../content` sob **`fleet.reveal`** (link assinado de 300 s, só o `company-admin` a tem por papel). Um documento vivo por tipo e motorista (único parcial; `other` aceita vários), e anexar um tipo existente **substitui**: o objeto anterior sai do bucket antes da troca. A chave do objeto é só UUIDs (`tenants/<empresa>/fleet-driver-attachments/<motorista>/<tipo>/<objeto>`).

A CNH é lida pelo **worker**, nunca na requisição (ADR-0053): o anexo grava `fleet_driver_attachment_outbox` na mesma transação, o worker lê (PDF em `worker_thread`, imagem pelo OCR) e grava `extracted_fields` + `extracted_at`. A leitura é **oferta**: `GET .../suggestion` (`fleet.manage`) devolve só `licenseNumber` e `licenseCategory`, e `POST .../suggestion` (`accepted`/`dismissed`) registra a decisão e zera `extracted_fields` no **mesmo** `UPDATE`. O ponto de encaixe para quem precisar reagir a uma CNH anexada (a spec 295, foto da CNH como foto de perfil) é o pedido `attachment.extraction.requested` dessa tabela de outbox, criado em `DrizzleFleetDriverAttachmentRepository.create` para `type = 'cnh'`; ainda não há trilha de auditoria (Fase 5, T020) nem descarte na remoção do motorista (T021).

## Carga: cubagem, capacidade e cargo placement — ver a referência

**As regras de cubagem/capacidade do veículo e o algoritmo de arrumação de caixas no baú (specs 075,
085, 088, 093, 099, 113 a 121, 135, 144, ADR-0061/0062) são densas, medidas em viagens reais, e foram a
maior causa do CLAUDE.md de 184k — não as resuma aqui de novo.** Antes de tocar em
`fleet/*cargo*`, `*/cargo-placement/*` ou qualquer código de escala/planta do baú, leia a seção
correspondente em `docs/ai-context/api-transportada.md` (busque pelos números de spec acima).
Invariantes mais cotadas para não reimplementar por engano:

- A NF-e não traz cubagem — ela é **estimada** a partir de `<vol>` e de ficha de veículo medida; a
  ocupação **nunca** mostra 100% nem 0% sem marca de estimativa. Quando parte dos produtos da nota já
  tem ficha, o resíduo (`total − medido`) é dividido entre as caixas sem medida antes de cair na
  mediana da empresa (spec 144, `resolveDocumentCargoEstimate`).
- Implemento (carreta) é o que carrega, cavalo mecânico não entra na tabela de frete nem na conta de
  cubagem — `vehicle_type` do implemento é vazio de propósito.
- Medir uma caixa é `cargo.measure`, permissão própria (não `settings.manage`), e **substitui** a
  medição anterior — nunca duas verdades para a mesma caixa. A medida grava `measurement_source`
  (`typed` | `camera` | `camera_adjusted`) e `measurement_margin_mm`, com histórico append-only
  em `nfe_package_box_measurements` incluindo a proposta da câmera, os motivos de aviso, o motor e o
  ator. Interruptor por empresa (`company_cargo_settings.camera_measurement_enabled`, padrão `false`)
  desliga a câmera sem deploy; com a função desligada, `PUT` com `source: camera|camera_adjusted`
  retorna **422** `PACKAGE_BOX_CAMERA_MEASUREMENT_DISABLED` (spec 152, ADR-0065).
- **A unidade estima a caixa, nunca a mede** (spec 163): `PUT /nfe-package-boxes/:id/unit`
  (`cargo.measure`) grava `unit_*` e recalcula `estimated_*` (`estimatePackageBoxFromUnit`, menor
  área, 4 mm por face, +5% de peso) só enquanto a caixa não tem medida real. ⚠️ A estimativa nunca
  escreve `length_mm/width_mm/height_mm` nem `measurement_source`; a cubagem lê as duas por
  `resolveBoxDimensionsForCubage` (real > estimada) e a nota com caixa estimada sai `partial`.
  A fila expõe `unit`, `estimate` e `isEstimated`; mediana e formas medidas seguem só com medida real.
- O desenho da carga é a vista em perspectiva por camada (`TripCargoLayers` sobre
  `cargo-isometric.tsx`, `<svg>` do design system, nunca cru), alimentada por `cargoLayout.placement`.
  A planta em escala (`scale-plan.tsx`) e a fileira da 085 saíram da tela em `453e0b1e`; sem as três
  medidas do baú não há desenho, só o aviso com atalho para a ficha.
- **A planta é calculada no worker** (ADR-0063, spec 145): o empacotador (`@adatechnology/cargo-placement`)
  roda em `new Worker()` com orçamento de tempo; a tabela `trip_cargo_layouts` guarda o resultado;
  a API enfileira por hash (eager em use cases que tocam parada/caixa, lazy em `readTripDetail`
  recalculando), lê quando pronto e nunca empacota na requisição. Sem baú: `unavailable`. Índices
  novos em `nfe_volumes`, `nfe_products`, `nfe_package_boxes`. Detalhe: docs/ai-context § "A planta
  sai do event loop", ADR-0063 §1–7.

## Peso da carga

**O peso tem duas fontes, e só o CT-e o exige** (ADR-0052, spec 067): `pesoB` declarado no XML →
`qVol × company_cargo_settings.default_volume_weight` → ausência (`null`, nunca zero). Resolvido em
`nfe-documents/domain/cargo-weight.policy.ts`, consumido pela listagem, seleção de lote e payload de
CT-e — todo lugar que expõe peso expõe a **origem** ao lado (`cargoWeightSource`), pela mesma razão
da ADR-0044 §1: número plausível sem aviso é o modo de falha.

**O roteirizador lê o mesmo peso** — `resolveStopWeight` (worker) segue a mesma precedência da
listagem; onde as duas divergem é na ausência: a listagem publica `null`, o solver precisa de um
número e usa `fallback_weight_kilograms` (por nota sem medida, não mais por parada).
`weightEstimated` marca o **pior caso da parada** inteira. Não confundir com
`company_route_optimization_settings.fallback_weight_kilograms` (isso é peso por parada para o
solver, coisa diferente).

## Fiscal: NFS-e municipal, ICMS, período

- **Serviço municipal é escolha do perfil, não premissa do produto** (spec do portão municipal):
  `cte_emission_profiles.municipal_service_policy` (`allow` padrão | `block`) decide se nota de mesmo
  município (ISS/NFS-e) é recusada na seleção de lote de CT-e. Comparação é pelo **código IBGE**,
  nunca pelo nome (grafias divergem). Migration aditiva, nenhuma instalação muda comportamento ao
  aplicá-la.
- **O ICMS se projeta pelo perfil de emissão até o CT-e existir** (spec 125) — projeção, não fato;
  perfil sem alíquota (CST 90) projeta zero.
- **`{{periodo}}` da NFS-e é digitado, não derivado** — `buildNfseDescription` repassa o que veio, e
  em branco a variável sai vazia. Corrigir o período e repetir a chave é pedido novo, não replay.

## Billing

- **Cliente da fatura é o tomador do frete, quem paga** — nunca um papel de participante da nota.
- **Cancelar fatura devolve o CT-e**: `billing_invoice_items.cancelled_at` marca a linha na mesma
  transação que libera o CT-e para entrar em outra fatura.

## Custo de frete, motoristas e pedágio

- **O R$/km do veículo é derivado, não digitado** (`costPerKilometer` sai do consumo e do preço do
  combustível — nunca campo livre no formulário).
- **Motorista sem a zona: a conta usa o preço da tabela, e avisa** (spec 124) — nunca falha
  silenciosa; **a rota do agregado é a que casa com mais cidades da viagem** (spec 127); empate de
  rota usa o maior valor, e a matriz só vale sozinha (spec 128).
- **A região do motorista é custo, não preço de frete** — `freight_region_driver_rates.driver_amount`
  não entra em `freight-rules`/`freight_calculations`/CT-e. Zona é acumulativa dentro da família
  (`1.002` cobre `1.001` e `1.000` também). Unicidade da cidade é `(company_id, region_id, city,
state)`, nunca `(company_id, city)` — a mesma cidade pode estar em duas rotas.
- **O veículo tem um tipo só** (`vehicle_type`, catálogo `VEHICLE_TYPES`, cópia por valor
  API/frontend), e os dois campos fiscais (MDF-e `tpRod`, classe de frete) são **derivados** dele —
  substituiu o antigo par `wheel_type`+`freight_class`.
- **Tabela de frete entra por `POST /freight-regions/import`, nunca por seed** (produto genérico,
  ADR-0021). Reimportar o mesmo arquivo é no-op; rota ausente vira `inactive`, nunca é apagada.
- **`GET/PUT/DELETE /company-settings/driver-allowance`** (spec 143) segue o molde de
  `federal-tax-settings`: sem linha é `200` com `rateOrigin: 'default'` e `R$200,00`, nunca `404`;
  `PUT` faz upsert por `companyId` (nunca insert-then-update) e audita em `auditLogs`; `DELETE` é
  idempotente. Mesma permissão `settings.manage`, nunca uma nova.
- **`GET/PUT/DELETE /company-settings/location-retention` e `GET .../impact?retentionDays=N`** (spec 239)
  ligam o expurgo da posição por empresa: mesmo molde da diária (sem linha é `200` desligado/90 dias,
  `origin: 'default'`), `settings.manage`, Zod `.strict()` 30–90. `PUT`/`DELETE` gravam `audit_logs`
  **na mesma transação** (IP pelo `resolveClientIp`); a carência de 24 h vem de `resolvePurgeEffectiveAt`.
  `impact` é uma consulta por tabela com teto de 100 mil. Detalhe em `docs/ai-context/api-transportada.md`.
- **O custo do motorista é `diária × dias`, não mais zona/rota/tabela** (spec 143, ADR-0066): a
  diária resolve em cascata `motorista → empresa → padrão`
  (`resolveDailyAllowance`, `DEFAULT_DAILY_ALLOWANCE_AMOUNT = '200.0000'`); `days` vem de
  `trips.daily_allowance_days` quando informado, senão de `suggestAllowanceDays` (duração estimada
  do roteiro, arredondada para cima) — **o mínimo é sempre 1**, nunca zero. `buildTripDriverCost`
  não compõe frase: `detail` da parcela do motorista é sempre `null`, a frase de exibição é do
  frontend (`composeCostParcelDetail`); a única exceção é a `note` do congelamento, que é
  persistência histórica, não exibição. `GET /trips/:id/costs` é `trip.financials` — **assimétrico**
  em relação ao `POST` da mesma rota, que é `trip.manage` (quem lança não necessariamente vê
  dinheiro). ⚠️ `trip-driver-zone.policy.ts`/`trip-driver-tie.policy.ts` e as suítes que os
  exercitam continuam no repositório sem consumidor de produção — ler a ADR-0066 antes de supor
  código morto e apagar.
- **Pedágio é calculado a partir da rota, não lançado à mão** (spec 090) — praça casa por identidade
  de nó do OSM (`annotations=nodes`), nunca por proximidade; pedágio viaja **na mesma resposta** de
  rota que a distância (nunca chamada própria); manual sempre vence calculado. Viagem congela o
  pedágio no planejamento (`trips.planned_toll`). ⚠️ A rota mais barata pode ter mais pedágio — a
  eleição é por pedágio + combustível juntos, nunca só pedágio. Detalhe completo (o eixo do veículo
  que decide a tarifa, o radar por `maxspeed:hgv`): docs/ai-context § "O pedágio da rota".
- **A rota é congelada no planejamento junto com pedágio e distância** (spec 153 D4):
  `POST /trips/:id/plan-route` (RF3) aceita `routeChoice` opcional (`{ criterion, signature }`), e o
  `freezeTripPlannedRoute` use-case grava rota e pedágio numa `UPDATE` só (`writePlannedRoute`) —
  JSONB `planned_route` (assinatura sha256, critério, `isNoToll`, traçado, pernas, pontos) e
  `planned_distance_meters`/`planned_return_distance_meters` (D9: zero em `end_policy: 'last_stop'`,
  nunca nulo)/`planned_duration_seconds` sob o CHECK `trips_planned_route_check`; `choiceReproduced`
  (D3: assinatura não encontrada cai para o critério e marca `false`) viaja dentro do JSONB.
  `planned_route_frozen_at` e `planned_toll_frozen_at` são colunas **separadas**, cada uma com seu
  próprio CHECK. Reordenar/vincular/desvincular recalculam a rota **depois** da escrita que muda a
  parada, nunca na mesma transação — `try/catch` que nunca derruba o vínculo já gravado
  (`freezeRouteGracefully`/`freezeRoutesGracefully`). OSRM indisponível (D5) deixa rota nula e a
  operação continua. Redação monetária (D10, `shared/monetary-redaction.service.ts`) filtra por
  `trip.financials`: sem a permissão, nenhuma resposta de rota carrega pedágio ou custo.

## Agregado (aggregate) — pré-cadastro e OCR de documento

`POST /public/aggregate-application-attachments` é **anônima** e não lê o anexo na requisição
(ADR-0053, spec 070) — grava objeto + evento de outbox na mesma transação e responde `201` sem mais;
quem lê é o **worker**. `extracted_fields` guarda o que foi lido em texto puro, **sem prazo de
descarte** enquanto o rascunho não é decidido — aprovar/reprovar zera a coluna no mesmo `UPDATE` da
decisão. A landing continua lendo no navegador também, por motivo diferente (preencher o formulário
na hora) — aceitar a leitura do cliente como prova deixaria um atacante escolher o que o operador vê.
Pré-cadastro começa pelos **documentos**, antes de "Dados pessoais" (spec 071). Detalhe completo do
parser e da divisão PDF/OCR: veja o núcleo de `worker-transportada` e docs/ai-context §
"O anexo da candidatura".

## WhatsApp como canal de comando (whatsapp-commands)

Uma mensagem recebida executa ação de negócio — separar, despachar, entregar, registrar ocorrência,
emitir CT-e/NFS-e por seleção e faturar (spec 144, ADR-0063/ADR-0064). O despachante entra no hook
`onMessageReceived` de `@adatechnology/meta-whatsapp-module`, construído **uma vez por empresa**;
`createWhatsAppCommandHookFactory` separa o que é da instalação do que é da empresa. A instalação
está nos pacotes `meta-whatsapp-module@0.8.0`, `-contracts@0.6.0` e `-provider@0.3.1`; as migrations do módulo viajam em
pasta (formato do `drizzle-orm` 1.0) e rodam por `runMetaWhatsAppSchemaMigrations`, com o `migrate` injetado.

- **A jornada do motorista no bot é uma só nos dois canais** (spec 294 RF28–RF34): o texto de cada passo mora em
  `whatsapp-commands/domain/whatsapp-driver-journey.policy.ts` e o bloco da parada em `whatsapp-stop-card.policy.ts`
  (lido por `whatsapp-stop-card.reader.ts`: contratante, valor, volumes e a estrada do OSRM só a partir do último ponto
  compartilhado na viagem). Evento repetido abre o menu de ações (grupo: passo `journey.actions`; individual: pedido
  `journey_actions`), nunca a lista das outras paradas. "Não entreguei" no grupo é `whatsapp-group-return-flow.service.ts`.
  A prova é a jornada inteira pelo caminho real, com o texto exato de cada resposta:
  `test/integration/whatsapp-driver-journey-{group,direct}.integration.ts` (respostas em
  `test/fixtures/driver-journey-*.expected.ts`; `JOURNEY_RECORD=1` regrava, `JOURNEY_TRANSCRIPT=1` imprime a conversa).
- **"Entreguei" sem número segue o que está em andamento**, nos dois canais e por áudio: a entrega em preparo aberta é
  retomada (`resume`: "↩️ _Continuando a entrega da NF X._" + a pergunta pendente); sem ela, a parada que chegou e falta
  a baixa (ou a caminho) decide (`readWhatsAppStopInProgress`: uma nota vai direto com o bloco da parada, várias listam
  só as dela); só sem nada em andamento a lista é a da viagem. O número digitado sempre vence. A foto sem pergunta
  aberta (reconhecimento do canhoto) também pergunta primeiro pela nota da parada em andamento.
- **Uma resposta do bot por turno é UMA mensagem do WhatsApp** (`whatsapp-turn-replies.service.ts`): no grupo, o remetente
  (`createEvolutionGroupReplySender`) e a entrada (`createEvolutionGroupInbound`) dividem o turno; na conversa individual, o
  canal da Meta é embrulhado em `createWhatsAppCommandHookFactory`. Os textos do turno saem juntos (linha em branco entre
  eles) no fim; lista/botões interativos saem na hora, depois da fala já guardada. O que vem depois do turno (a
  transcrição do áudio, `runOutsideWhatsAppTurn`) sai sozinho. Motivo: o espaçador do Evolution segura cada mensagem
  seguinte, e a pergunta separada chegava depois da resposta do motorista. As jornadas de integração cobram uma mensagem
  por turno. Teto de 4000 caracteres por mensagem (a Meta recusa acima de 4096): corta nas linhas em branco, em ordem.
  Falha na entrega do fim do turno vai a log (`companyId`, `errorName`) e nunca sobe — o webhook não pode virar 5xx e a
  Meta reenviar o turno. Compromisso conhecido: fala de fora do turno ao mesmo destino entrega antes o que o turno já
  guardou (a ordem vale mais que juntar).
- **A resposta do bot no grupo marca quem pediu** (`GroupReplySenderPort.send({ mentionNumber })`): o remetente
  abre a primeira mensagem com `@<telefone>` e manda o número em `mentioned` de `POST /message/sendText` (Evolution 2.3.7;
  chamada direta em `evolution-mention-text.gateway.ts`, o SDK só tem `sendText(to, body)`), então o WhatsApp avisa a pessoa
  com o grupo silenciado. Uma vez por resposta: o turno junta as falas e a marca fica no começo; texto cortado pelo teto de
  4000 caracteres marca só a primeira parte. O número é o telefone que a entrada do grupo já resolveu (o `@lid` vira número
  antes de aceitar a mensagem; sem número, a mensagem nem é aceita), validado como 8–15 dígitos; sem ele a resposta sai sem
  marca e nunca falha. Aviso sem pedido (vencimento do pedido) não marca ninguém; quem chamar com um destinatário (lembrete da
  spec 299) passa `mentionNumber`. Número nunca vai a log.
- **"Cancelar" fecha qualquer pergunta aberta, nunca vira resposta**: no grupo, todo passo do `GROUP_STEP_REGISTRY`
  fecha (a lista "Qual nota você entregou?" só deixa o pedido fechar; a entrega em preparo é encerrada); no individual,
  o motorista sai de qualquer nó do fluxo com "Certo, cancelei e não registrei nada." As matrizes de isolamento
  (`test/whatsapp/group-{flow,inbound}-isolation.contract.ts`) iteram o registro, então passo novo já é cobrado.
  "Cancelar" sem pedido aberto responde "Não há nada em andamento" no grupo e no privado, sem abrir pedido.
- **Frase sem comando abre o menu, não a ocorrência** (02/12/2026), no grupo e no privado: a ocorrência só abre pela
  frase quando ela diz "ocorrência" ou o nome de um tipo da nota (`isOccurrenceRequest` do fluxo de ocorrência).
  "iniciar", "parada 3" e "chegou 22949" viravam "Qual ocorrência?" e travavam o motorista até a 3ª tentativa. Um
  comando ("cheguei", "entreguei 22949") na escolha da nota ou do tipo da ocorrência é pedido novo, não tipo errado.
  Prova: `test/whatsapp/group-free-text-menu.contract.ts`.
- **Toda `FlowAction` de negócio passa por `withAuthorizedActor`**, que re-resolve o ator a cada
  chamada contra o mesmo `AuthorizationService` do HTTP; `registerWhatsAppFlowActions` é o único
  caminho de registro.
- **Nada de ator, permissão ou PII no `context` da sessão** — só posição, contador e chaves opacas.
- **O grafo vive em código e o despachante lê a versão publicada no banco**:
  `scripts/whatsapp-flow-publish.ts --company <id>` (sem `--confirm` só imprime diff), com histórico
  append-only em `whatsapp_flow_graph_versions`.
- **A localização do motorista viaja entre dois turnos, só em memória** (spec 196 T3.6): a mensagem
  `location` é turno próprio; `acknowledgeSharedLocation` (despachante) a guarda em
  `WhatsAppSharedLocationStore` por `(empresa, número)` — 5 min, **um toque**, nunca no `context` da
  sessão nem em log — e só para quem tem `trip.report`. As três ações do motorista a consomem
  (`consumeSharedLocation`); o operador **não recebe o armazém** e grava tudo `null`. O armazém é **por processo** (1 réplica hoje) e o ponto é consumido **antes** de a ação dar certo; vencidos são varridos a cada `remember`/`consume`. Com o módulo `0.8.0` o webhook entrega `messages[].location` ao gancho: a
  localização do WhatsApp **chega e é guardada só no evento da viagem** (`captured`); sem toque, `unavailable`.
  Prova: `test/integration/whatsapp-driver-flow-actions.integration.ts`.
- **O transcript não guarda o ponto** (spec 245): o resolver cria o módulo com
  `features: { redactInboundLocation: true }` (`meta-whatsapp-module@0.8.0`). A linha de entrada `location`
  em `meta_whatsapp.messages` sai sem `payload.location` e com `content = INBOUND_LOCATION_CONTENT`; o gancho
  recebe a mensagem **crua**, então o `captured` da 196 não muda. Vale só para o que chega depois do deploy:
  o legado só sai pelo script (escrita irreversível, aprovação por ambiente, nunca rodado sem pedido):
  `bun run scripts/whatsapp-location-redact.ts --company <uuid> [--received-before <ISO>]` só conta
  (`counted`, `unreachable`); com `--confirm` redige em lotes de 500 até zerar. Idempotente; `unreachable`
  (payload escalar string do driver antigo) é contado e não é tocado. Lógica em
  `whatsapp/application/whatsapp-location-redact.service.ts`.
- **`MembershipAuthorizationPolicy`** ("qualquer membership ativa") só existe sob `/me/` —
  `assertMembershipRoutesUnderMe` derruba o boot fora dali.
- **O administrador grava o número já verificado** (decisão do dono, 10/11/2026; revê a regra A6 da spec 144): `PUT /company-users/:id/whatsapp-phone` (`users.manage`, corpo `{ phone }` `.strict()`, `204`) e `GET` do estado mascarado; vínculo de outra empresa é 404, número verificado de outra pessoa dentro da validade é 409, e a trilha `whatsapp_phone.bound_by_administrator` diz quem gravou (número mascarado). Tela: Usuários → editar → WhatsApp.
- Rotas (`cache-control: no-store`): `GET`/`DELETE /me/whatsapp-phone`,
  `POST /me/whatsapp-phone/verification` (201, 409 `WHATSAPP_CHANNEL_NUMBER_MISSING`),
  `DELETE /company-users/:id/whatsapp-phone` (`users.manage`) e
  `POST /whatsapp-command-requests/:id/settlement` (máquina, `whatsapp.settle`).

Detalhe completo: docs/ai-context § "O WhatsApp vira canal de comando".

## A nota se abre inteira (spec 233)

`GET /trips/:id/timeline?documentId=`, `volumeCount` no detalhe da nota e `proofRadiusMeters` em
`/trips/:id/delivery-proofs` — este é o raio **da empresa**, não por contratante (raio por contratante
pede migration). Detalhe: docs/ai-context § "Spec 233 — a nota se abre inteira".

A 228 acrescenta à mesma linha do tempo `document.canhoto_photo` (prioridade 3, `trip-timeline-proof.query.ts`)
e `stop.address_corrected` (prioridade 2, `trip-timeline-address.query.ts`, uma consulta só para o pool de 10),
ambos derivados, sem migration; erro de fonte propaga. Detalhe: docs/ai-context § "Spec 228".

## O ajudante é um perfil (spec 235)

Papel `helper` em Acesso, terceira opção no cadastro de frota. Reconciliação papel → colunas
(`can_drive`/`can_act_as_helper`) só quando a troca toca `driver`/`aggregate`/`helper` (transação,
`FOR UPDATE`, `version + 1`, recusa `409 FLEET_DRIVER_PROFILE_EMPTY` sem alteração). Viagem e proposta
recusam `can_drive = false` como motorista (`409 TRIP_DRIVER_CANNOT_DRIVE`); MDF-e avulso o mesmo.
Permissão `trip.read`. Limite: atribuição em lote e papéis de grupo não reconciliam. Detalhe: docs/ai-context
§ "Spec 235 — O ajudante é um perfil" e ADR-0093.

## O ajudante fecha as pontas (spec 243)

Três mudanças: D1 — Cobrança muda de `trip.read` para `trip.financials` (`company-admin`, `finance`, `operator` leem; `driver`, `aggregate`, `separator`, `helper` recebem `403`; achado BOLA fechado em `docs/SECURITY.md`). D2 — Painel tem diária geral (separado de settings, permissão `fleet.read`/`fleet.manage` da API). D3 — `/me/trips/current` devolve `crewRole` por viagem (`'driver'` | `'helper'`, do `trip_drivers.role`); ausência lê como `driver`. Detalhe: docs/ai-context § "Spec 243" e ADR-0095.

## O ajudante sem resto (spec 244)

Três correções mínimas das pendências da 243: T1 — `GET /me/trips/current` devolve `pendingProofs: []` sem `trip.report` (`canReportProofs` padrão `true`). T2 — Consentimento de localização escondido quando a API responde 403 (frontend). T3 — Zero preservado na diária (novo conversor, frontend).

## Todo toque do motorista carimba onde aconteceu (spec 196, ADR-0081)

Cinco tabelas carregam ponto e `location_state` (`captured | unavailable | expired | null`, `VARCHAR` com CHECK):
`trip_stop_events`, `trip_delivery_proofs`, `trip_status_events`, `trip_stop_occurrences`,
`trip_document_occurrences` (`event-location.schema.ts`). Quem carimba é `resolveEventLocationStamp`
(`trips/domain`), só no toque do motorista (`driver_app`, `whatsapp`); a coordenada só sai da API na linha do
tempo, e só com `trip.event-location` (`company-admin`, `operator`, `fiscal`, `viewer`) — `finance` e `separator`
recebem `location: null` e o estado. Quem pode ler as colunas é lista fechada
(`event-location-readers.constant.ts`, cobrada por `test/trip-schema/event-location-readers.contract.ts`): leitor
novo entra ali ou reprova. ⚠️ A localização pelo WhatsApp chega ao banco (os pacotes entregam
`messages[].location`); o pedido de geolocalização é **texto nos nós do motorista** (`DRIVER_LOCATION_REQUEST_TEXT`, spec 196 T3.8):
menu da viagem, motivo da devolução e observação da ocorrência; não bloqueia (sem toque, `unavailable`), o operador
não recebe. ⚠️ **Passo manual do usuário: o texto só chega ao motorista depois de republicar o grafo**
(`bun run scripts/whatsapp-flow-publish.ts --company <id> --confirm` em cada empresa; sem `--confirm` só imprime
o diff) — o despachante lê a versão publicada no banco. Detalhe: docs/ai-context/api-transportada.md
§ "Spec 196".

## O recebimento da carga antes da viagem (spec 237, ADR-0094)

`cargo-receiving/` guarda o perfil de recebimento por contratante (`contractor_receiving_profiles`):
regras como dado, nunca CNPJ no código; sem perfil ou com `is_enabled = false`, fluxo de hoje.
`GET`/`PUT /contractors/:id/receiving-profile` (`fleet.read`/`settings.manage`); o `PUT` exige todas as
chaves, só audita quando muda, e o `NroCarga` é lido pelo **texto literal** que o antecede
(`arrivalReferenceLabel`, gramática fechada; a expressão do usuário saiu na revisão de segurança S3). O eixo
do recebimento é próprio e **não toca** `separation_status`. Detalhe: docs/ai-context § "Spec 237".

**A chegada e a primeira separação** (Fase 2): `cargo_arrivals` / `cargo_arrival_documents` /
`cargo_arrival_events` (append-only). Eixo `expected → received → separated`, sem volta, no-op sem evento,
chegada `closed` recusa tudo (`cargo-arrival-transition.policy.ts`). A chegada só nasce com perfil ligado e
**copia** janela e prazo; `separation_due_at` preso por CHECK exato, que trata NULL (janela e prazo nulos
juntos — `20261006144825_cargo_arrival_check_null_holes`). Uma nota entra em no máximo uma
chegada. Rotas `/cargo-arrivals…` com `fleet.read` (leitura) e `trip.manage` (escrita), as duas do
`separator` — e todas listadas em `test/separator-role.contract.test.ts`. ⚠️ Escrita nova trava a chegada
primeiro e as notas depois (ordem de id), e o registro trava o contratante antes de procurar a chave.
Detalhe: docs/ai-context § "Spec 237" → "Fase 2". ⚠️ A cidade do grupo `(rota, cidade)` é o **destino
físico** da nota (`selectArrivalDestinationCities` → `resolvePhysicalDestination`, T2.6), lida de agora e
nunca do `cargo_arrival_documents.city_ibge_code` nem do `<enderDest>`.

**Revisão das Fases 1–2** (2026-10-06): `GET /cargo-arrivals` filtra por `contractorId`/`status` **repetidos**
e ordena no servidor (`sort`/`direction`, lista fechada); o cursor carrega a ordem e, noutra, é `400
CARGO_ARRIVAL_CURSOR_ORDER_MISMATCH` (sem parâmetro novo, tudo como antes). `GET /contractor-receiving-profiles`
(`fleet.read`) lista quem tem o recebimento ligado numa consulta. O 409 de fechamento põe o id em
`details[].documentId` (`field: pendingDocumentIds.<n>`). Horas da conferência/separação são do relógio do
banco; `arrivedAt` com mais de 30 dias é 422. ⚠️ A migration `20261003204733_cargo_arrivals` está em staging e
**não se edita** (hash preso); antes de produção, medir `nfe_participants` (`docs/SECURITY.md`, 2026-10-06).
Detalhe: docs/ai-context § "Correções da revisão das Fases 1–2".

**A planilha de prévia e o vínculo** (Fase 4a, parte A — só domínio puro, sem rota nem tabela):
`parseCargoPreviewWorkbook` lê só workbook, rels, sharedStrings e a aba escolhida (macro e `RESULTADO`
nunca), com tetos em `CARGO_PREVIEW_WORKBOOK_LIMITS` e erro tipado `PREVIEW_*`; coluna por NOME, erro
por linha. `resolveCargoPreviewMatches` é determinística: roteiro ↔ carga, cliente, soma exata ao
centavo; 1:1 por nota; só valor é `suggested`, e valor + peso sem par por totais nem CEP/nome/alias
também. ⚠️ Peso concorda com `|Δ| ≤ max(0,01 kg, 0,005 kg × linhas somadas, tolerância do perfil ×
peso)`: a planilha arredonda a 2 casas e o `pesoB` tem 3. Par roteiro ↔ carga por votos (≥ 2 e ≥ 25%)
nunca é gravado. Detalhe: docs/ai-context § "Spec 237 — Fase 4a, parte A" e "correções da revisão".

**A prévia por upload** (Fase 4a, parte B, ADR-0094 §8): `POST /cargo-previews` (multipart, `trip.manage`)
guarda o arquivo no bucket privado com chave opaca e grava prévia + evento + `cargo_preview_outbox` numa
transação; **a API nunca abre a planilha** — quem lê e vincula é o worker. Tipo pelos bytes, teto de 960 KiB
(o corpo da API para em 1 MiB), o mesmo arquivo do contratante devolve a existente com 200. Leitura com
`fleet.read`; `confirm`/`unlink`/`link` e `propose-arrival` com `trip.manage`, sob a mesma trava advisory do
worker (`buildCargoPreviewMatchLockKey`). O envio tem `rateLimit` (20/300 s, Postgres) e teto de 5 prévias
`queued`/`processing` por contratante (422 `CARGO_PREVIEW_TOO_MANY_OPEN`). ⚠️ O leitor tem tetos de bytes,
linhas e **células** (revisão de segurança S1, ADR-0094 §7); `resolveCargoPreviewMatches` exige `budget`. ⚠️ Uma nota, uma prévia é o unique de
`cargo_preview_document_links`, não do item; item decidido pelo operador (`matched_by = user`) a máquina
nunca reavalia. Detalhe: docs/ai-context § "Spec 237 — Fase 4a, parte B".

**A avaria sem viagem e "devolver ao contratante"** (Fase 3, ADR-0094 §9): a ocorrência de recebimento é linha
de `trip_document_occurrences` dona por `cargo_arrival_document_id` — ⚠️ `trip_document_id` deixou de ser `NOT NULL`
(CHECK de exatamente um dono), então leitor por id trata o nulo como "não é ocorrência de viagem". Etapa `receiving`
em `TRIP_OCCURRENCE_STAGE`; o painel de tipos só vê `TRIP_BOUND_OCCURRENCE_STAGES`. ⚠️ O nome do tipo é único por
empresa **em qualquer etapa** (índice só na migration de 03/09). A marcação é
`cargo_arrival_documents.return_to_contractor` (ortogonal ao eixo): nota marcada não separa, segura o fechamento e sai
dos rascunhos de viagem e da proposta de chegada. Desfazer é `occurrences.resolve`; concluir exige a tratativa
decidida (e recusa viagem viva e tratativa cancelada). A foto da avaria sobe **antes** da trava da chegada, e a tratativa
da avaria de recebimento corre pelas rotas existentes de `/trip-occurrences/:id/case/*` — o acerto vale sem cobrança. ⚠️ A leitura da chegada **não** ganhou chave (guardas exatas do painel) — a marcação sai em
`GET /cargo-arrivals/:id/occurrences`. Detalhe: docs/ai-context § "Spec 237 — Fase 3".

**A prévia por e-mail encaminhado** (Fase 4b, T4.6, ADR-0094 §10): a API só guarda o que o worker lê — três colunas
nulas no perfil (`preview_inbound_token_hash`, `preview_forwarder_allowlist`, `preview_sender_allowlist`; o token
exige as duas listas), `cargo_previews.source = 'email'` com `uploaded_by_user_id` nulo (CHECK amarra os dois) e a
tabela append-only `cargo_preview_email_intakes`. ⚠️ Código que lê `uploaded_by_user_id` trata o nulo; a rota `PUT`
do perfil **não** conhece token nem listas (o perfil segue com as 10 chaves exatas: o painel publicado as valida). Detalhe: docs/ai-context § "Spec 237 — Fase 4b".

**Gerar o endereço de entrada e editar as listas** (T4.6b, ADR-0094 §10): sub-recurso `…/receiving-profile/{preview-email,inbound-token,
email-intakes}` (`contractor-preview-email.routes.ts`), **tudo `settings.manage`** (o separador lê a frota e não alcança nenhuma). O token
nasce **no servidor** (130 bits de `getRandomValues`), só o hash vai ao banco, aparece **uma vez** na resposta do `POST` (`no-store`) e a
leitura **nunca** devolve hash nem token; rotacionar apaga o hash anterior. Auditoria `audit_logs` **na mesma transação**, sem token nem hash;
`rateLimit` 10/300 s. `hashPreviewInboundToken` é cópia por valor da política do worker (paridade no teste do worker). Detalhe: docs/ai-context
§ "Spec 237 — T4.6b".

## Rascunhos de viagem da prévia (spec 237 T5.1)

`GET /cargo-previews/:id/trip-drafts` (`fleet.read`, sem query): um rascunho por `RouteName`, só leitura — nada vira
viagem aqui (ADR-0044 §5). Só `matched` é nota (o **estado** manda, não a coluna); roteável = autorizada, fora de viagem
viva e fora de `excludedDocumentIds`, num portão só (`isCargoPreviewDocumentRoutable`) — a Fase 3 (RF8a, "devolver ao
contratante") preenche `findExcludedTripDraftDocumentIds(database, { companyId, previewId })` com as notas marcadas. `missingCount` conta só `awaiting_xml`. Detalhe:
docs/ai-context/api-transportada.md § "Spec 237 — Fase 5, T5.1".

## A exigência da ocorrência chega na rua (spec 246)

**Momento é conjunto, e a permissão é do caso de uso.** `company_occurrence_type_moments` (`OCCURRENCE_MOMENTS`) substitui
`stage` + `flow`, que seguem gravados e derivados (`deriveStageAndFlowFromMoments`). Cada caso de uso tem o momento **fixo**
(separador `separation`, motorista e WhatsApp `document`, parada `stop`, lote do escritório `office`) e a guarda é
`occurrenceTypeAcceptsMoment`; a política da rota não muda e nunca se calcula permissão pelos momentos do tipo. ⚠️ O tipo
`receiving` (237) **não tem momento de rua**: a derivação devolve `[]` e o backfill só cobre `separation`/`delivery`.

**Exceção nula herda, campo a campo, e o servidor aplica por nota.** As colunas novas das duas tabelas de exceção são nulas
sem default; `resolveOccurrenceRequirements` (sobre `resolveWithOverrides`) serve ao snapshot, às listas e à verificação, e
`registerDriverOccurrence` o chama com contratante e destinatário lidos da nota (`findReachableDocument`), nunca do payload.
⚠️ Exceção `optional` sobre tipo `required` **passa a afrouxar** no deploy da API, sem variável que a segure.

**A assinatura é `signature_object_id`, nunca linha de anexo** (contaria como foto no mínimo, no expurgo e no demonstrativo);
o mesmo id como anexo é 400. A foto de rua é só de nota (`document`) e escreve nas duas fontes — coluna
`attachment_object_id` (a primeira) e `trip_document_occurrence_attachments` (1..N) —, lidas "linha, senão coluna". Erros
estáveis novos: `TRIP_OCCURRENCE_SIGNATURE_REQUIRED`, `_ITEMS_REQUIRED`, `_ITEMS_MINIMUM_NOT_MET`, `_PHOTO_MINIMUM_NOT_MET`.

**Publicação em etapas, e a 246 não vai a `main` sem T1d.0 e T3.0.** Painel/app tolerantes primeiro; depois API e as três
migrations de `…205139` a `…205209`; o backfill de anexos (`…205232`) é deploy **separado**, só depois da `…205139`
aplicada e da medição T1d.0. Rebase que traga migration nova refaz as quatro (cadeia linear de snapshots). Detalhe e
ordem com SHAs: specs/246-…/evidence.md; formatos: docs/ai-context/api-transportada.md § "Spec 246".

## A devolução soma os itens (spec 247)

**Uma resolução só para o que o tipo exige.** `resolveOccurrenceRequirements` (sobre `resolveWithOverrides`, exceção por
contratante/destinatário **lidos da nota**) decide número do documento do cliente e valor pago para o snapshot, o registro, a
correção e o detalhe (`requirements`, opcional; `null` em parada e em tipo que sumiu). O escopo do valor pago é o **efetivo**:
`resolveDeclaredAmountTarget` (com `itemsMode` efetivo e a contagem de produtos da nota) — ler `declared_amount_scope` cru do tipo
manda valor para linha que não existe. Painel e app só leem; o servidor recobra (`TRIP_OCCURRENCE_REFERENCE_NUMBER_REQUIRED`,
`_DECLARED_AMOUNT_REQUIRED`).

**Modo efetivo `off` descarta, não recusa** (registro do motorista e correção): a fila offline não pode travar porque a
configuração mudou. `required` só recusa a **limpeza explícita** (`null`) na correção; ausente mantém, e a ocorrência anterior à
247 continua corrigível. O `PUT` do tipo é "ausente = não mexa", inclusive `emailSubject`/`emailBody` (o painel em staging não os
manda e apagava o e-mail à contratante); `''` explícito apaga. `email_template_key` (aviso interno) e assunto/corpo (contratante) são
independentes.

**Dinheiro é `bigint` (centavos), nunca `number`.** `occurrence-amount.policy.ts`: soma da linha = quantidade × `vUnCom` arredondada
meio para cima por linha; soma geral = soma das linhas arredondadas; valor pago vence a soma; `0` vale. Preço, unidade e
`unit_value` **nunca** vêm do payload (`.strict()`, 400): o valor é lido de `nfe_products` (linha de menor `ordinal` do `cProd`) e
**copiado** para a ocorrência — a 166 aponta produto por código, não por linha. Quantidade acima da nota → 400
`OCCURRENCE_ITEM_QUANTITY_ABOVE_DOCUMENT` (a 166 nunca comparou com a nota; a recusa nasce aqui).

**Armadilhas medidas.** (1) Parser do painel publicado com lista fechada de chaves (`hasKeys`/`hasExactKeys`) recusa a chave nova:
conferir cada guard antes de a API publicar; o detalhe é seguro porque `readDetail` espalha chaves desconhecidas, a viagem não.
(2) `test/fixtures/*.golden.json` é **o mesmo arquivo** em API, painel e app: o teste de cópias iguais vigia, e quem muda um muda os três.
`{{quantidadeItem}}` passou à quantidade da ocorrência e `{{valorNota}}` sai `7.840,64` (sem símbolo).

**Decisões pendentes (do usuário, não fatos).** O registro do motorista **não abre a tratativa da 164** (`saveDocumentOccurrence`
não recebe `redeliveryPolicy`), então a sugestão de acerto só existe no galpão e no lote do escritório. `previous_items` guarda só
as linhas: número e valor pago da **ocorrência** são sobrescritos sem rastro na correção (guardar exige 2 colunas aditivas).
Detalhe: docs/ai-context/api-transportada.md § "Spec 247" e specs/247-\*/evidence.md.

⚠️ **O ícone do tipo é catálogo fechado** (spec 255): ampliar `OCCURRENCE_TYPE_ICON_NAMES` pede migration `DROP/ADD CONSTRAINT` (rollback zera os novos) **e** as cópias por valor no painel e no `frontend-driver`. Detalhe: docs/ai-context/api-transportada.md § "Spec 255".

## O motorista lê as ocorrências da rota (spec 266, ADR-0105)

`GET /me/trips/current/route-occurrences` e `.../:kind/:id` (`trip.read`), só com a viagem **não finalizada** (`readCurrent`; senão 404
`DRIVER_TRIP_NOT_ACTIVE`). O prefixo não é `occurrences` porque o roteador entrega o primeiro match dinâmico e
`/me/trips/current/occurrences/:id/messages` já existe — o contrato de colisão de `/me/trips/current` prende isso. A tripulação inteira
(principal e ajudante) vê as ocorrências da viagem; **conversa e anexos do chat são os do próprio usuário** (mesma regra de alcance da 263).

- Leitura em lote (`driver-route-occurrence*.query.ts`): uma consulta por tabela, nunca por linha. Estado vem de
  `resolveOccurrenceResolutionState`; a resolução do `system` sai como `phraseKey` fixa (nunca a nota interna) e a reaberta é `open` com
  `reopenedAt` e `resolution: null`.
- `reportKey` = `trip_field_reports.idempotency_key` cujo `result_id` é a ocorrência, só do canal `driver_app`; ocorrência do escritório
  (ou linha extra de um lote do app) volta `null`.
- `documentCount` = fotos + assinatura + anexos do chat. Objeto sem `status = 'deleted'`; foto da tabela 161, senão a coluna antiga.
- Timeline do motorista: `recorded`, `photo`, `cancelled`, `resolution.*`. **Nunca `case.transition`** (ADR-0045 §6).
- **Link assinado sob demanda** (`.../:kind/:id/attachments/:objectId/url`, 5 min, `inline`): o `objectId` só assina se for foto, assinatura ou anexo do
  chat **da própria ocorrência** (vem do mesmo leitor do detalhe) e a `retention_until` não tiver vencido; senão 404
  `TRIP_OCCURRENCE_ATTACHMENT_NOT_FOUND`. O link nunca vai a log nem entra no retrato offline do app (só metadado).

### Contato do cliente na abertura (spec 281 T8b)

`company_occurrence_types.asks_client_contact` (padrão `false`) liga, por tipo, o pedido do contato do cliente ao motorista
na abertura da ocorrência; o tipo do campo (`FieldOccurrenceType`) leva `asksClientContact` e `clientChannel`. As rotas
`/me/trips/current/documents/:documentId/client-contacts` (`delivery-clients/presentation/me-client-contacts.routes.ts`,
leitura `trip.read`, escrita `trip.report`) listam, incluem, editam e removem contatos do destinatário da nota, só para quem
está na tripulação da viagem. Endereço normalizado (E.164 / e-mail) antes de gravar, só a forma mascarada sai, o motorista
só mexe no que ele informou (`created_by_kind = driver` e o mesmo usuário), limite de 10 por canal e auditoria sem o endereço.

### Andamento da ocorrência (ADR-0105)

- **Estado = último evento** de `trip_occurrence_resolution_events` (sem evento = `open`; `resolved` = `resolved`; `reopened` = `open`).
  Ocorrência cancelada (167) vence o histórico. O app acrescenta `queued` e `rejected`; a API só devolve `open`, `resolved` e `cancelled`.
- **Quem resolve:** `POST /trip-occurrences/:kind/:id/resolution` (`occurrences.resolve`, escopo company, 201). Observação obrigatória, até
  2000 caracteres. Já resolvida → 409 `OCCURRENCE_ALREADY_RESOLVED`; cancelada → 409 `OCCURRENCE_CANCELLED`.
- **A tratativa terminal resolve sozinha** (`applyTransition`): `closed`, `returned_to_warehouse` e `cancelled` gravam `resolved` com
  `actor_kind = system` e `case_event_id`, na mesma transação. `decided` **não** é terminal. O motorista recebe `phraseKey` fixa por status
  (`case_closed`, `case_returned_to_warehouse`, `case_cancelled`), nunca a nota da tratativa. Só ocorrência de nota tem tratativa.
  Cancelar a tratativa **não** cancela a ocorrência.
- **Quem reabre:** só o motorista, com `reopen: true` na resposta **existente** da conversa (`reply-my-subject-conversation` e
  `driver-conversation`). Sem `reopen`, a resposta é gravada e não reabre. Erros: `REOPEN_NOT_SUPPORTED_FOR_SUBJECT` 400 (assunto que não é
  ocorrência); `OCCURRENCE_CANCELLED` 409; `OCCURRENCE_NOT_RESOLVED` 409 (nada é gravado). Com `reopen`, `reopened` e a mensagem entram na
  mesma transação. Repetição idempotente não grava nem avisa de novo.
- **Lock:** resolver, reabrir e a resolução automática travam a linha da ocorrência com `FOR NO KEY UPDATE` e leem o estado **depois**
  do lock. Só a automática trava as duas linhas, na ordem tratativa → ocorrência.
- **Avisos** (depois do commit; falha só loga, sem nota nem texto no payload):
  - `trip.occurrence-resolved`: tripulação ativa (motorista e ajudantes), só com viagem em andamento (`route_planned` ou na rua).
  - `trip.occurrence-reopened`: quem gravou o último `resolved` (na automática, o ator do evento da tratativa), se ainda tem
    `occurrences.resolve`. Senão loga `info` e não envia.
- **Feed e linha do tempo:** o feed traz `resolution {state, at, actorKind} | null` e filtra por `resolutionStateIn` (`open`, `resolved`,
  `reopened`, `cancelled`); "em aberto" = `open,reopened`. A linha do tempo usa `resolution.resolved` e `resolution.reopened`.

## O e-mail da contratante cai no Mailpit fora de produção (spec 268)

⚠️ **`CONTRACTOR_MAIL_SANDBOX_SMTP=true`** (opt-in; API e worker; **produção recusa no boot nas duas apps**) manda o e-mail de
ocorrência da contratante pelo SMTP do ambiente (Mailpit) **só quando a empresa não tem o Resend pronto**
(`resolveMailSendReadiness`). Com o Resend pronto o envio é o de sempre, mesmo em staging. Na API o modo exige
`EMAIL_FROM` (o remetente do sandbox; mesmo valor do worker) e `send-occurrence-mail.use-case.ts` grava
`contractor_mail_messages.transport = 'sandbox_smtp'` (`varchar(16)`, padrão `resend`, CHECK) sem decifrar nada,
com hash de token aleatório na thread e **sem** `Reply-To` (ninguém responde pelo Mailpit). O `GET /contractor-mail-settings`
devolve `{ data, sandboxDelivery }` — `sandboxDelivery` é `true` só com o modo ligado e a configuração não pronta. Fora do
escopo: correção de endereço (150) e encaminhamento do boleto (248) continuam exigindo o Resend. Contratos:
`test/contractor-mail/sandbox-environment.contract.ts`, `test/occurrence-conversation/occurrence-mail.contract.ts`,
`test/integration/occurrence-mail-sandbox.integration.ts`.

## Os responsáveis vão em cópia no e-mail da contratante (spec 267)

⚠️ Duas listas de **responsáveis por ocorrências**: `company_occurrence_watchers` e `contractor_occurrence_watchers` (PK
composta, `status` `active`/`inactive`, auditoria de quem mexeu). **Lista da contratante com algum ativo vence a da empresa;
sem nenhum ativo, herda.** Só ativo vai em `Cc`; inativo continua listado; remover apaga. Tetos: **10 ativos e 30 linhas** por
lista. Elegível = vínculo ativo + `occurrences.resolve` (papel, grupo ou concessão direta, calculados **em lote** em
`occurrence-watcher-directory.query.ts`) + perfil com canal de e-mail. A cópia **nunca é endereço digitado**: o corpo do envio
só aceita `excludedWatcherUserIds` (só remove, `.strict()`, `cc` livre segue 400). Rotas por item em `/company-settings/
occurrence-watchers[/:userId|/candidates]` e `/contractors/:id/occurrence-watchers[/:userId]` (`settings.manage`); `candidates`
é rota estática, `:userId` só casa uuid (teste com o roteador real). Escrita e `audit_logs`
(`occurrence_watchers.{company|contractor}.{add|activate|deactivate|remove}`, sem endereço) na **mesma transação**, sob advisory lock da lista.
`resolveMailCopy` (`contractor-mail/application/resolve-mail-copy.service.ts`) resolve a cópia dentro de `To` + `Cc` ≤
`CONTRACTOR_MAIL_MAX_RECIPIENTS`: envio manual que estoura é `400 CONTRACTOR_MAIL_TOO_MANY_RECIPIENTS`; o automático corta a
cópia (os contatos sempre vão) e registra `contractor_mail.copy.truncated` com contagens. `send-occurrence-mail` e
`send-address-correction-mail` gravam `cc_addresses`; `excludedWatcherUserIds` entra, ordenado, na impressão digital da
idempotência. O reenvio da 248 **recalcula** a lista; o encaminhamento a terceiro grava `{}`. O preview e o dado do formulário da
correção devolvem `cc: [{ userId, name, maskedEmail }]` e `ccSource`; o histórico da conversa traz `copy` na mensagem de saída.
A correção de endereço não tem caminho `sandbox_smtp` (268): continua exigindo o Resend. Detalhe: `docs/ai-context/api-transportada.md`.
Contratos: `test/contractor-mail/occurrence-watcher*.contract.ts`, `test/integration/occurrence-watchers-*.integration.ts`.

**O aviso da ocorrência do motorista chega ao painel (spec 275).** A ocorrência que o motorista registra numa nota (app e
WhatsApp, o mesmo `registerDriverOccurrence`) avisa **sempre**, sem olhar `notifies`: caixa de entrada dos responsáveis (a
lista efetiva acima, tipo > contratante > empresa) **∪** quem despachou, sem duplicar, com `dedupeKey`
`<template>:<ocorrência>:<destinatário>` (o único do módulo é `(company_id, dedupe_key)`). Reverte o "sem notificador" da 079;
o escritório e a parada não mudam. `driver-occurrence-notifier.service.ts`; contratos em
`test/trip-occurrence/driver-notification.contract.ts`.

## O modelo do e-mail da ocorrência vem do módulo de notificação (spec 271, ADR-0108)

Substitui o desenho da 269 (modelo `occurrence` do cadastro da 150, escolhido por id no tipo e na exceção): **um lugar só** para escrever
o texto — Notificações → Preferências (`notification.templates`, canal `email`, `pt-BR`, `{{camelCase}}` da lista fechada
`OCCURRENCE_CONTRACTOR_MAIL_VARIABLES`, com `{{linhasItens}}`). O módulo é só depósito e renderizador: a API lê a tabela com `sql`
parametrizado (`notification-template.query.ts`, versão ativa mais alta) e usa `interpolateTemplate`; nunca `sendNotification`.

- **Bloco do tipo** (`PUT /company-settings/occurrence-types`, chaves opcionais e independentes — ausente não mexe, `null`/`[]` limpa):
  `contractorNotificationTemplateKey` (varchar, **sem FK**; 400 `OCCURRENCE_CONTRACTOR_TEMPLATE_INVALID` com **todos** os problemas:
  `not_found`, `system_key`, `unsafe_html`, `missing_message_area`, `empty_subject`, `unknown_variables`, `malformed_placeholder`, conferido **antes** da transação),
  `contractorMailWatcherUserIds` (em cópia: só da lista da empresa da 267, até 10, novo inativo é 400) e `contractorMailRecipientContactIds`
  (destinatários: só tipo `listed`, contatos das contratantes da lista, poda explícita ao mudar o escopo). Auditoria
  `occurrence_type.contractor_mail.updated` com ids antes/depois, na mesma transação.
- **Envio:** modelo utilizável = versão ativa, e-mail `pt-BR`, sem HTML inseguro (spec 272), assunto não vazio (`blocksContractorMailSend`); senão 409
  `OCCURRENCE_MAIL_TEMPLATE_MISSING`, nem à mão; reenvio da 248 isento. `contractor_mail_messages.notification_template_key`/`_version`
  guardam o que saiu (`template_id` fica só para a correção de endereço). Cópia efetiva = tipo ?? contratante ?? empresa; `To` = escolhidos
  da contratante da nota (ignora a etapa), senão a regra da etapa. Carimbo `contractor_notification_template_selected_at`: o automático só
  vale para ocorrência registrada depois da escolha.
- **Aviso** `missingNotificationTemplate` (feed, detalhe, editor do tipo, prévia): lote `IN (chaves)` best-effort.
- **Leituras do editor** (`settings.manage`): `GET .../contractor-mail-templates` e `GET .../contractor-mail-recipient-candidates`. As escritas
  em `/v1/notification-templates*` exigem `settings.manage` (o módulo, sozinho, deixa qualquer membro).
- Detalhe e decisões: `docs/ai-context/api-transportada.md` § "O modelo do e-mail da ocorrência vem do módulo de notificação (spec 271)".

## O retorno ao cliente do tipo é uma matriz por canal (spec 286 T2)

O tipo **seleciona**, por canal, o modelo do módulo de notificação (`notification.templates`, a versão ativa mais alta da chave **no
canal**, `pt-BR`) e o modo de envio; texto de mensagem não mora no tipo. Tabela filha `company_occurrence_type_client_channels` (um canal
por linha, molde de `company_occurrence_type_moments`): `enabled` (a caixa), `send_mode` (`manual`/`automatic`) e `template_key` (sem FK).

- **`PUT`**: `clientChannels: { email?, whatsapp? }`, cada canal inteiro (`enabled`, `sendMode`, `templateKey`); canal ausente não mexe.
  Chave conferida **antes** da transação (400 `OCCURRENCE_CLIENT_CHANNEL_TEMPLATE_INVALID`, campo `clientChannels.<canal>.templateKey`:
  `not_found`, `system_key`, `empty_subject` só no e-mail, `empty_body`). Com a matriz, `client_channel` e `client_email_send_mode` são
  gravados **derivados** dela; e-mail ligado com `client_email_type = off` é 400 `OCCURRENCE_CLIENT_CHANNEL_EMAIL_TYPE_REQUIRED`.
- **Painel antigo** (grava `clientChannel`/`clientEmailType`/`clientEmailSendMode`): liga e desliga as caixas pela regra de
  `deriveClientChannelMatrixFromLegacy`, sem apagar o modelo nem o modo do WhatsApp. Tipo sem linha lê o derivado (leitura tolerante).
- **Leitura**: `clientChannels` em `GET`/`PUT /company-settings/occurrence-types` (`toOccurrenceTypeSettingsViews`, lote).
- **Migração (RF5)**: o texto livre `forward_email_subject`/`forward_email_body` de cada tipo virou o modelo `email`
  `occurrence.client-reply.<id do tipo>` (e um `whatsapp` sem HTML quando o tipo falava por WhatsApp), apontado pelo canal. Os campos
  antigos **seguem gravados e lidos pelo envio** até a T3 trocar o envio para o modelo; a etapa B (T9) os tira, com aprovação.

## O boleto sai por canal, pelo modelo (spec 286 T3)

O envio ao cliente lê o **modelo de cada canal** da matriz (`contractor-reply-client-template.support.ts`, espelhado no worker):
tipo sem linha ou sem `template_key` segue nos `forwardEmail*` antigos (no WhatsApp a legenda é `assunto\n\ncorpo`); chave escolhida
sem versão ativa → `template_missing` (entrega `skipped` no automático, 409 `CONTRACTOR_REPLY_CLIENT_TEMPLATE_MISSING` no botão).
Variáveis: `razaoSocial`, `nomeExibicao`, `numeroNota`, `numeroNotaSemSerie`, `tipoOcorrencia`.

- **WhatsApp automático** (canal ligado e `automatic`), em duas fases. **Reserva** na transação que entrega o boleto ao motorista
  (savepoint `client_whatsapp_forward`): uma linha `queued`, gatilho `automatic`, sem usuário, por número `whatsapp`/`boleto` do
  cadastro do cliente, com a **mesma chave** do botão (`client_boleto_whatsapp:` + sha256(`retorno:anexo:número`)) — o Reenviar
  manual ao mesmo número faz replay. **Despacho** depois do commit (API: portal; worker: e-mail recebido), trava atômica em
  `claimed_at` (dois despachos não mandam duas vezes); cada número enviado vira aviso do Sistema na conversa do motorista.
- **Queda para e-mail (RF4)**: sem número (`client_without_whatsapp`), sem modelo, sem instância (`whatsapp_disconnected`) ou
  nenhum número recebeu → o motivo fica na linha do tempo e o boleto vai ao e-mail do cliente se a caixa do e-mail estiver
  ligada (mesmo em manual). Teste: `test/integration/occurrence-contractor-reply-client-channels-auto.integration.ts`.
- **Marca da reserva**: o e-mail que sai como queda do WhatsApp grava `fallback_from = 'whatsapp'` na entrega (migration
  `20261029023933_client_email_fallback_from`, CHECK só no alvo `client_boleto_emails`); a leitura das entregas devolve
  `fallbackFrom` e o painel mostra "Reserva do WhatsApp". O envio do próprio canal e o botão ficam com `null`.
- **Layout do e-mail**: o boleto ao cliente e ao destinatário da nota (automático e botão) sai no modelo padrão de e-mail das
  Notificações (`notification.standard-email`, o da empresa quando utilizável, senão o embutido do SDK), o mesmo visual do chat da
  contratante: `contractor-reply-client-email-layout.support.ts` (espelhado no worker). O texto do modelo do canal entra como texto
  (HTML antigo migrado vira texto); o logo vai inline (`has_inline_logo`) quando a empresa tem um. Proibido montar layout aqui.
- **Limites conhecidos**: queda do processo entre a trava e o fechamento deixa a linha `queued` com `claimed_at` (sem varredura);
  `acceptsFreeText` do SDK 0.3.0 não é ligado aqui porque o TMS não usa driver Evolution no módulo (o módulo só guarda e
  renderiza; quem envia é o gateway Evolution da própria app).

## E-mail da ocorrência em HTML (spec 272, ADR-0110)

Emenda a ADR-0108 §3 e a D5 da 271: **corpo HTML deixa de ser recusado**; é recusado só o HTML inseguro. O desenho mora no modelo
de Notificações (`notification.templates`, `email`, `pt-BR`); a API não monta layout.

- **Modelos:** `src/occurrence-conversation/occurrence-mail-templates/*.html` (cinco; assunto em `<!-- subject: … -->` na linha 1).
  O corpo editável é a área `<!-- mensagem -->…<!-- /mensagem -->`; sem ela → `missing_message_area`. Publicação:
  `scripts/occurrence-mail-templates-publish.ts --company <uuid> [--confirm] [--overwrite <chave>]`, chave `ocorrencia.<arquivo>`,
  plano `create`/`same`/`differs`, versão nova pelo `TemplateRepository` (nunca UPDATE). Staging ou produção = mudança de dados com
  aprovação humana.
- **Variáveis:** texto escapado — as de 271 mais `nomeExibicao`, `cnpjTransportadora`, `cnpjContratante`, `assinaturaNome`,
  `assinaturaCargo`, `assinaturaIniciais`, `cidadeTransportadora`, `razaoSocialTransportadora`. HTML do sistema, montado pela API e
  sem escape (lista fechada `OCCURRENCE_MAIL_SYSTEM_HTML_VARIABLES`): `logoTransportadora`, `tabelaItens`, `marcasRodape`,
  `faixaResposta`, montadas por `occurrence-mail-system-html.policy.ts`. A decisão de escapar é pelo **nome da chave**, nunca pelo conteúdo. Catálogo espelhado no painel.
- **Renderer** (`occurrence-mail-html-render.policy.ts`): uma passada; troca só `{{nome}}` do modelo, valor por `Object.hasOwn`;
  valor com `{{…}}` não é reinterpretado. `has_inline_logo` só com `{{logoTransportadora}}` no modelo **e** logo. HTML acima de
  524288 bytes é problema do modelo (409), não 500.
- **Segurança** (`occurrence-mail-html-safety.policy.ts` → `unsafe_html`): tags, eventos, esquema (com entidades decodificadas) e
  placeholder em tag. `OCCURRENCE_MAIL_UNSAFE_HTML_CASES` (35 casos, coluna `worker`) é a fonte das cópias no painel e no worker.
- **Texto** (`occurrence-mail-plain-text.policy.ts`): gera o `text/plain`. A conversa e o `bodyText` de entrada levam só o texto da
  área (CHECK ≤ 8000 em `occurrence_conversation_messages.body_text`).
- **Envio manual** (`occurrence-mail-html-compose.policy.ts`): texto igual ao gerado → área do modelo; editado → texto escapado em
  parágrafos, inserido depois da renderização (`{{tabelaItens}}` digitado sai literal). Sempre sai o HTML do modelo.
- **"De" e assunto:** `occurrence-mail-sender-name.policy.ts` (`buildSenderDisplayName`: equipe = nome de exibição; pessoa =
  `<nome> — <nome de exibição>`; saneado, 29 casos; gravado em `from_display_name`). `occurrence-mail-subject.policy.ts`: prefixo
  `<nome de exibição> · CNPJ <cnpj> — `, idempotente, assunto ≤ 200.
- **Assinatura:** `occurrence-mail-signer.policy.ts` (`resolveSignerJobTitle`): manual → operador; automático → dono pela porta
  `OccurrenceOwnerReader` (implementação nula até a 273), senão equipe. Sem cargo, `assinaturaCargo` é o rótulo do papel
  (`COMPANY_ROLE_LABELS`, paridade com `identity.locale.json`).
- **Cargo:** `user_company_memberships.job_title` (`varchar(80)`, `identity/domain/company-user-job-title.policy.ts`), editado por
  `users.manage` no `PATCH /company-users/:id` com `jobTitle` (string ≤ 80; `null` limpa; ausente não altera). Só `jobTitle` não
  chama o Keycloak; sem auditoria, fora de log. Esta API não tem OpenAPI: o contrato é `identity/presentation/user-administration.schema.ts`.
- **Logo:** `has_inline_logo` gravado em `contractor_mail_messages`; o worker anexa o logo por `cid:company-logo`.
- **Publicação:** API e worker no mesmo PR e no mesmo run (ADR-0081 §9); a janela entre os dois deploys é aceita.
- Detalhe e contratos: `docs/ai-context/api-transportada.md` § "E-mail da ocorrência em HTML (spec 272)".

## O chat da contratante envia por e-mail (spec 274, ADR-0111)

O composer da aba Contratante fica aberto (nota, contratante e `occurrences.resolve`), com ou sem portal, e cada
mensagem sai por e-mail. Contrato: `POST /v1/trip-occurrences/:id/conversations/contractor/messages` com
`{ channel: 'email', mode: 'chat', body, attachmentIds }` → 202 `{ data }`. Sem OpenAPI: o contrato é a rota em
`occurrence-conversation.routes.ts`.

- **Destinatários:** os pré-marcados da prévia, mais a cópia da 267. Sem pré-marcado → 409
  `OCCURRENCE_CHAT_MAIL_NO_RECIPIENTS`. O chat **nunca** responde 409 de modelo: não exige modelo do tipo.
- **Corpo:** o modelo padrão do SDK, `notification.standard-email` (identidade, assinante e rodapé ficam dentro do modelo),
  renderizado por `notifications.standardEmail.render`. Sem linha cadastrada, usa o embutido (versão `0`, com log). A API
  só monta os valores e não guarda layout.
- **Assunto:** o da última mensagem de saída não encaminhada da linha.
- **Aviso do portal:** vai só a quem está fora de `To`/`Cc`; quem já recebeu o corpo pelo e-mail não recebe o aviso.
- **Status:** `email.opened` → `read` (pixel; a 183 D7 foi revogada). O `message_id` do `email.sent` grava
  `rfc_message_id` da mensagem, só se nulo; é o que o worker usa na cadeia de `References`. Falha (`bounced`/`failed`)
  segue terminal.
- **Pré-deploy:** `seedStandardEmailTemplates` cadastra a v1 do modelo padrão para toda empresa, em série, depois de
  `provision`. `ensureTemplate` nunca sobrescreve versão editada.
- **Achado do Bun:** o driver expõe o SQLSTATE em `errno` (com `code: 'ERR_POSTGRES_SERVER_ERROR'`), e o SDK só reconhece
  `code === '23505'`. Por isso `ensureStandardEmailTemplate` (`src/database/standard-email-template-seed.service.ts`) aceita
  23505 nos dois campos: perder a corrida pela v1 é "já existe".
- **Migrations do módulo:** `notification-migration.service.ts` roda com `layout: 'v1'` (por quê: drizzle 1.x × journal).
- **Regras genéricas de e-mail HTML** (escape, texto puro, HTML inseguro) são do SDK; a API delega (T3.3).
- O `main.ts` liga o renderer (`notifications.standardEmail.render`). Sem ele (só em teste/composição incompleta), a rota
  responde 503 `OCCURRENCE_CHAT_MAIL_NOT_CONFIGURED` e nunca monta HTML próprio.
- Detalhe e decisões: `docs/ai-context/api-transportada.md` § "O chat da contratante envia por e-mail (spec 274)".

## O tipo de ocorrência tem escopo de contratantes (spec 270, ADR-0107)

- **`contractor_scope` `all`|`listed` + `company_occurrence_type_contractors`.** `listed` ⇔ ao menos uma linha, conferido por
  `replaceOccurrenceTypeContractorScope` (o mesmo do `PUT` e do script de dados), com o tipo travado `FOR UPDATE`; contratante de
  outra empresa é 404 `CONTRACTOR_NOT_FOUND`. O `PUT` aceita `contractorScope` e `contractorIds` **juntos** (um sem o outro é 400
  `OCCURRENCE_TYPE_CONTRACTOR_SCOPE_INVALID`); lista vazia é `_EMPTY`; tipo só de parada é `_NEEDS_DOCUMENT`.
- **O servidor decide.** As listas filtram por `noteContractorIds` — a contratante que o servidor leu da nota, nunca o `contractorId`
  da query. Sem nota, só `all`; várias notas, interseção; a parada ignora o escopo. O DTO de rua nunca leva escopo nem contratantes.
- **Guarda no registro** (`assertOccurrenceTypeAvailableForContractor`): depois do momento e da nota alcançável, antes da exigência da
  246 e de qualquer escrita ou upload → 422 `OCCURRENCE_TYPE_NOT_AVAILABLE_FOR_CONTRACTOR` (o lote leva só `documentIds`).
- **Rota nova:** `GET /trips/:id/documents/:documentId/occurrence-types` (`trip.manage`, momento `separation`).
- Detalhe e decisões: `docs/ai-context/api-transportada.md` § "O escopo de contratantes do tipo (spec 270)".

## A lista de ocorrências tem busca rápida (spec 277)

`GET /v1/trip-occurrences?search=` (2 a 80 caracteres após `trim`) casa, sem diferenciar caixa, em qualquer campo da linha: nota,
motorista, placa/marca/modelo/ano/cor do veículo, tipo, nome e CNPJ do contratante e do cliente, cidade de entrega e andamento
(`searchCondition`, `trip-occurrence-feed.query.ts`). Participantes e endereços entram por `exists`, **nunca por junção** — junção
multiplicaria a linha e quebraria o cursor. CNPJ casa só por dígitos; a cor é gravada como código (`azul_marinho`) e a busca
troca `_` por espaço. O item ganha `vehicle`, `document.recipient` e `document.cargo` (peso bruto em kg e volumes, somados de
`nfe_volumes`). A resolução média por tipo é `GET /v1/trip-occurrence-resolution-summary` (`fleet.read`, como o feed; **fora** de
`/trip-occurrences/` porque ali o `:id` do detalhe casaria o caminho): por tipo, `{ typeName, resolvedCount, averageSeconds }`, do
registro até o **último** `resolved` (o `resolvedAt` da 276), só de quem está resolvida agora — reaberta, em aberto e cancelada
ficam de fora. Nome do tipo como no feed (cadastrado, ou o `kind` da parada). `trip-occurrence-resolution-summary.query.ts`.

## A ordem da parada (spec 294, ADR-0113)

- **A tripulação segue a ordem da parada** (saiu, chegou, baixou): etapa pulada é **gravada junto** com o relógio do evento pedido e `recordedTogether` na resposta
  (`recorded-together-steps.service.ts`); a etapa junto leva `location: null` e nunca dispara correção de endereço. Reenvio (chave de idempotência) devolve o mesmo
  `recordedTogether`. Escritório (`target`) nunca é conferido nem marca junto. Estatísticas ignoram etapa marcada junto; a linha do tempo desempata.
- **Fora de ordem** (`resolveStopOrderViolation`, só tripulação, sob a trava das paradas): `409 TRIP_STOP_OUT_OF_ORDER` com `outOfOrder { requested*, current*, next* }`;
  `confirmOutOfOrder: true` no corpo de saída, chegada, entrega e devolução (`/me`) grava. Reenvio, parada fechada ou nota já baixada nunca dão 409.
- **`nextStop`**: a baixa que fecha a parada devolve a próxima; o snapshot do app leva a precisão do endereço.
- **Correção do endereço pela chegada**: chegada real da tripulação roda `resolveAddressArrivalCorrection` em savepoint (falha vira `address_correction.failed`, a chegada grava).
  Aplica direto (trilha `geocoded_address_corrections` com `origin 'driver'`) ou sugere (`address_correction_suggestions`, único por empresa + evento). Sugestão aparece em
  `GET /pending-items` (`addressSuggestedByDriver`, `trip.manage`, com `currentLatitude/currentLongitude`, ponto sugerido e distância); `POST /address-correction-suggestions/:id/apply|dismiss`
  (`trip.manage`, auditado; 404 outra empresa, 409 já decidida).
- **Canhoto fora de ordem ou repetido**: SHA-256 da imagem por empresa (`stored_objects.sha256`); repetida = 200 `{ duplicate }` sem gravar; canhoto diferente sobre o existente =
  `409 TRIP_CANHOTO_ALREADY_ATTACHED` sem `replaceCanhoto`. Escritório mantém a regra anterior (troca o próprio; o da tripulação é `TRIP_DELIVERY_PROOF_ALREADY_CAPTURED`).
- **Atendente**: baixa, saída e chegada do atendente vão pelo caminho do escritório (RF19), sem conferência de ordem.
- Foto de canhoto dando a baixa (RF23) usa só opções gratuitas e locais no worker; sem modelo de IA pago no produto.

**A pessoa troca a própria foto** (spec 295). `GET/PUT/DELETE /me/picture` (`me-picture.routes.ts`, política de membership ativa, travada a `/me/` pelo `membership-policy-lock`) reaproveitam `user-picture.use-case.ts`; o alvo é sempre `context.scope.userId`, a rota não tem id. Mesma validação da rota administrativa (assinatura, 256 KiB).

**A foto da CNH vira foto inicial** (spec 295 Fase 4). `identity_user_pictures.origin` (`cnh|self|admin`; `PUT /me/picture` grava `self`, a rota administrativa `admin`, foto anterior à coluna é `admin`); `GET /me/picture` devolve `x-picture-origin` (exposto no CORS). `PUT /fleet/driver-attachments/:attachmentId/cnh-picture` é do robô do worker (permissão só-serviço `driver.cnh-picture`): resolve o usuário pelo anexo `cnh` e aplica com `saveFromCnh`, um `ON CONFLICT … WHERE origin = 'cnh'` — `self`/`admin` nunca são sobrescritos (`applied: false`). Contrato em `test/driver-cnh-picture.contract.ts`, SQL em `test/integration/user-picture-cnh-origin.integration.ts`.

## Cobrança no recebimento vai para os acertos (spec 317)

Tipo de parada `stop_kind = 'unexpected_charge'` com vagas de foto (`company_occurrence_type_photo_slots`). `report-stop-occurrence` grava, na **mesma
transação** do `trip_field_reports`: ocorrência, fotos por vaga (`trip_stop_occurrence_photos`), linhas `delivery_charges` `receiving_charge`/`recorded`/`occurrence`
(`stop_occurrence_id`; por nota = uma linha por nota, agrupada = uma linha com `grouped_documents` e `delivery_charge_documents`) e a marca do cliente
(`delivery_clients.receiving_charge_flagged_at`). Políticas puras: `stop-occurrence-photo-slots.policy.ts` (vaga desconhecida/repetida 400, obrigatória faltando
422 `STOP_OCCURRENCE_PHOTO_SLOT_MISSING` com `slotKey`) e `receiving-charge.policy.ts`; persistência em `receiving-charge.persistence.ts` com `ON CONFLICT DO NOTHING` (reenvio = replay).
Valor exato em `bigint`, `0` é valor; "quem pagou" obrigatório e `driver` exige PIX; partes da nota lidas no servidor, nunca do payload.

- **RF7:** o registro da parada não importa e-mail, portal, bot nem a sugestão `onDelivered`; `PUT /company-settings/occurrence-types` recusa `emailsContractor` em `unexpected_charge`.
- **Leituras:** `GET /occurrence-charges/report` lista `receiving_charge` com `photos[]` (URL assinada de 5 min) e `receivingCharge` (PIX só com `trip.financials`);
  `GET`/`DELETE /delivery-clients/:id/receiving-charge-flag` (`fleet.read`/`fleet.manage`, limpar audita); `POST /trip-occurrences/stop/:id/resolution` aceita
  `driverPayoutReceiptAttachmentId` opcional (anexo de mensagem enviada no chat do motorista desta ocorrência; concluir nunca bloqueia).
- **Ao motorista:** `GET /me/trips/current/occurrence-types` leva `photoSlots[]` só no tipo que tem vagas (o corpo dos outros não muda); `GET /me/trips/current` leva
  `stops[].clientChargeSeal { flaggedAt }` em parada aberta, só se `show_client_charge_seal_to_driver`; falha só tira o selo.
- **Testes:** `test/trip-occurrence/receiving-charge.contract.ts`, `charge-seal.contract.ts`, `test/delivery-clients-http/receiving-charge.contract.ts`,
  `test/integration/receiving-charge.integration.ts` (na lista do `package.json`). Publicação: painel → API → app (runbook de produção, 5.28).

## Canhoto retido pelo cliente (spec 321, T7)

- **Filtro por id do tipo.** `GET /trip-occurrences?typeIdIn=<uuid>,<uuid>` filtra a ocorrência de nota por `occurrence_type_id` (o `typeIn` segue sendo por nome/`kind`). Valor que não é UUID é `400`, nunca lista vazia; ocorrência de parada não tem tipo cadastrado e fica fora quando o filtro vem.
- **`canhotoRetained` no detalhe do documento.** `GET /trips/:id` leva `documents[].canhotoRetained` (derivado, nunca gravado): a nota de origem tem coleta de canhoto aberta (`pending | scheduled`, D6) de ocorrência não cancelada. Uma leitura fixa para a viagem (`loadCanhotoRetainedDocumentIds`, `canhoto-pickup.query.ts`). O painel já o lê como opcional.
- Contratos: `test/trip-occurrence/feed.contract.ts` (`typeIdIn`) e `test/integration/canhoto-pickup-registration.integration.ts` (marcador).
- **Emenda de 19/11/2026: a nota com canhoto retido aberto é livre para outra viagem.** A ocorrência só põe a flag; a nota segue **não entregue** na origem (o mesmo motorista pode voltar e entregar, foto e localização obrigatórias no tipo). Enquanto a coleta está `pending` e a nota não foi entregue, `GET /nfe-documents` traz `canhotoRetained: true` e o painel a oferece em Nova viagem, Acrescentar e Montar roteiro. Entrar noutra viagem (`linkDocumentsBatch`, com o ator do contexto; ou `linkDocumentsAfterDispatch`) solta o vínculo da origem com evento e leva a coleta junto (`repointPendingCanhotoPickups*`); nota entregue ou com a coleta já encaixada (`scheduled`) não se move. Sem o ator a nota segue `already_linked`. Prova: `test/integration/canhoto-retained-move.integration.ts`. ⚠️ A chave nova da listagem pede **painel antes da API** (guardas tolerantes).
- **A entrega tira a marca** (21/11/2026): entregue a nota, por qualquer motorista ou canal (`markDocumentDelivered` do campo e a transição genérica `delivered`), `settleCanhotoPickupOnDelivery` (`canhoto-pickup-settle.support.ts`) fecha, **se já há foto no evento `delivered`** (ver o item abaixo), a coleta aberta da **NF-e** (`pending`/`scheduled` → `collected`) e a ocorrência resolve pelo `system`, na mesma transação. O casamento é pela NF-e, não só pelo vínculo de origem: a nota solta para outra viagem entrega por vínculo novo. Prova: `test/integration/canhoto-retained-move.integration.ts`.
- **Nota com canhoto retido aberto exige a foto na entrega** (21/11/2026): a baixa sem foto resolvia a ocorrência sem canhoto. `requirePhotoForRetainedCanhoto` (`delivery-proof-settings.policy.ts`) força `photo = 'required'` por NF-e com coleta aberta, no snapshot do motorista (`loadCanhotoRetainedNfeDocumentIds`, +1 consulta fixa) e em `resolveProofFieldSettings` (pendência, bot e anexo); a baixa continua aceita sem foto e fica como pendência de comprovante. **A coleta e a ocorrência só fecham com a foto**: `settleCanhotoPickupOnDelivery` devolve `none` sem prova `photo` no evento `delivered`, e `settleCanhotoPickupOnProofSaved` (anexo do app/bot e canhoto do escritório) fecha quando a foto chega. A transição genérica `delivered` (sem evento de parada) **não** fecha a coleta: a nota fica entregue, aparece como comprovante pendente (a regra vale em `proof-pending.query.ts`, nas pendências do motorista e na nota de pontualidade) e a coleta fica aberta: o anexo posterior exige o evento `delivered` de parada, que essa transição não cria, então hoje só a baixa pelo campo (`markDocumentDelivered`) fecha. Pendência conhecida, fora desta correção. Prova: `canhoto-retained-move.integration.ts`.

## A ordem das paradas nasce no rascunho (spec 323, ADR-0044 §1)

- **Ordenador por estrada, nunca linha reta.** `orderStopsByRoad` (`trips/domain/draft-stop-order.policy.ts`) é puro: vizinho mais próximo a partir do barracão e 2-opt com realocação, sobre a matriz N×N do OSRM (`RoadMatrixPort`, `osrm-road-matrix.gateway.ts`, `GET /table/v1/driving`, timeout 5 s, falha = `null`). `haversine` é proibido no módulo (`test/trip-domain/draft-stop-order-no-straight-line.contract.ts`).
- **Quem roda.** `orderDraftTripStops` (`order-draft-trip-stops.use-case.ts`) é chamado por `linkDocument` e `linkDocumentsBatch` depois do vínculo, por `order-draft-trip-stops-gracefully.ts` (nunca derruba o vínculo). Só em viagem `draft`/não despachada: a porta de não-retorno é `checkTripAcceptsLinkage`. O aceite multiveículo vincula com `orderStops: false` e ordena uma vez no fim.
- **Origem e falha.** `trips.stop_order_source` ∈ `unordered | suggested | manual` e `trips.stop_order_error_code` (`ROUTING_MATRIX_UNAVAILABLE`, `ROUTING_DEPOT_NOT_GEOCODED`, `ROUTING_TOO_MANY_STOPS`, nulo sem falha). Quem grava: o ordenador (`suggested`), o reordenar manual `PUT .../stops/order` (`manual`), o aceite da 058 (`suggested`). **Numa falha a origem `manual` continua `manual`** (só o código é gravado).
- **Nota nova.** Origem `manual` não é desfeita: `insert_new` encaixa a parada na melhor posição de inserção e mantém a ordem relativa das demais (`resolveDraftStopOrderMode`). Origem `suggested` ou `unordered` reordena tudo.
- **Sem coordenada vai para o fim** (RF3), em ordem relativa atual. Geocodificação que termina depois **não** reordena sozinha: vale o botão.
- **Botão Ordenar paradas.** `POST /trips/:id/stops/auto-order` (`trip.manage`, 409 em viagem despachada): refaz também a ordem manual e recongela a rota. Escrita sempre por `reorderTripStops` (`source` padrão `manual`), nunca pelo repositório.
- **Viagem antiga não é reordenada.** A migration `trip_stop_order_source` deixa tudo `unordered`; só viagem tocada depois entra no ordenador.
- **Testes:** contratos `test/trip-domain/draft-stop-order.contract.ts` (propriedades com semente fixa) e `test/trip-stops/order-draft-trip-stops.contract.ts`; integração com Postgres `test/integration/draft-stop-order.integration.ts` (CA1–CA4, na lista do `test:integration`). Detalhe e evidência: `specs/323-paradas-ordenadas-no-rascunho/evidence.md`.

## A API de integração (spec 341)

`integration-api/`: chave por empresa (`integration_api_keys`, só o hash SHA-256; a chave `tms_…` aparece uma vez na criação) com
capacidades `quote`/`pickup`. Administração em `/integration-keys` (`settings.manage`, auditada **sem** a chave nem o hash);
rotas do parceiro em `/integration/freight-quotes` e `/integration/pickup-requests[/:id[/cancel]]`, **anônimas para o roteador**
(a credencial é a chave, resolvida no `parse`; a empresa vem dela, nunca do corpo), com balde por IP e por chave no Postgres.
Cotação devolve só `total`/`currency`/`validUntil`; o pedido (`source = 'integration'`, sem contratante) leva `integration_key_id`
e só a chave que o fez o lê ou cancela (outra → 404). Webhook e tela de chaves ainda não existem. Detalhe: `specs/340-*` e o
documento do parceiro em `docs/integracao/api-de-integracao.md`.

**A cotação é por endereço, nunca por km do parceiro** (spec 342). `createCalculateFreightQuoteByAddressUseCase` localiza origem e destino
(`geocoded_addresses`, depois Google; `city` é recusado), mede a estrada pelo `readRouteGeometry` da viagem e entrega a distância e o pedágio
por eixo ao cálculo de sempre. Recusas: `FREIGHT_QUOTE_ADDRESS_NOT_LOCATED` 422, `_ROUTE_UNAVAILABLE` 503, `_TOLL_UNKNOWN` 422 (catálogo
vazio/velho ou praça sem tarifa). `distanceKm` e `tollAmount` no corpo são 400. Rotas: `/integration/freight-quotes` (parceiro) e
`POST /freight-quotes/by-address` (`freight.simulate`). Detalhe: `specs/342-cotacao-por-endereco/`.

## O XML da nota vai ao cliente (spec 349, T1)

Envio do XML da NF-e ao cliente da entrega, pelo motorista (`POST /me/trips/current/documents/:documentId/nfe-xml-delivery`,
`trip.report`) ou pelo escritório (`POST /trips/:id/documents/:documentId/nfe-xml-delivery`, `occurrences.resolve`); o
automático sai no **despacho** e no vínculo tardio, nunca no rascunho. Registro em `nfe_xml_deliveries`, chave idempotente
por nota e endereço **sem a parada** (`deriveNfeXmlDeliveryBaseKey`); nota cancelada ou denegada é 409. A lista de propósitos de
contato (`DELIVERY_CLIENT_CONTACT_PURPOSES`, com `nfe_xml`) é separada da de tipos de ocorrência (`CLIENT_EMAIL_TYPES`):
os leitores da 279 filtram `DELIVERY_CLIENT_EMAIL_PURPOSES` até o painel aceitar `nfe_xml` (T4). A thread de e-mail
`nfe_xml_delivery` não tem contratante. Repetir o POST com a **mesma** chave de idempotência devolve `200` com o pedido guardado (`replayed` no caso de uso, retirado do corpo); `201` só na primeira criação. Na T1 as rotas existem mas **não estão no `main.ts`** (T2). Detalhe em
`specs/349-xml-ao-cliente/`.

## O resumo e a lista do portal contam no servidor (spec 353)

`GET /client/me/delivery-summary` e `GET /client/me/deliveries` aceitam só `from`/`to` (`AAAA-MM-DD`, Brasília; padrão 30
dias, teto 366, senão 400) e a lista, `cursor` opaco. Nota em andamento entra **sempre**; as demais pela emissão ou pela
entrega/devolução no período. Lista e resumo usam a mesma `buildPeriodCondition`; a situação em SQL
(`contractor-delivery-stage.support.ts`) espelha `toDeliveryView` do portal. O recorte continua só de
`resolveContractorScope`. Publicar a API antes do portal. Detalhe: `specs/353-*/`.

## O assistente do portal responde por regras e guarda o que não sabe (spec 354, ADR-0118)

`POST /client/me/assistant/questions` (`deliveries.track`) recebe `{ text }` (1–300) **ou** `{ suggestionId }`, corpo
`.strict()` (recorte, documento ou empresa no corpo → 400), limite `contractor-assistant` de 30 por 300 s por empresa e
usuário no Postgres (429 com `Retry-After`). Responde `{ outcome: 'answered', intent, cards, suggestions }` ou
`{ outcome: 'unanswered', questionId, suggestions }`. O motor é puro (`contractor-portal/domain/assistant/`), o recorte
sai só de `resolveScope` e a sugestão vira o intent dela sem passar pela fila. Sem resposta, a pergunta vai para
`contractor_assistant_questions` (contratante só quando o recorte é de um; admin sem vínculo grava nulo); texto só de
pontuação (`empty`) não grava. A mesma pergunta normalizada do mesmo usuário não duplica: pendente nunca, tratada dentro
de 24 h (índice único parcial das pendentes + checagem no repositório). `GET /client/me/assistant/questions` lista as 50
mais recentes **do próprio usuário** (situação `pending|answered|closed`; automática e descartada são `closed`) e
`POST .../:id/read` marca a resposta lida (idempotente; pergunta de outro usuário ou empresa é 404). Recurso desligado
(`assistant_enabled`) é 404 nas três rotas antes de qualquer consulta. **O texto nunca vai a log** (A8): o log
`contractor_assistant_question` leva só `questionId`, intent/`hint`, `reason`, `outcome`, `deduplicated` e duração —
contrato CA09 captura os logs e procura o texto. Detalhe: `specs/354-*/`.

## A aba Coletas é uma chave por contratante (spec 354, RF-B6)

`contractors.show_pickups_in_portal` (padrão `true`; a migration desligou quem nunca teve `pickup_requests`). Muda por
`PUT /contractors/:id/portal-pickups` (`users.manage`, corpo `{ enabled }` estrito; não entra no PATCH do cadastro) e grava
`audit_logs` `contractor.portal-pickups.changed` com antes/depois na mesma transação (mesmo valor não audita). As três rotas
de coletas do portal (`GET`/`POST /client/me/pickup-requests`, `POST .../:id/cancel`) resolvem o recorte por
`resolvePickupScope`: só os clientes da conta com a chave ligada; nenhum ligado → **403 `CONTRACTOR_PICKUPS_NOT_ENABLED`**
antes de ler ou gravar (conta sem vínculo segue `CONTRACTOR_NOT_BOUND`; pedido de cliente desligado responde como
inexistente). `GET /client/me/portal-features` ganha `pickupsEnabled` (algum cliente do recorte ligado; admin sem vínculo
considera todos). A rota do escritório (`/pickup-requests`) e o pedido por chave de integração não dependem da chave.

## O tempo por etapa da ocorrência (spec 354, RF-B1)

`GET /client/me/delivery-breakdowns/occurrence-stages` (`deliveries.track`, só o período, `strictObject`): média, em minutos
inteiros e por tipo, de aberta → resposta da contratante (primeira mensagem `inbound` da conversa `contractor`; o aviso a ela sai
`automatic` no registro e não conta; a do motorista é interna), → resposta entregue ao motorista (primeiro `resolved` com
`contractor_reply_id`, medido em produção em 04/12/2026: 68 de 73), → tratativa decidida (`decided_at`, só tipo com
tratativa; sem ela o marco some) e → resolvida (primeiro `resolved` por `seq`,
nunca `created_at`). Etapa sem as duas pontas não entra na amostra, mas a resposta é `{ types }` com as quatro etapas sempre listadas por tipo (`averageMinutes: null`, `samples: 0` sem amostra), `hasCase`, `contractorSentCount` (ocorrências com mensagem de saída na conversa `contractor`, o aviso automático conta; zero = o tipo não passa pela contratante e o portal escreve "não passa pela contratante" em vez de "—" nas etapas dela) e as ocorrências em aberto (`openCount`, `openAverageAgeMinutes`, sem nenhum `resolved`; o portal mostra isso dentro de "Ocorrências por tipo"). Recorte pela
fronteira da 164 (`buildScopeCondition`) + empresa + `created_at` no período; uma passada no banco (subselect por ocorrência,
agrupamento por tipo). Consulta em `contractor-occurrence-stage.query.ts`.

## O tempo no cliente (spec 354, RF-B2)

`GET /client/me/delivery-breakdowns/recipient-dwell` (mesmo molde e schema estrito): permanência da chegada (`arrived`, da
parada) à baixa (`delivered`, da nota) por destinatário, ambos no `deliveredMomentSql`. A chegada vale só se não passa da baixa
(baixa antes da chegada, sem chegada ou sem baixa ficam fora). Par com `recorded_together` (ADR-0113) fica fora da conta e é
contado em `recordedTogether`. Lista da maior mediana à menor (média, `percentile_cont(0.5)`, entregas, acima de 60 min), até 50
linhas + `recipientTotal`; o documento do cliente nunca sai. Base única `withContractorScope`; consulta em
`contractor-recipient-dwell.query.ts`; índice `trip_stop_events_company_stop_created_at_idx`.
