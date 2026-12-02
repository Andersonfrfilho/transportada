## worker-transportada

Histórico completo e narrativas: `docs/ai-context/worker-transportada.md`.

RabbitMQ via `@adatechnology/rabbitmq-provider` — **sem BullMQ/Redis**. Topologias em
`src/messaging/`, cada trilho com main/retry/dead: `nfe-import.v1`, `nfe-distribution.v1`,
`cte-issuance.v1`, `aggregate-attachment.v1` (+ `synthetic.v1`, proibido em production). Padrão de
nome: `${QUEUE_PREFIX}.<rota>.v1.{main,retry,dead}.{exchange,queue}`.

Envelopes Zod versionados (`*-envelope.schema.ts`), backoff por política, idempotência via tabela
`processed_messages`, outbox relay (polling 1s, lease 30s) sobre `processing_outbox` e
`cte_issuance_outbox`.

Entrypoint `src/main.ts` → `startWorkerRuntime`. Cada consumer é `start*Consumer` em
`src/runtime/`, recebe `{config, logger, provider}` e devolve `{cancel()}`; a lógica fica em
`src/<contexto>/application/`. Dependências injetáveis via `WorkerRuntimeDependencies` — é assim que
os contract tests substituem RabbitMQ e banco.

**As rotinas agendadas são um registro, e ele é parcial de propósito.** `startJobRunConsumer` recebe
`routines: JobRoutineRegistry` (`Partial<Record<ScheduledJob, JobRoutine>>`); job sem rotina
registrada pousa em `job_run_routine_missing` e fecha como `unexpected_error`. A lista de quem está
registrado é o objeto `routines:` de `src/main.ts` — não se conta aqui, porque envelhece; parte
delas só entra quando a instalação declara a configuração (`geocoding.refine`,
`identity.document.backfill`, `fuel.price.pull`). Comportamento e invariantes de cada uma: detalhe
em `docs/ai-context/worker-transportada.md` § "rotinas agendadas".

## Invariantes que valem antes de editar

- **E-mail sai só daqui** (16/09/2026). Convite, recuperação de senha e notificação passam por
  `createWorkerEmailDriver` (`notification/infrastructure/email-driver.factory.ts`): com
  `RESEND_API_KEY` vai pela API HTTPS do Resend; sem ela, pelo `SMTP_URL` (Mailpit local).
  `EMAIL_FROM` exige um transporte e vice-versa. A API não guarda credencial de e-mail — só
  `EMAIL_CHANNEL_ENABLED`, que anuncia o canal no fan-out. Falha de entrega loga `errorCode`/`outcome`
  do provedor (`readDeliveryFailure`), nunca a mensagem: em produção o SMTP falhava com o log dizendo
  só o canal.
- **Status de nota só muda pela política `nfe-document-status-transition.policy.ts`, com lock por `(company_id, access_key)`, nunca rebaixa** — `cancelled` e `denied` são terminais. Eventos `110111`/`110112` com `cStat` em `{135, 136, 155}` cancelam — **só vindos da distribuição** (evento de upload é gravado, mas não muda status, D21); resumo `cSitNFe '2'` cancela, `'3'` denega apenas de `unsigned`. O lock é `pg_advisory_xact_lock(hashtextextended('nfe-document-status:<empresa>:<chave>', 0))`, tomado antes de toda leitura/escrita de status ou evento da chave. `updated_at` só se move quando o status muda (UPDATE retorna 1 linha). Detalhe: spec 149 (D1–D9, D14–D18), `t3-parecer-architect.md` (A1–A7).
- **Trava contra `cStat 656` é `nfe_distribution_cursors.next_allowed_at`, por
  `(company_id, environment)` — nunca a cadência do agendador.** A distribuição assina com o
  certificado de **CT-e** (`NFE_DISTRIBUTION_CERTIFICATE_PURPOSE`); detalhe: docs/ai-context
  § "cStat 656".
- **O anexo do agregado é lido em `worker_thread`, e só ele** (ADR-0053) — `pdf.js` numa thread
  separada, `prefetch: 1` só nesse consumidor, `new Worker(url)` exige caminho de arquivo de
  verdade (`*.worker.ts` é entrypoint do `bun build`, coberto em
  `test/build-entrypoints.contract.test.ts`). Detalhe: docs/ai-context § "anexo do agregado".
- **A foto da CNH da ficha do motorista** (spec 295 Fase 4): depois de gravar a leitura, `extractAttachmentFields` chama `applyCnhProfilePicture` (melhor esforço, nunca recicla a mensagem) — `cnh-face.worker.ts` roda pdf.js + sharp + onnxruntime-web (WASM) + UltraFace RFB-320 (`assets/ultraface-rfb-320.onnx`, copiado pelo `Dockerfile`, sha256 em `cnh-face.constant.ts`) numa thread sem log; aceita só rosto único, nota ≥ 0,98 e recorte ≥ 120 px e entrega o WebP à API (`PUT /fleet/driver-attachments/:id/cnh-picture`), que decide. A credencial é própria (`CNH_PICTURE_CLIENT_ID`/`CNH_PICTURE_CLIENT_SECRET`, as duas juntas com `API_BASE_URL` e `KEYCLOAK_TOKEN_URL`): ausente, a foto fica desligada (um log `cnh_picture_disabled` no boot) e a leitura da CNH segue. Modelo e WASM carregam a cada mensagem (~0,2 s por documento): aceito no volume atual (um evento por cadastro); thread persistente só se o volume crescer. Backfill: `bun run backfill:cnh-picture` (dry-run por padrão, `--confirm` grava; pede aprovação em staging/produção); o mesmo passe refaz a publicação no Keycloak das fotos da CNH com `published_at` nulo.
- **Quem escolhe o mecanismo é a assinatura do arquivo; quem escolhe o mapa é o documento**
  (spec 071) — `document-extraction.gateway.ts` decide PDF (`%PDF`, `worker_thread`+pdf.js) vs
  imagem (`PNG`/`JPEG`, `tesseract-server`); dentro do PDF o mapa de campos vem do **título** do
  documento, nunca do tipo declarado pelo cliente. No OCR (imagem) é o inverso — o mapa vem do tipo
  declarado. Detalhe, inclusive o caso da CNH-e: docs/ai-context § "mecanismo e mapa".
- **OCR nunca volta ao formulário do candidato** — grava em `extracted_fields`, revisado pelo
  operador. Leitura que não reconhece nada grava `null` e fecha (resultado, não falha); só falha de
  parse e de banco recicla mensagem.
- **Schema Drizzle das tabelas consumidas é duplicado por cópia** no worker (38 arquivos `*.schema.ts`
  em `src/database/`) e no cron (oito). Mudou tabela na API? confira as cópias — migrations só
  rodam na API.
- **A transcrição de áudio é a rotina `conversation.audio.transcribe` (spec 264, ADR-0103).** O ciclo só faz SQL e
  entrega ao executor em processo, que roda **uma execução por vez** e nunca bloqueia o consumidor de job-run.
  A rotina **nunca loga texto**: só ids, estado, código e tentativa. Sucesso fecha `succeeded`; os únicos desfechos
  próprios são `already_running` e `runner_lock_expired`. O lease é `2 × AUDIO_TRANSCRIPTION_TIMEOUT_MS` + 195 s,
  porque o `whisper-local` usa o timeout duas vezes; a trava é lote × lease. Falha de infraestrutura devolve a
  tentativa e repete em 30 min; desligamento devolve a linha em posse. A rotina nasce pausada e não é registrada sem
  modelo ou ferramenta. Detalhe: `docs/ai-context/worker-transportada.md` § "A rotina `conversation.audio.transcribe`".
- **O canhoto da foto do bot é lido por OCR local numa thread permanente** (spec 294 T4.8, ADR 0113 §5): PP-OCRv4 em `onnxruntime-web`
  WASM, modelos em `CANHOTO_OCR_MODEL_DIR` (baixados no `Dockerfile`) e carregados **no boot** (prazo próprio de 120 s; até lá 503), uma leitura
  por vez, prazo `CANHOTO_OCR_TIMEOUT_MS`, uma esperando e uma por empresa (o resto = 503 na hora; a API então pergunta a nota). Só JPEG/PNG pelos
  bytes (senão 415), teto de 40 MP antes de decodificar (`openCanhotoImage`).
  Rota interna `POST /internal/bot-canhoto-reads` com o mesmo token do áudio do bot; devolve só marcas e notas casadas — **o texto lido nunca é
  logado nem guardado**. `CANHOTO_OCR_ENABLED`: ligado fora de produção, desligado em produção (pico de ~740 MB). Núcleo em
  `src/canhoto-ocr/`; a API decide o que fazer com o veredito.
- **O áudio do bot do WhatsApp é transcrito na rota interna `POST /internal/bot-audio-transcriptions`** (spec 292 T9),
  no mesmo servidor do healthcheck, só com `BOT_AUDIO_TRANSCRIPTION_TOKEN` e a transcrição configurada (senão 404).
  Uma por vez, 3 na fila (depois 503), 8 MB, nada gravado e nada de texto em log. No Railway, `WORKER_HOSTNAME=::`.
- **A busca de NF-e por chave tem trilho próprio** (spec 298): `nfe-access-key.v1`, consumidor `startNfeAccessKeyConsumer` (prefetch 1) e caso de uso
  `process-access-key-lookup` em `src/nfe-access-key-lookup/`. Orçamento por `(empresa, ambiente)` em `nfe_access_key_lookup_budgets` (15 por hora, 656 abre
  65 min), nunca o cursor da distribuição; o 656 é um só para o serviço: o da distribuição trava a busca e o da busca pausa a distribuição (que não gasta a cota). Erro de dado (importId, ambiente, SHA do objeto, chave) é `NfeAccessKeyLookupNonRetryableError`: fecha a busca e vai à fila morta sem nova consulta. Só guarda o XML quem é parte (emitente, destinatário, transportador ou `autXML`). `procNFe` entra pelo escritor comum (`source = 'access_key'`); a nota que a distribuição já trouxe é reaproveitada, sem
  consulta nem orçamento. A rotina `nfe.distribution.pull` devolve ao trilho as buscas `waiting` vencidas, no máximo o que cabe no orçamento (leitura sem reserva).
  Log só com `accessKeyLast4`, nunca a chave inteira. Detalhe: `specs/298-a-nota-bipada-vem-da-sefaz/`.
- **A planta do baú é calculada aqui** (ADR-0063, spec 145) — consumidor `CargoLayoutConsumer`
  reclama pedidos por hash, executa `@adatechnology/cargo-placement` em `new Worker()` com orçamento
  `CARGO_LAYOUT_TIME_BUDGET_MS` (padrão 120s, escada 120/240/480 em retry), prefetch 1, schema estrito
  da coluna `input` que **deve** acompanhar `StoredCargoLayoutInput` da API (campo novo na API sem
  sync vira `failed` no decode Zod). Tabela `trip_cargo_layouts`, outbox `trip_cargo_layout_outbox`,
  reivindicação nula/hash superado → ack; lease em `updated_at` para recuperar `running` órfão. Detalhe:
  docs/ai-context § "A planta sai do event loop", ADR-0063 §1–7, spec 145 T7–T9.
- **Sem origem configurada, o barracão do solver é o endereço fiscal da empresa** (spec 097 D7):
  `resolveDepotOrigin` é cópia por valor da API com contrato de paridade, e a fila do
  `geocoding.backfill` inclui `company_fiscal_profiles`. Detalhe: docs/ai-context § "O barracão sem
  configuração".
- **A importação grava `nfe_package_boxes.carton_gtin`** (fiscal-provider 0.3.2): `cEAN` vence,
  `cEANTrib` só com o `cEAN` ausente, dígito GS1 conferido e DUN-14 reduzido a GTIN-13 por
  `carton-gtin.policy.ts` — cópia por valor de `reduceToGtin13` da API, com contrato de paridade.
  Inválido ou "SEM GTIN" fica nulo; linha existente só ganha GTIN onde é nulo, nunca troca o
  gravado nem a medição. Caixas antigas: `backfill:nfe-package-box-gtin` (dry-run padrão,
  `--confirm` grava, `--company-id=` restringe); no contêiner, o mesmo arquivo em
  `dist/nfe-imports/`.
- `FISCAL_ENVIRONMENT` (`homologation`|`production`, padrão `production`) só é lido pela
  reconciliação de NFS-e; a distribuição de NF-e usa o ambiente por empresa
  (`company_fiscal_profiles`).
- **O e-mail à contratante sai num único envio com todos os destinatários no `to`, nunca
  `toAddresses[0]`** — teto `CONTRACTOR_MAIL_MAX_RECIPIENTS = 50`, cópia por valor da API com
  contrato de paridade (spec 150 T302). Detalhe: docs/ai-context § "O e-mail à contratante sai para
  todos os destinatários".
- **O feriado municipal fecha só a parada da cidade dele no roteirizador** — a janela do cliente é resolvida por
  `(cidade da parada, CNPJ)` (`drizzle-pool-window.query.ts`), nunca com os feriados de todo o roteiro. Detalhe:
  docs/ai-context § "O feriado municipal no roteirizador vale só para a parada da cidade dele".
- **A limpeza do limitador de taxa (`rate_limit_windows`) é rotina daqui, não da API nem do cron**
  (spec 150 T406) — `rate-limit.window.purge` apaga janela com mais de 48 h. Detalhe: docs/ai-context
  § "A limpeza do limitador de taxa é rotina do worker".
- **A conversa da ocorrência (spec 183) tem três partes aqui:**
  - **E-mail recebido vira mensagem da conversa**, com os anexos conferidos pelos bytes: até 5, sem
    a parte `inline`, MIME até 25 MB. O objeto sobe antes da transação e é descartado quando ela
    falha. O `From` e o `dkim_result` são gravados como chegaram; **quem decide a identidade é a
    leitura da API**, e só com DKIM alinhado (T903, S2).
  - **O e-mail enviado leva os anexos da conversa.** Anexo sumido, apagado (`status = 'deleted'`) ou
    com sha256 divergente é falha permanente, **nunca envio sem o arquivo** (T903, F1).
  - **O pedido de upload vencido sai do bucket e fecha como `expired`.** É a mesma unidade da spec
    179, com `skip locked`.
  - A política de anexo e a de status são cópias por valor da API, com contrato de paridade.
  - Detalhe: docs/ai-context § "A ocorrência tem duas conversas".

- **A prévia da carga é lida e vinculada aqui** (spec 237, ADR-0094 §8) — trilho `cargo-preview.v1`,
  prefetch 1. A leitura roda numa `worker_thread` terminada em 10 s (`PREVIEW_PARSE_TIMEOUT`; o Bun
  ignora `resourceLimits`, o teto de memória são os tetos do leitor); reentrega de prévia já `processing`
  não relê; o vínculo tem 5 s por prévia e `statement_timeout` de 30 s; o objeto é achado pela linha,
  nunca pela mensagem, e acima de 960 KiB nem é baixado (revisão de segurança, ADR-0094 §8). O leitor e a política de vínculo da API estão em `src/cargo-receiving/domain/` por
  **cópia por valor idêntica** (contrato de paridade byte a byte): mudou lá, copie aqui. O vínculo toma a
  trava advisory do contratante (a mesma da API) e grava só o que mudou; item decidido pelo operador
  nunca é relido. **Toda nota nova pede a reavaliação** em `writeDocumentChildren`, num `SAVEPOINT` que
  nunca derruba nem espera a importação, coalescida e adiada 30 s. Detalhe: docs/ai-context § "A prévia
  da carga é lida e vinculada aqui".

- **A prévia também chega por e-mail encaminhado** (spec 237 T4.6/T4.7a/T4.7c/T4.7d, ADR-0094 §10) — ramo `previewIntake`
  (`src/cargo-preview-email/`) dentro de `contractor-mail-inbound.v1`, consultado **só quando nenhuma conversa casa**
  (**a conversa vence** se o e-mail traz os dois endereços); só entra a mensagem que casa o token de um perfil (hash em
  `contractor_receiving_profiles`, espaço distinto do das conversas), o resto segue o trilho da 143/183. Encaminhador e
  remetente original em listas **separadas** do perfil; DKIM só do encaminhador (o do contratante se perde:
  `docs/SECURITY.md`, 2026-10-06) e **`l=` nunca alinha** (vale para a conversa também). **O cabeçalho do MIME é medido
  antes de qualquer `dkimVerify`** (`mime-header-bounds.policy.ts`, regra de linha da `mailauth`: 64 KiB a seção, 2 KiB
  por campo que identifica — `from`, `sender`, `reply-to`, `return-path`, soma dos repetidos —, 8 KiB por destinatário e 16 KiB na
  soma deles, 8 KiB os outros, 8 `DKIM-Signature` e 3 `ARC-*`; nome de campo com espaço exótico antes do `:` recusa; o
  `addressparser` é quadrático e a `mailauth` faz um hasher por assinatura) — na conversa a mensagem hostil vira DKIM
  `absent`, sem anexos; a mensagem anexada que a prévia abre passa pela mesma barreira, e **a conversa não deixa o PostalMime
  abrir a `message/rfc822` aninhada** (`inbound-mail-parts.service.ts`): mais de 1000 linhas `--` recusa
  (`mime-part-bounds.policy.ts`) e as aninhadas abertas dividem um orçamento de 5. **O DKIM tem prazo de 15 s**
  (`DKIM_VERIFICATION_DEADLINE_MS`; estourou = `unverifiable`) e **o `From` do MIME tem de ser o `headerFrom` que a
  `mailauth` alinhou** (`verifyWithHeaderFrom`; divergência = `FORWARDER_FROM_MISMATCH`: o leitor de remetente exige o
  endereço literal no fim do valor, as aspas não escondem um segundo `<…>`). Janela por contratante com dois contadores
  pelo relógio do banco: 20 autenticados fecham download e DKIM (rastro `RATE_LIMITED`) — **autenticado é o que o
  encaminhador prova**: as seis recusas anteriores à lista do remetente original (`PREVIEW_EMAIL_UNPROVEN_REJECTIONS`) não
  contam, mesmo gravadas `aligned`; 100 recusas só param de **gravar** — a checagem barata continua e o encaminhador
  legítimo não fica trancado. DKIM sem veredito repete a entrega (só de assinatura **alinhada**; `d=` alheio com DNS mudo é
  `not_aligned`) e só a última grava `FORWARDER_DKIM_UNVERIFIABLE`; **a conversa só grava `aligned` com o `From` assinado
  igual ao remetente gravado** (`conversation-sender-identity.policy.ts`); o MIME da mensagem é de quem a registrou (reentrega descarta só a
  planilha da tentativa). Anexo com o teto e o critério do upload; recusa vira linha em `cargo_preview_email_intakes`
  (só código), sem corpo nem eco. O token do endereço é **gerado pela API** (T4.6b, 26 base32 de `getRandomValues`) com a mesma política de hash
  deste ramo — `test/cargo-preview-email/parity.contract.ts` cobra o padrão, o propósito e a expressão do hash dos dois lados. A criação da prévia é **cópia por valor** do upload da API
  (`preview-upload-file.policy.ts`, paridade nos dois sentidos). A planilha nunca é aberta aqui. Detalhe:
  docs/ai-context § "A prévia por e-mail encaminhado".

- **A retenção da planilha é rotina daqui** (spec 237 T4.8, ADR-0094 §11) — `cargo-preview.retention.apply`, diária:
  90 dias depois de a prévia (`ready`/`failed`) ficar **sem item em aberto**, apaga do bucket a planilha e o MIME
  bruto do e-mail encaminhado, marca `stored_objects` como `deleted` (nunca apaga a linha, nunca anula
  `raw_object_id`) e anula `recipient_name`, `address`, `neighborhood`, `postal_code` dos itens. O marcador é o
  evento `retention_applied` (sem coluna nova); uma transação por prévia, bytes **antes** de qualquer escrita,
  trava do contratante sem esperar. Prévia com item em aberto nunca é tocada. `CARGO_PREVIEW_RETENTION_DAYS` é
  cópia byte a byte da API. Detalhe: docs/ai-context § "A retenção de 90 dias dos dados da planilha".

- **Os feriados vêm da FeriadosAPI por uma rotina daqui, e ela é inerte sem chave** (spec 252, ADR-0100; spec 262) —
  `holiday.provider.pull` (`src/holiday-provider-pull/`, diária, pausada de fábrica pela migration): descobre as
  cidades de destino físico das notas (cursor, `resolvePhysicalDestination`, código de cidade filtrado em TypeScript
  **antes** do upsert), busca `(cidade, ano)` no fornecedor com limitador de 1,2 s, teto de 100 requisições por ciclo e
  orçamento mensal por **upsert** (incrementado antes da chamada), e aplica no calendário da empresa com
  `ON CONFLICT DO NOTHING` sob a trava de calendário da 238 (digitada e gerada por regra vencem; supressão respeitada;
  só datas de hoje em diante em São Paulo; nacional só confere paridade). **Registrada sempre; a chave e o orçamento moram no banco** (`holiday_provider_settings`, selados pela API, configurados
  na tela da instalação) **e são lidos a cada ciclo** — não existe variável de ambiente (`FERIADOS_API_TOKEN` e
  `FERIADOS_API_MONTHLY_REQUEST_BUDGET` saíram; se sobrarem no Railway, são ignoradas). Sem chave a busca não roda
  (contador `token_missing`, 0 requisições, `succeeded`; a descoberta e a aplicação seguem), chave que não abre fecha
  `credential_unreadable`, erro de banco na leitura (tabela ausente) fecha `unexpected_error` — nunca `token_missing` —, e o
  orçamento é `coalesce(monthly_request_budget, 4500)`. A chave lida vale até o fim do ciclo (≤ 100 requisições, ~2 min): chave
  removida no meio dele continua em uso, e "Remover chave" **não para a aplicação** do cache global — quem quer parar tudo pausa a
  rotina ou desliga a importação da empresa. O `.railway/railway.ts` mantém as duas variáveis como legado até a T4.4. O selo é
  cópia por valor da API (só `decrypt`, paridade do AAD e do plaintext). **Nenhuma mensagem de erro, contador ou log carrega a chave** (o erro
  do cliente é só o código). **A resposta do fornecedor é hostil:** corpo com teto de 512 KB lido por stream, `Retry-After` entre 60 s e
  24 h, controle removido do nome, 404 no nacional/estado = contrato quebrado, 3 falhas de rede seguidas abrem o disjuntor,
  402/403 numa cidade restringe só o par por 30 dias, e orçamento esgotado só encerra o ciclo (nenhum par muda). As tabelas do cache são globais, sem `company_id`, e o schema Drizzle delas é cópia por valor com
  contrato de paridade. Detalhe: docs/ai-context § "A importação de feriados da FeriadosAPI".

- **O comprovante enviado sem redução é tratado aqui** (spec 265, fase worker) — trilho `delivery-proof-processing.v1`
  (prefetch 1, 4 retries de 15 s), relay sobre `delivery_proof_outbox`, evento só para `variant = original` (o `reduced`
  segue na rotina `trip.canhoto.read`). A imagem roda numa `worker_thread` (`delivery-proof-image.worker.ts`, prazo 45 s) com
  `setInterval` ocioso de propósito: **o Bun não segura o laço de eventos enquanto o wasm do jsquash instancia** e a thread
  saía com código 13 sem erro. O cabeçalho é lido antes de decodificar (teto 40 MP, anti decompression bomb); a orientação EXIF
  vira pixel (o decodificador não aplica) e o reencode descarta EXIF/GPS. Régua: lado 2000 px, JPEG em degraus até ~900 KiB,
  teto 960 KiB; miniatura 320 px, alvo 60 KiB, teto 128 KiB — cópias por valor, presas em `test/delivery-proof-processing/`.
  Ordem que torna cada passo repetível: objetos novos no bucket → troca `object_id` (uma transação, guardada por estado e
  original esperado) → leitura do código **sobre o original** (reporta pela rota do robô da 222; falha **não** segura o
  `ready`, a rotina agendada refaz sobre o leve) → apaga o original do bucket → numa transação anula `original_object_id`
  (FK `restrict`), fecha `ready` e marca o `stored_objects` como `deleted`. Falha em qualquer ponto antes mantém o original;
  esgotadas as tentativas, `processing_failed` só com **código** em `processing_error`. Evento velho (`objectKey` ≠ original da
  linha) é descartado. A fila de `trip.canhoto.read` espera `received`/`processing` e lê `coalesce(original_object_id, object_id)`.
  A leitura do código de barras compartilha `canhoto-barcode.reader.ts` com a thread do canhoto.

## O expurgo de posição (spec 196, ADR-0081)

`trip.location.purge` (`trip-location-purge/`) varre **as cinco tabelas** de evento com ponto, uma por vez e
com teto de lotes por tabela, apaga `latitude`, `longitude`, `accuracy_meters` e `captured_at` pelo prazo da empresa e
marca `location_state = 'expired'`, preservando o evento; os pings ao vivo têm corte próprio (36 h) e **rodam sempre**. ⚠️ Quem liga o expurgo das
cinco tabelas é a **empresa, na tela** (spec 239): o worker lê `company_location_retention_settings` a cada ciclo, num
`UPDATE` único com `CROSS JOIN LATERAL` por tabela, e cada empresa vale pelo próprio prazo (30–90 dias) depois da
carência de 24 h. Sem linha ou desligada, nada é apagado; não existe variável de ambiente (`TRIP_LOCATION_PURGE_ENABLED`
saiu e, se sobrar no Railway, é ignorada). O log conta linhas por tabela e `companies`, nunca coordenada, evento ou pessoa. Detalhe:
docs/ai-context/worker-transportada.md § "O expurgo de posição".

## O e-mail da contratante cai no Mailpit fora de produção (spec 268)

⚠️ A linha de `contractor_mail_messages` diz por onde sai (`transport`). `sandbox_smtp` é enviada por
`sandbox-smtp-mail.gateway.ts` (nodemailer direto — o driver do `email-provider` tem um destinatário só e nenhum anexo)
no `SMTP_URL`, de `message.fromAddress`, com todos os destinatários e anexos, **sem `Reply-To`**, e **nunca lê a configuração
da empresa nem fala com o Resend**. Sem `CONTRACTOR_MAIL_SANDBOX_SMTP=true` neste worker, a linha falha sem enviar
(`sandbox_disabled`); o modo com `APP_ENV=production` derruba o boot, e exige `SMTP_URL` e `EMAIL_FROM`. Todos os destinatários
recusados é falha permanente; erro de conexão propaga e a fila tenta de novo. Log só com `messageId`/`threadId`/motivo.
Contrato: `test/contractor-mail/sandbox-outbound.contract.ts`, `test/contractor-mail-sandbox-environment.contract.test.ts`.

## A cópia no e-mail da contratante (spec 267)

⚠️ A API grava `contractor_mail_messages.cc_addresses` (usuários da empresa, já resolvidos); o worker só a lê
(`message.ccAddresses`, deduplicada, sem quem já está no `To`) e a manda no `cc` do **Resend e do SMTP de sandbox** (vazio não
vai no corpo). O teto `To` + `Cc` ≤ `CONTRACTOR_MAIL_MAX_RECIPIENTS` é conferido **uma vez, antes de escolher o transporte**
(`invalid_recipients`, falha permanente), e os dois gateways mantêm a guarda própria. O sandbox não tem `Reply-To`: a resposta
de um responsável não volta. Nenhum endereço em log. Contratos: `test/contractor-mail/{outbound-message,sandbox-outbound,
resend-mail-gateway}.contract.ts`, `test/integration/contractor-mail-sandbox-outbound.integration.ts`.

## O logo e o remetente do e-mail da ocorrência (spec 272, ADR-0110)

Mensagem `outbound` com `has_inline_logo = true` anexa o logo da empresa da própria mensagem como parte inline `cid:company-logo`
(`company_logos`, `drizzle-company-logo.reader.ts`); o logo sai como silhueta branca em PNG (`white-logo.gateway.ts`, porque o cabeçalho é `#10222c`; se a conversão falhar, vai o original); sem logo, sai sem a parte. O "De" vem de `from_display_name`, saneado de novo
(`sender-display-name.policy.ts`, cópia da API). A fila do automático filtra HTML inseguro por `UNSAFE_EMAIL_HTML_PATTERN` (filtro grosso).
Detalhe: `docs/ai-context/worker-transportada.md` § "O logo embutido e o remetente do e-mail da ocorrência (spec 272)".

## A escada do e-mail e a cadeia de References (spec 274, ADR-0111)

A escada do e-mail tem `read` (`occurrence-conversation/domain/message-status.policy.ts`, como a API). `References` e
`In-Reply-To` saem dos `rfc_message_id` de entrada e de saída da thread (últimos 20, sem encaminhamentos, sem `Message-ID`
próprio). Detalhe: `docs/ai-context/worker-transportada.md` § "O chat da contratante envia por e-mail (spec 274)".

## A NFS-e direta no Sistema Nacional (spec 345, ADR-0117)

- **Roteamento é por tentativa.** `providerConfig.providerApiVersion` = `nacional` manda emissão, cancelamento, status e documentos para `nfse-nacional.client.ts`; `v2`/`v3` seguem na Nota RP. Nota emitida por um provedor continua com ele depois da virada (o rollback só vale para notas novas).
- **O protocolo vive no SDK** (`@adatechnology/fiscal-provider` ≥ 0.6.0): montar e assinar a DPS, emitir, cancelar (101101), `consult`, `deriveNfseNacionalDpsNumber`, `isAmbiguousNfseNacionalFailure`. O worker só faz a cola: validar o payload congelado, mapear para os outcomes da Nota RP, abrir o certificado (`nfse-nacional.resolver.ts`) e carregar a credencial (`drizzle-nfse-nacional-credential.reader.ts`). **Não reimplemente HTTP, XML ou classificação de falha aqui** — vá ao SDK.
- **Credencial é o certificado A1 `cte` ativo e válido**, não `nfse_provider_credentials`. Sem ele a tentativa falha de forma visível (`credential_unreadable`), nunca é confirmada em silêncio.
- **Produção é trava dupla:** `NFSE_NACIONAL_ENVIRONMENT=production` na instalação **e** `fiscalEnvironment='production'` na credencial; senão vai à produção restrita (`tpAmb` 2, sem valor fiscal). Sem a variável, `APP_ENV=production` já vale produção (30/11/2026: a falta dela emitiu a primeira nota real sem valor fiscal).
- **Publicar em etapas (ADR-0081 §9):** o worker vai antes da API e da migration, porque um worker antigo leria `nacional` como `v2`.
- **Sem PDF da DANFSe** ainda (sem endpoint provado); o status pull tolera o erro e guarda só o XML.
