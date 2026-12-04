# Achados de segurança

Achado não vive no histórico de conversa: entra aqui com data, dono e desfecho. Item resolvido não
some — muda para "Fechado" com a data e o que passou a valer.

## Abertos

### 2026-12-03 — spec 354 T5.2 — o roteador não tem teto global por usuário

**Onde:** `apps/api-transportada/src/http/router.service.ts`; rotas do portal em `apps/api-transportada/src/contractor-portal/presentation/`.

**O achado:** o teto é declarado rota a rota (`rateLimit`); uma rota nova sem a declaração fica sem limite, e o contrato
`rate-limited-routes.contract.test.ts` só cobre as rotas que ele lista. Na revisão da 354, cinco rotas de relatório do portal
(quebras, rota, etapas da ocorrência, tempo no cliente, funcionalidades) e a leitura/marcação do assistente estavam sem teto.

**O que passou a valer:** essas rotas dividem o balde `contractor-report` (120 por 5 min por empresa e usuário, Postgres).
**Aberto:** um teto global por usuário autenticado no roteador (todas as rotas, com limite mais duro nas pesadas), como pede
`security.md` §3. Não implementado agora; sem ele, rota nova esquecida continua sem limite. **Desfecho:** aberto.

### 2026-12-03 — spec 354 T5.2 — `zod` 4.4.3 abaixo da versão corrigida (GHSA-mrhx-c7xc-m3w5)

**Onde:** dependência `zod` do monorepo (4.4.3; corrigida em 4.6.6).

**O achado:** a auditoria de dependências da revisão da 354 aponta o advisory GHSA-mrhx-c7xc-m3w5 contra `zod` < 4.6.6.
Fora do escopo da T5.2 (atualização de dependência exige rodar todas as suítes das apps). **Desfecho:** aberto; atualizar
numa task própria, com `bun audit` e `make check`.

### 2026-11-05 — spec 294 S4 — a sugestão de endereço guarda o ponto do motorista e quem a criou

**Onde:** `address_correction_suggestions` (API, spec 294 RF14/RF15); expurgo no `trip.location.purge` do worker.

**O achado:** a sugestão que a chegada da tripulação cria leva `latitude`/`longitude` do aparelho e `created_by_user_id`
— onde uma pessoa estava num instante. Ela estava em `TRIP_LOCATION_UNSTAMPED_TABLES` como "endereço, não posição", sem
prazo nenhum, e o refresh do staging a copiava inteira (`keep`).

**O que passou a valer:** a linha inteira sai 90 dias depois da decisão (aplicada/descartada) ou da criação enquanto
pendente (`ADDRESS_CORRECTION_SUGGESTION_MAX_AGE_DAYS`, `createDrizzlePurgeAddressSuggestions`), no mesmo ciclo do
`trip.location.purge`, **fora** do interruptor da empresa (prazo do produto, como o rastro ao vivo). Uma pendente por
endereço da empresa (a chegada seguinte atualiza a pendente), então a tabela não acumula pontos repetidos. O refresh do
staging copia a tabela vazia (`prune-source.sql`, `empty`). O ponto aplicado direto ao cadastro (`geocoded_addresses`)
é dado de endereço; o vínculo com o motorista fica só na trilha (`geocoded_address_corrections`, ADR-0081).
Teste: `apps/worker-transportada/test/trip-location-purge/address-suggestions.contract.ts` e o caso de integração em
`test/trip-location-purge.integration.test.ts`. **Desfecho:** fechado no próprio dia.

### 2026-11-05 — spec 294 T4.8b — fotos de canhoto de produção usadas para medir e treinar um classificador local

**Onde:** máquina do Anderson, pasta de rascunho da sessão; protótipo em
`specs/294-o-motorista-segue-a-ordem-da-parada/spike-canhoto-gratuito/`. Nada nas apps.

**O que foi feito:** 111 fotos de canhoto de produção (nome, documento e assinatura de recebedor) baixadas só para
leitura, com o número das notas da viagem. Processadas **só localmente** (OCR PaddleOCR, MobileNetV3, Florence-2, todos
rodando nesta máquina); nenhuma foto, texto ou vetor saiu para serviço externo. As fotos de produção não foram abertas
para olhar; texto reconhecido e números nunca foram impressos nem gravados no repositório.

**O que o "treino" deixou:** a opção B é uma sonda linear (1280 pesos + 1 viés) sobre a MobileNetV3 congelada,
treinada **em memória** durante a validação cruzada; os pesos não foram salvos. Os vetores de 1280 posições por foto
(arquivo de rascunho) foram apagados com as fotos, os modelos baixados e o ambiente Python em 05/11/2026. Um
vetor de pooling global não permite reconstruir a imagem legível, mas como nem ele ficou, não há artefato derivado.

**Para quando virar produção:** treinar com foto de produção de novo exige a mesma regra (local, apagar ao fim, só o
modelo fica). Pesos de uma sonda linear ou de uma rede ajustada **não** guardam a imagem, mas uma rede ajustada com
poucas fotos pode memorizar traços; antes de versionar um modelo treinado assim, registrar aqui o conjunto usado e a
data. **Desfecho:** fechado no próprio dia — nada guardado.

### 2026-11-05 — spec 295 Fase 4 — a foto da CNH vira foto de perfil (mudança de finalidade)

**Onde:** `worker-transportada` (`src/cnh-face/`, thread `cnh-face.worker.ts`), `api-transportada`
(`PUT /fleet/driver-attachments/:attachmentId/cnh-picture`, permissão de serviço `driver.cnh-picture`),
tabela `identity_user_pictures` (coluna `origin`), app do motorista (Perfil).

**O que é:** o rosto extraído da CNH anexada à ficha do motorista é **aplicado direto** como foto de perfil
(decisão do dono, 2026-11-05; sem "sugerir e confirmar"). É mudança de **finalidade**: um documento de cadastro passa a
alimentar uma foto exibida ao escritório e à contratante nas conversas. A base legal e a transparência são do
cadastro; a proteção técnica é:

- **Origem gravada** (`cnh|self|admin`). A CNH só entra sem foto ou sobre foto também da CNH, numa única instrução
  `INSERT … ON CONFLICT … WHERE origin = 'cnh'`: envio próprio ou do escritório **nunca** é sobrescrito, nem numa corrida.
- **Transparência no app:** enquanto a origem é `cnh`, o Perfil mostra "Foto tirada da sua CNH — toque para trocar";
  trocar ou remover é um toque (`/me/picture`). Trocar muda a origem para `self`.
- **Só rosto único, nota ≥ 0,98 e recorte ≥ 120 px**; o resto fica com as iniciais, sem nova tentativa.
- **Sem serviço externo:** a detecção roda no worker (onnxruntime-web WASM, modelo UltraFace RFB-320 de 1,2 MB versionado
  em `apps/worker-transportada/assets/`), numa `worker_thread` sem rede e sem log; o documento só existe em memória.
- **Log sem PII:** só o desfecho (`applied`, `kept_existing`, `skipped`, `failed`) e a causa genérica; nenhum
  identificador de pessoa, nota do detector por pessoa ou conteúdo.
- **Rota de serviço:** `driver.cnh-picture` é só do papel `cnh-picture-service`, com client próprio no Keycloak (`transportada-worker-cnh-picture`); o `automation` do worker não a tem, então vazar uma credencial não dá a outra (não concedível a grupo nem a pessoa); o alvo é o
  anexo (a API resolve o usuário e a empresa vem do contexto), nunca um id enviado pelo robô.
- **Backfill** (`bun run backfill:cnh-picture`): `--dry-run` por padrão (só contagens); `--confirm` grava e pede
  aprovação antes de rodar em staging ou produção.

**Risco:** a foto da CNH pode aparecer a quem a pessoa não esperava, e o Keycloak recebe o endereço público da foto
(token imprevisível que gira a cada troca). A sensibilidade é a da foto de perfil, não a do documento.

**Retenção:** a foto de perfil vive até a pessoa ou o escritório removê-la; remover a CNH da ficha não remove a foto.

### 2026-11-05 — spec 091 — documentos do motorista (CNH, RG, comprovante) sem criptografia de aplicação (decisão do dono)

**Onde:** `api-transportada`, `GET/POST/DELETE /fleet/drivers/:id/attachments` e `GET .../:attachmentId/content`
(`fleet/application/fleet-driver-attachment.use-case.ts`), tabela `fleet_driver_attachments`.

**O que é:** o arquivo do documento fica no bucket como está. Por decisão do dono (2026-11-05, ADR-0039 revogada:
perder a chave é perder o dado), **não há criptografia de aplicação**. A proteção é:

- **Bucket privado**, chave do objeto sem dado pessoal (nem CPF, nem nome, nem número da CNH).
- **`fleet.reveal` só para o conteúdo:** `fleet.read` e `fleet.manage` listam e gerenciam, mas não abrem o arquivo.
  A entrega é presigned URL de **300 s** com `cache-control: no-store`.
- **Trilha de auditoria** em anexar, substituir, remover e revelar (ator, alvo, IP, instante; nunca o conteúdo).
  Revelar grava antes de assinar: se a trilha falha, o link não sai.

**Retenção:** o documento vive enquanto a ficha do motorista viver. **Desativar a ficha não apaga os documentos**
(a ficha é desativada, não removida; as FKs são `restrict`). Hoje não existe remoção física de motorista; quando
existir, deve chamar `discardDriverAttachments`, que tira linhas e outbox numa transação e apaga os objetos do bucket
só depois do commit, em melhor esforço (órfão logado com bucket e chave).

**Risco:** quem tiver acesso direto ao bucket (credencial vazada, operador de infraestrutura) lê o documento em claro.

**Mitigação:** credencial do bucket por ambiente, sem compartilhar entre staging e produção; bucket sem acesso público.

**Origem:** spec 091 (T021, T023). Registrado em 2026-11-05.

### 2026-10-11 — spec 264 T0.3 — a transcrição de áudio vira dado pessoal novo: finalidade, retenção amarrada ao áudio e modelo próprio

**Onde:** ainda não existe; é o desenho da spec 264 (D2, D10, D12, RF18) e da ADR-0103. Vai para a rotina de transcrição do `apps/worker-transportada`, para a tabela de texto com `company_id` (migration própria) e para as rotas `/me/trips/current/conversations/**` e `/trips/:tripId/conversations/**` de `apps/api-transportada`.

**O que é:** a transcrição é um texto derivado da voz de quem gravou (motorista, operador, ou contratante quando o áudio chega por e-mail ou portal). Passa a ser dado pessoal com regras próprias, separadas das do áudio.

- **Finalidade:** leitura assistida da conversa por assunto (ajuda de leitura, marcada como de máquina, embaixo do player). Nunca decide, nunca alimenta tratativa, cobrança ou acerto (D4; `conversation-never-decides.contract.ts`).
- **Base:** execução do contrato de transporte, como a spec 264 registra em D10. A spec não cita legítimo interesse nem consentimento, então nenhuma outra base é registrada aqui. Se o controlador quiser outra, a decisão precisa vir antes do primeiro áudio transcrito em produção.
- **Retenção amarrada ao áudio:** a transcrição nunca vive mais que o áudio. Objeto do áudio em `deleted` em `stored_objects` ⇒ a rotina anula `text` e marca o expurgo; a API nunca mostra texto de áudio apagado.
- **Onde aparece:** só nas rotas da conversa por assunto do motorista e do escritório (D12), e na conversa antiga da ocorrência apenas se o mesmo serializador servir as duas. **Nunca** em sino, e-mail à contratante, mensagem de WhatsApp, prévia da lista de conversas, busca, log, Sentry, métrica, evento de outbox, aviso, `clientDiagnostics` ou erro.
- **Log:** só ids, estado, código de erro, duração e motor. Nenhum trecho do texto transcrito entra em log ou mensagem de erro.
- **Processamento:** modelo próprio no worker, sem custo por uso e sem mandar a voz de terceiros a serviço externo (D2, ADR-0103). Groq e OpenAI ficam fora. O WAV temporário vive em diretório próprio e é apagado no `finally`; o disco do contêiner é efêmero.
- **Desligar:** a empresa pode desligar a transcrição (padrão ligada). Desligada, a API devolve `disabled` para todos os áudios da empresa; os textos já gerados ficam ocultos e guardados. Religar mostra de novo, sem transcrever retroativamente o que chegou enquanto estava desligada.

**Risco:** o texto da voz de motorista, operador ou contratante fica legível para quem lê a conversa. Se vazar, expõe o conteúdo falado, e não só o áudio.

**Mitigação:** isolamento por `company_id` com a mesma checagem por objeto da conversa (BOLA das 183 e 263); retenção amarrada ao áudio; nada em log nem em canal de notificação; modelo próprio; desligável pela empresa.

**Origem:** spec 264, T0.3 (D2, D10, D12, RF18). Registrado em 2026-10-11.

### 2026-10-11 — spec 264 T0.3 — o app do motorista passa a pedir microfone e a tocar áudio por `blob:` (`microphone=(self)`, `media-src`)

**Onde:** `apps/frontend-driver`, cabeçalho `Permissions-Policy` e diretiva `media-src` da CSP, a ser alterados na implementação da spec 264 (D11). O desenho é o mesmo do painel (`apps/frontend-transportada`, `server.ts` e `shared/contentSecurityPolicy.service.ts`, 183 T705).

**O que é:** hoje o app do motorista envia `Permissions-Policy: microphone=()` e a CSP não declara `media-src`, então cai em `default-src 'self'` e nem o áudio do bucket toca. A mudança:

- `Permissions-Policy: microphone=(self)`: o motorista grava áudio na conversa da viagem (183 D8, RF17).
- `media-src 'self' blob: <origem do storage de anexos>`: `blob:` serve para ouvir a gravação antes de enviar; a origem do storage entra só como origem exata, sem curinga.
- O portal da contratante segue `microphone=()`.

A autorização é a mesma que o dono deu ao painel em 25/09/2026 (183 T705), quando o painel ainda servia o motorista. A app própria (ADR-0075) nasceu sem ela, e a spec 264 D11 a registra para a app.

**Risco:** com o microfone permitido à origem, qualquer código executado nessa origem passa a poder abrir o microfone. E `blob:` em `media-src` aceita mídia criada no próprio navegador.

**Mitigação:**

- `(self)` exato, sem `*`, e sem iframe de terceiro herdando o microfone. O contrato de cabeçalhos exige essa forma exata, como no painel.
- `media-src` não afrouxa `script-src` nem `default-src`; a diretiva só recebe `'self'`, `blob:` e a origem do storage.
- O microfone só abre no clique em "Gravar áudio", a trilha para ao terminar ou ao sair da tela, e a gravação para sozinha em 5 min.
- O áudio existe só como blob até o operador escolher "Usar áudio". Ele sobe por URL assinada, é conferido pelos bytes (OGG, MP4 ou WEBM) e vai ao bucket privado com a retenção dos anexos.
- Que o blob não sobreviva ao fechamento da tela precisa ser provado na implementação, não assumido.

**Origem:** spec 264, T0.3 (D11). Registrado em 2026-10-11.

**Onde:** `api-transportada`, `contractor-portal/presentation/contractor-occurrence.routes.ts`
(`GET /client/me/occurrences`, `POST /client/me/occurrences/:id/decision`); `identity/domain/
authorization.policy.ts` (`occurrences.decide` no papel `contractor`, `occurrences.resolve` em
`company-admin`/`operator`/`finance`); `delivery-clients/application/occurrence-statement.use-case.ts`

- `presentation/occurrence-statement.routes.ts` (`GET /extra-charge-batches/:id/statement`).

**O que é:** três coisas novas no mesmo pacote de risco de sempre — superfície pública que decide
dinheiro/logística, permissão nova cujo escopo precisa ser revisitado quando o produto crescer, e um
artefato com dado pessoal que sai do controle do sistema assim que é baixado.

1. **Superfície externa nova.** O portal ganha uma segunda decisão do contratante (a primeira é
   `charges.decide`, spec 060): autorizar reentrega, marcar pagamento de produto ou registrar outra
   solução, com nota livre de até 2000 caracteres. A rota lê o escopo da conta (`ContractorScope`,
   ADR-0050 §4) e a listagem é `inner join` com `trip_occurrence_cases` filtrando por status
   (`test/*-schema/tenant-safety.contract.ts` cobre o vazamento cruzado); o risco que fica é o mesmo
   de toda superfície do portal — texto livre do contratante grava direto em `decision_note`, sem
   sanitização de HTML/script, porque hoje ele só é lido de volta pela transportadora numa tela
   interna (nunca renderizado para outro contratante). Se um dia esse texto for exibido a um terceiro,
   sanitizar antes.
2. **Duas permissões novas.** `occurrences.decide` (só no papel `contractor`, nunca em papel interno —
   D6) e `occurrences.resolve` (`company-admin`, `operator`, `finance`; nunca `separator`, que registra
   a própria ocorrência — D7, autoaprovação seria o mesmo modo de falha que a ADR-0067 fechou).
   `test/separator-role.contract.test.ts` reprova se alguma rota de `occurrences.resolve` aparecer
   como alcançável pelo separador. Nenhuma das duas herda de permissão existente — revisar de novo
   quando o catálogo de papéis mudar.
3. **A evidência sai em PDF e fica com quem baixou.** `GET /extra-charge-batches/:id/statement`
   (`trip.financials`) devolve o demonstrativo com as fotos da ocorrência embutidas — depois do
   download, o arquivo está fora do alcance do expurgo e de qualquer controle de acesso do produto.
   O artefato em si é imutável e gerado uma vez (D14), mas **quem baixa vira dono de uma cópia sem
   prazo de descarte**, exatamente como qualquer PDF de fatura hoje. Sem controle novo além do que já
   existe para `invoice-pdf.gateway.ts`.

**Segundo motivo da retenção de cinco anos (spec 161 D9, ampliado pela D15 desta spec):** a foto da
ocorrência deixou de ser só guarda fiscal e janela de rediscussão — agora é **anexo de uma cobrança**
(`delivery_charges.origin = 'occurrence'`). Enquanto o demonstrativo daquele período for contestável,
a imagem que o sustenta precisa sobreviver ao mesmo prazo que a cobrança. Os cinco anos continuam
cobrindo os dois motivos ao mesmo tempo — não há prazo próprio da cobrança correndo em paralelo — e o
expurgo do worker segue apagando de verdade ao fim da janela; a leitura do demonstrativo já sai com o
selo "foto expirada (retenção de 5 anos)" para a foto vencida, nunca com imagem quebrada nem
escondendo a cobrança (`occurrence-statement-layout.policy.ts`, `resolveEvidence`).

**Nenhum log carrega PII dos caminhos novos:** `grep -rn "logger\.\|console\." $(git diff
main...HEAD --name-only -- 'src/**occurrence*' 'src/delivery-clients/**')` não bate em nenhum dos 77
arquivos tocados pela spec — a rota, os casos de uso e os repositórios não logam nota, observação,
nome de produto nem dado de motorista; erros de domínio (`occurrence-charge.policy.ts`,
`occurrence-settlement.policy.ts` etc.) também não embutem esses campos na `message` do `ApiError`
(mesma varredura, filtrando por `note|observ|driver|motorista|product|payer` em `message:`, zero
resultado). O que chega ao `http_request_failed` é código e status, nunca o texto do contratante nem
o valor do acerto.

**Origem:** spec 164, T29 (revisão final da Fase 7). Registrado em 2026-09-22.

### 2026-10-07 — spec 252 — a FeriadosAPI vira destino de saída, e os termos de uso não dizem se o dado pode ser guardado (pendência do usuário)

**Onde:** `worker-transportada`, rotina `holiday.provider.pull` (spec 252, ADR-0100). **Implementada em 2026-10-09
(T3.1 a T3.5, mais a 2ª rodada da revisão) e inerte:** pausada de fábrica (D13) e, sem chave, sem requisição nenhuma. ⚠️ Spec 262: a
chave deixou de ser a variável `FERIADOS_API_TOKEN` e mora selada no banco (ver a Emenda abaixo); a rotina passou a ser registrada
sempre. O texto desta entrada descreve a 252; onde diz "token da variável", vale a Emenda.

**Destino de saída: `feriadosapi.com`** (host fixo no código, `FERIADOS_API_BASE_URL`; não é configurável). O **worker é a
única app que fala com ele**; API, cron, painel e app do motorista nunca o chamam (contrato). ⚠️ A 262 muda a parte do "leem": a
API passa a **receber e selar** a chave (o cron e o painel seguem sem ler a chave; o painel só vê `tokenConfigured` e a dica de 4
caracteres). Na 252 o token existia **só no serviço do worker** como `FERIADOS_API_TOKEN`; com a 262 o worker o lê **do banco, a cada
ciclo**, e a variável deixou de existir no schema (o `.railway/railway.ts` a mantém como legado ignorado até a T4.4). Não há lista de destinos à parte neste arquivo: esta entrada é o registro.

**O que é:** a rotina vai buscar feriados municipais e estaduais em `feriadosapi.com` e **gravá-los** no banco (cache
global do fornecedor e `municipal_holidays`/`state_holidays` da empresa). A página de termos de uso do fornecedor
respondeu **404** em 2026-10-07 e a documentação **não diz se os dados podem ser armazenados**. É o mesmo tipo de
risco que os termos do Google Maps Platform (spec 186, ADR-0044 §3), aceito lá por decisão do usuário; aqui **ainda
não foi aceito**.

**O que sai:** só o **código IBGE** da cidade (ou a sigla da UF) e o **ano**, com `Authorization: Bearer
<chave>` (a chave aberta do banco, em memória, só durante o ciclo). **Nenhum dado pessoal é enviado:** nunca `companyId`, nome de cliente, CNPJ, endereço ou nota.
Feriado não é dado pessoal. A cidade vem das notas da própria empresa, mas só o código dela cruza a fronteira.

**O que está publicado (staging, deploys verdes de 2026-10-09; produção só leva o roteirizador por cidade e os clientes
tolerantes):** a migration aditiva `20261009040622_holiday_provider_import` (cache global do fornecedor sem `company_id`,
demanda/cursor/supressões por empresa e `provider_entry_id` em `municipal_holidays` e `state_holidays`; `rollback.sql` recusa
feriado importado, supressão e execução aberta); a rotina `holiday.provider.pull` nas quatro cópias do catálogo (pausada
de fábrica); as rotas de gestão `/holiday-imports/*` e a adoção/desligamento sobre `/municipal-holidays` e `/state-holidays`
(T4.1, abaixo); `POST /business-calendar/day-checks` e `holidayWarnings` no detalhe da viagem (T4.2) e em
`GET /me/trips/current` (T4.3); a aba Calendário, o aviso por parada na montagem e o aviso no app do motorista (T5.2 a
T5.4). Detalhe e SHAs: `specs/252-*/evidence.md` § "T6.1 — fechamento".

**O que segura (provado nas tasks T3.1 a T3.5 e na 2ª rodada):**

- **Token:** na 252, só no worker e opcional; **com a 262, selado no banco e lido pelo worker a cada ciclo** (sem chave a rotina
  não faz requisição; só ASCII visível de 16 a 512 caracteres, validado pela API ao gravar e de novo na abertura). **Não aparece em nenhuma mensagem de erro por construção** (o erro do cliente
  carrega só o código; `reason` é só o nome do erro de transporte) e um contrato roda a rotina inteira com um fornecedor
  que ecoa o token de seis jeitos e o procura no log e nos contadores (CA9). `redirect: 'error'`: o cabeçalho nunca segue
  para outro host.
- **Custo:** orçamento mensal da instalação incrementado por upsert imediatamente antes de cada chamada
  (coluna `monthly_request_budget` da linha da instalação, inteiro de 1 a 1.000.000, NULL = padrão 4500; era
  `FERIADOS_API_MONTHLY_REQUEST_BUDGET` na 252), teto de 100 requisições por ciclo,
  espaçamento de 1,2 s e disjuntor de 3 falhas de rede seguidas. Orçamento esgotado só encerra o ciclo.
- **Resposta hostil:** corpo com teto de 512 KB lido por stream, página de até 100 itens, nome sem caractere de controle ou
  de formato, `Retry-After` limitado entre 60 s e 24 h, guarda Zod (`malformed_response`, nada gravado), data de outro ano
  descartada e contada, 404 em escopo nacional/estadual tratado como contrato quebrado.
- **Convivência:** falha do fornecedor nunca derruba nada do negócio; a linha digitada e a gerada por regra vencem a
  importada; a aplicação toma a trava de calendário da empresa; só datas de hoje em diante; o desligamento é auditado e a
  origem fica visível (Fases 4 e 5).

**A superfície das telas (T5.2 a T5.4):** o **nome do feriado é texto do fornecedor** (ou do operador) e chega a três telas — a aba Calendário e o aviso da montagem do painel, o selo do detalhe da
viagem e o aviso no app do motorista. Todas o renderizam como texto de React (nenhuma usa `dangerouslySetInnerHTML`, conferido em 2026-10-09), e a rotina já o entrega aparado, com no máximo 120
caracteres e sem caractere de controle ou de formato (NUL, RLO, zero-width). O feriado nacional não viaja como texto: é uma chave estável traduzida no cliente. As telas só **informam**: o aviso
nunca desabilita "Criar viagem" nem bloqueia ação do motorista. O desligar/restaurar é `settings.manage` com auditoria (T4.1, abaixo); a tela do motorista não ganha rota nem permissão.

**Códigos de falha:** a execução da rotina fecha com `provider_unauthorized`, `malformed_response` ou `provider_unreachable`
(vocabulário do job, igual nas quatro cópias do catálogo; o 429 conta como `provider_unreachable`). Cada **par** (cidade,
ano) no cache guarda, em `last_error_code`, além desses: `provider_rate_limited` (429, espera o `Retry-After`),
`provider_plan_restricted` (402/403 numa **cidade**: o par fica `failed` por 30 dias e o ciclo segue; no nacional ou no
estado encerra como `provider_unauthorized`) e `persistence_failed` (resposta boa que o banco recusou, com recuo, para a
requisição não se repetir todo dia). Nenhum deles carrega URL, cabeçalho, corpo ou mensagem de rede; o log tem código, nome
do erro e par.

**Pontos aceitos (decisão registrada, não esquecida):**

- **Sinal entre empresas da mesma instalação (L4):** `fetchedAt` e `attempts` do status vêm do cache global por cidade;
  duas empresas do mesmo dono (ADR-0021) com a mesma cidade em comum inferem uma da outra que há entrega ali.
- **`monthlyRequests` é o contador da instalação:** uma instalação com mais de uma empresa mostra o mesmo inteiro a todas,
  sem cidade, data nem empresa.
- **`POST /business-calendar/day-checks` sem rate limit** (limite é opt-in por rota, a leitura não dispara custo externo):
  um usuário com `fleet.read` pode repetir a consulta; o teto de 200 itens e de 5 anos limita cada chamada.
- **Chave de uma instalação não vale para outra:** o orçamento de um banco não vê o do outro (uma chave por instalação,
  ADR-0100 §5).

**Riscos abertos (passos do usuário, nada disso foi decidido pela IA):**

- **Q4, termos de uso** (`[NEEDS CLARIFICATION]`): confirmar com o fornecedor que guardar os feriados é permitido **antes**
  de gravar a chave da FeriadosAPI pela tela (na 252 era configurar `FERIADOS_API_TOKEN`). Enquanto isso o produto não envia nada.
- **Q3, plano e cota** (`[NEEDS CLARIFICATION]`): a documentação não diz quanto uma cidade do interior consome; o padrão
  4500 pressupõe o plano Developer (5.000 por mês, menos 10% de folga). Orçamento não se testa baixo no 1º ciclo.
- **Índice de `nfe_addresses`:** a descoberta faz `Seq Scan` por lote (1,5 ms com 2.100 notas no teste) e a leitura do
  motorista (`GET /me/trips/current`) junta a mesma tabela sem índice por `(company_id, participant_id)`. Índice, se a
  medição em staging pedir, vai em migration própria `CONCURRENTLY`.
- **Forma de resposta real do fornecedor:** nenhuma resposta real foi vista; a guarda Zod foi escrita pela documentação
  (`evidence.md` § T3.1). O 1º ciclo real confirma ou corrige.

**Pendência (passo do usuário):** Q3 e Q4 acima, e só então gravar a chave pela tela da instalação e despausar a rotina.
`feriadosapi.com` já consta aqui como destino de saída; o que falta é a decisão de ligar.

**Emenda (spec 262, ADR-0102):** a chave deixou a variável de ambiente e mora selada no banco, digitada no painel por `company-admin`; a API passa a **receber e
selar** a chave (a frase "API … nunca leem o token" acima deixou de valer) e o worker segue sendo a única app que a usa contra o fornecedor. A exceção ao §4/§5 do
`security.md`, o modelo de ameaça, as rotas, o que nunca aparece, a ordem de publicação e os riscos abertos estão na entrada própria **"2026-10-11 — spec 262"**, logo abaixo.

**Origem:** spec 252, desenho do `architect` (`opus`). Registrado em 2026-10-07; atualizado em 2026-10-09 (T6.1).

### 2026-10-11 — spec 262 — a chave da FeriadosAPI passa a ser digitada no painel e a morar selada no banco (exceção declarada ao §4/§5 do `security.md`)

**Onde:** `api-transportada`, módulo `business-calendar` (rotas `/holiday-imports/provider-settings` e `/company-settings/holiday-import`, selo
`holiday-provider-token-secret.service.ts`, `drizzle-holiday-provider-settings.repository.ts`, auditoria); `worker-transportada` (leitor
`drizzle-holiday-provider-settings.reader.ts`, cópia do selo, rotina `holiday.provider.pull`); `frontend-transportada` (bloco "Chave da FeriadosAPI" na
aba Calendário); tabela `holiday_provider_settings`; ADR-0102 (emenda do ADR-0100 D9 e D10). Complementa a entrada da 252, acima.

**Estado em 2026-10-11:** Fases 1, 2, 3 e 5 em `origin/staging` com Deploy verde (painel tolerante, migration, API e telas); a **Fase 4 (worker) está só
na branch local `work/262-f4`**, à espera do Gate A do usuário — então hoje, em staging, a chave pode ser gravada e **nada a lê**. **Produção não tem nada da
262** (a 252 está em `main`, e o worker de produção ainda lê `FERIADOS_API_TOKEN`).

**A exceção ao §4/§5 do `security.md`.** O §4 diz que segredo só existe como variável de ambiente validada no boot; a chave da FeriadosAPI passa a ser
**credencial de terceiro configurada em tempo de execução pelo dono do ambiente**, no mesmo padrão que o produto já usa para a credencial da NFS-e
(`nfse_provider_credentials`), o certificado A1 (`digital_certificates`) e a chave do Resend (`contractor_mail_settings`): envelope A256GCM com o
chaveiro de aplicação e AAD por linha (`transportada:holiday-provider-token:v1:${settingsId}`), nunca variável. O que o §4 protege continua valendo: o
**segredo-raiz** (`ENCRYPTION_KEYRING_JSON`/`ENCRYPTION_ACTIVE_KEY_ID`) segue só no ambiente e fora do banco; o §5 (campo sensível cifrado com chave de aplicação
separada da do banco) é atendido; o backup do banco leva só o envelope (o chaveiro não está nele). A exceção é **de lugar**, não de proteção. Motivo da
mudança: ligar a importação exigia acesso ao Railway, que a transportadora não tem (decisão do usuário em 2026-10-09).

**Quem alcança, e o que cada rota exige:**

| Rota                                              | Permissão                  | Limitador                              |
| ------------------------------------------------- | -------------------------- | -------------------------------------- |
| `GET /holiday-imports/provider-settings`          | `settings.manage`          | —                                      |
| `PUT /holiday-imports/provider-settings`          | `holiday-import.configure` | 10 por hora, balde `postgres`, escrita |
| `DELETE /holiday-imports/provider-settings/token` | `holiday-import.configure` | o mesmo balde do `PUT`                 |
| `GET\|PUT /company-settings/holiday-import`       | `settings.manage`          | —                                      |

`holiday-import.configure` existe só no papel `company-admin` (concedível por grupo; o `settings.manage` por grupo **não** leva a chave de carona; separador e
ajudante não alcançam as rotas de escrita, `test/separator-role.contract.test.ts`). Corpo `.strict()`, resposta por lista branca, `cache-control: no-store`.

**Modelo de ameaça (o que ficou de pé, dito sem enfeite):**

- **Qualquer `company-admin` de qualquer empresa da instalação edita a chave da instalação** (inclusive a sobrescreve). Não existe ator de plataforma
  (ADR-0021: um deploy por transportadora, um dono). Mitigação: permissão dedicada, auditoria, `updated_by_user_id` na linha. Aceito.
- **A auditoria cai só na empresa do ator** (`audit_logs` exige `company_id` e ator por FK de membership): o dono da instalação que olhe a trilha de uma empresa
  não vê a troca feita por outra. Contrato: "o administrador da empresa B sobrescreve a chave e a auditoria cai em B".
- **A dica de 4 caracteres é visível** a qualquer usuário com `settings.manage` de **qualquer** empresa da instalação (`GET` devolve `tokenHint` e
  `tokenUpdatedAt`; nunca o envelope nem quem alterou). Quatro caracteres de uma chave de 16 a 512 reduzem pouco a busca, mas são dado do segredo.
- **A chave em claro passa pela memória da API durante o `PUT`** (corpo cru, string decodificada, objeto do `JSON.parse`, string aparada pelo Zod,
  `JSON.stringify` do plaintext, `Uint8Array` do `TextEncoder`, cópias internas do WebCrypto). O `fill(0)` zera **só um** desses pedaços (o `Uint8Array` e o
  AAD); o resto fica até o coletor de lixo e não é zerável em JS. Mitigação real: nunca em log, auditoria, métrica nem mensagem de erro. Não é mitigação
  contra dump de memória. Muda a afirmação da 252: a API deixou de "nunca ler o token" e passa a **receber e selar**; o **worker** segue sendo a única app que
  **usa** a chave contra o fornecedor (o cron e o painel não a leem; o painel só vê `tokenConfigured` e a dica).
- **O limitador é por empresa + usuário** (`companyId:userId`), **não** global da instalação: cada administrador de cada empresa tem 10 escritas por hora, então
  vários administradores somam mais do que 10 trocas por hora na instalação. O limite conta antes do `parse`, então corpo inválido também gasta.
- **Chave removida ou trocada no meio de um ciclo do worker continua em uso até o ciclo acabar** (≤ 100 requisições, ~2 min), e "Remover chave" **não para a
  aplicação** do cache global às empresas (só toca o banco). Para parar tudo: pausar a rotina em Operações ou desligar a importação da empresa.
- **`credential_unreadable`** (chave do chaveiro removida, envelope corrompido ou copiado de outra instalação): a busca não roda e o ciclo fecha com esse desfecho,
  visível no cartão de status. Antes de tirar uma chave do chaveiro, salvar a chave da FeriadosAPI de novo pela tela (consulta de conferência, só leitura, sem valor,
  em `specs/262-*/plan.md`).
- **A API não testa a chave no fornecedor** (o worker é o único que fala com `feriadosapi.com`): chave errada só aparece no ciclo seguinte como `provider_unauthorized`.

**O que NUNCA aparece (provado por sentinela em contrato e integração):** a chave, a dica e o envelope não aparecem em nenhuma resposta além da dica no `GET`/`PUT`,
em nenhuma linha de log, em nenhuma coluna de `audit_logs` (a auditoria guarda só `{ monthlyRequestBudget, tokenConfigured, version }` e `changedFields`) nem em
mensagem de erro (o `400` diz o campo e a regra; o `500` do cofre tem mensagem fixa; o erro do worker é só o código). Quem alterou nunca sai por rota. No painel, o
campo é `type="password"`, `autoComplete="off"` e nunca é preenchido de volta; o smoke de prints procura uma chave sentinela falsa em todo o corpo da página.

**Ordem de publicação e de promoção (obrigatória):** (1) painel tolerante (catálogo e permissão) → (2) migration + API + catálogo do cron → (3) **Gate A**: o
usuário confere **só o nome** da variável `FERIADOS_API_*` no worker de staging e de produção; a saída nunca contém um valor (o `railway variables` comum imprime a
linha com o valor e queima a chave) → (4) worker → ciclo conferido → (5) telas → (6) **T4.4** (tirar as duas variáveis do `.railway/railway.ts`). **Nunca
`railway config apply` a partir de um checkout de staging antes de o worker da 262 estar em `main`:** "omitir é apagar", e o `apply` destruiria a variável que o worker
de **produção** ainda lê, antes de a chave estar no banco. Em produção, PRs separados sobre `origin/main`; a **API não vai a `main` antes do painel da Fase 1 em
produção** (a permissão nova faz o `/auth/me` do painel antigo falhar com `IDENTITY_AUTH_ME_INVALID` para todo `company-admin`). Migration em produção pede aprovação humana
própria.

**Riscos abertos e o que NÃO foi feito (cada um é um passo ou uma tarefa, não um esquecimento):**

- **Q3 (plano e cota) e Q4 (termos de uso)** da 252 seguem abertas e bloqueiam **ligar** a rotina (passo do usuário). A tela não despausa nada.
- **`CORS_EXPOSE_HEADERS` é só `Date`** (`apps/api-transportada/src/shared/api.constant.ts`): o navegador não lê `Retry-After`, então o `429` da tela mostra o texto sem
  "tente de novo em N min" em produção (o mesmo defeito latente existe no `429` do e-mail de teste da 143). Correção, **não feita**: `'Date, Retry-After'`.
- **`DELETE` com `If-Match`** (concorrência otimista na remoção): não feito; a remoção é idempotente e não usa a versão.
- **Scrubber do Sentry / captura de exceção:** não feito. Se um erro 5xx durante o `PUT` for capturado com o corpo da requisição, a chave poderia sair do processo; **não foi
  verificado** nesta entrada se a captura inclui o corpo. Tarefa à parte.
- **Log de `ApiError` 5xx:** não feito. O `500 HOLIDAY_PROVIDER_TOKEN_UNAVAILABLE` (falha do cofre) responde com mensagem fixa e sem o motivo; garantir que a falha apareça no log do
  servidor, sem a chave, é tarefa à parte (não foi verificado aqui se o tratador global já loga `ApiError` de status 5xx).
- **Sem confirmação por senha** (step-up): o produto não tem reautenticação; seria spec própria.
- **Formato real da chave** (lacuna da 252): o mínimo de 16 caracteres pode recusar uma chave legítima mais curta; o ajuste é uma constante com contrato.
- **Revisão final `opus` de código** da 262 (auditoria do §15 do `code-standart.md`) e a **revisão de design e usabilidade** com o usuário: pendentes (ver
  `specs/262-*/evidence.md` § "T6.1 — fechamento").

**Origem:** spec 262, ADR-0102. Registrado em 2026-10-11 (T6.1, documentação).

### 2026-10-09 — spec 252 T4.1 — a gestão da importação de feriados: quem alcança, o que audita e por que o cache global não sai cru

**Onde:** `api-transportada`, `business-calendar/presentation/holiday-import.routes.ts` (`GET /holiday-imports/status`,
`GET /holiday-imports/cities`, `GET|POST /holiday-imports/suppressions`, `DELETE /holiday-imports/suppressions/:id`) e as
escritas da 238 sobre a linha importada (`POST|PATCH|DELETE /municipal-holidays`, `/state-holidays`); ADR-0100 §3–§4.

**Quem alcança:** `settings.manage` para ler **e** para escrever (só `company-admin`); o separador e o ajudante não
(enumerado em `test/separator-role.contract.test.ts`). A empresa e o ator vêm só do contexto; o corpo do desligar é `.strict()`
(`{ holidayId, scope }`) e recusa `companyId`. Id de outra empresa é ausência (404 ao desligar, no-op ao restaurar), nunca 409.

**Auditoria:** desligar grava `holiday-import.disabled` (alvo `municipal_holiday`/`state_holiday`, antes da linha, `scope`,
`suppressionId`, `regeneratedFromRuleId`) e restaurar grava `holiday-import.restored` (alvo `holiday_import_suppression`), os dois
com ator, IP do salto conhecido e correlation id, **na mesma transação** da supressão. Adotar (POST/PATCH sobre a importada) grava
`municipal-holiday.{saved,updated}` / `state-holiday.updated` com `adoptedFromImport: true`.

**O cache global não sai cru:** `holiday_provider_fetches/_entries/_monthly_usage` não têm `company_id`. Nenhum arquivo de
`presentation` nem repositório os importa, exceto `holiday-import-status.query.ts` (parte da demanda da própria empresa,
`holiday_import_cities`, e das linhas dela; devolve contagem, estado e a data das cidades dela, nunca um id do cache) e
`holiday-import-usage.query.ts` (o contador do mês da instalação). Contrato estático
`test/business-calendar-schema/holiday-import-global-isolation.contract.ts` + prova com duas empresas em
`test/integration/holiday-import-status.integration.ts`. **Lacuna aceita:** `monthlyRequests` é o contador da instalação (ADR-0021:
um deploy por transportadora); uma instalação com mais de uma empresa mostra o mesmo número a todas — um inteiro, sem cidade, data
nem empresa.

**Desligar só vale de hoje em diante (D7):** a linha passada responde `409 HOLIDAY_IMPORT_PAST_DATE` e nada muda (apagar data
passada mudaria o selo de prazo da nota já entregue). Restaurar não reinsere a linha na hora: o feriado volta no ciclo seguinte da
rotina (a leitura do cache global pelas escritas é justamente o que o contrato acima proíbe).

**Apagar também suprime (revisão, ADR-0100 §4.4):** todo `DELETE` de linha digitada ou adotada com data de hoje em diante grava a supressão
`(escopo, código, data)` na mesma transação, com `suppressionId` na auditoria (`municipal-holiday.deleted` / `state-holiday.deleted`) — senão a
importação traria a data de volta como "importada". Data passada não grava. **Mudar a data** de uma estadual importada é
`409 HOLIDAY_IMPORT_DATE_LOCKED`: nome e tipo adotam, data não (desligue e cadastre).

**Listas limitadas:** `GET /holiday-imports/suppressions` e `/cities` são paginadas (`perPage ≤ 100`); `removedByProvider` sai no máximo com 200 itens e
`truncated: true` quando há mais; `GET /status` recusa query desconhecida.

**Lacuna aceita (L4):** `fetchedAt`/`attempts` do status vêm do cache global por cidade; duas empresas da **mesma instalação** (mesmo dono, ADR-0021) que
tenham a mesma cidade em comum conseguem inferir uma da outra que há entrega ali. Aceito: a instalação é de um único dono.

**Origem:** spec 252 T4.1. Registrado em 2026-10-09.

### 2026-10-09 — spec 252 T4.2 — o aviso de feriado: `POST /business-calendar/day-checks` e `holidayWarnings` no detalhe da viagem

**Onde:** `api-transportada`, `business-calendar/presentation/day-checks.routes.ts` e `trips/infrastructure/trip-holiday-warning.support.ts`; ADR-0100 §6.

**Quem alcança:** `day-checks` é `fleet.read` (como `GET /municipal-holidays`); o separador o alcança de propósito (monta o roteiro) e o ajudante e o motorista não — está
enumerado em `test/separator-role.contract.test.ts`. É um `POST` só porque leva até 200 itens: não escreve nada. O corpo é `.strict()` (a empresa nunca vem dele; cidade só de UF
existente, data civil válida, no máximo 200 itens) e a resposta é lista branca: data, código da cidade, e por causa o escopo, a origem e o nome do feriado — o que o
cadastro do calendário já mostra a quem tem `fleet.read`. Nada de id de linha, de `companyId` nem de cadastro de outra empresa (provado com duas empresas em
`test/integration/holiday-warning-reader.integration.ts`).

**Custo e abuso:** quatro consultas fixas por chamada, em série, qualquer que seja o número de itens ou cidades; o teto de 200 itens e o de 5 anos de cobertura
(`422 BUSINESS_CALENDAR_COVERAGE_TOO_WIDE`) limitam o trabalho. **Sem rate limit nesta rota** (o limite é opt-in por rota na API e a leitura não dispara custo externo;
lacuna aceita: um usuário com `fleet.read` pode repetir a consulta). Sem dado pessoal em log: a recusa do calendário vira o aviso
`trip_holiday_warning_unavailable` com ids da empresa, da viagem e códigos de cidade, nunca nome de cliente nem endereço.

**O detalhe da viagem:** o campo é de resposta e só existe com o relógio injetado; a nota do motorista, a pontualidade do comprovante e o prazo da 236 não o leem.

**Origem:** spec 252 T4.2. Registrado em 2026-10-09.

### 2026-10-09 — spec 252 T4.3 — o aviso de feriado em `GET /me/trips/current`: o que o motorista passa a ler e o que continua fora do alcance dele

**Onde:** `api-transportada`, `trips/application/attach-driver-stop-holiday-warnings.service.ts`, `trips/infrastructure/drizzle-driver-stop-holiday-context.repository.ts`; ADR-0100 D12.

**O que o motorista passa a receber:** por parada **dele** (o recorte pelo vínculo `trip_drivers` é o `where` do repositório da leitura e não mudou), a data, o código IBGE da cidade e o nome dela
(`nfe_addresses.city` da nota que ele já entrega), e por causa do fechamento o escopo, a origem e o **nome do feriado** que a empresa cadastrou ou importou. É o que a tela de cadastro do calendário já
mostra a quem tem `fleet.read`; o motorista não ganha rota nova, nem permissão (`trip.read` de sempre). O nome do feriado nacional sai como chave estável, não como texto.

**O que não sai:** nada de outra empresa (a carga do calendário leva o `companyId` do contexto autenticado — provado com feriado de outra empresa), nada de outra viagem (a consulta de contexto recebe só os ids das
paradas das viagens que o recorte já devolveu, e filtra a empresa também), nada do cache global do fornecedor (o aviso lê só `municipal_holidays`/`state_holidays` da empresa, como o resto do calendário), nada do
endereço além do nome do município e nada do documento do destinatário (a consulta nem seleciona o nome nem o CNPJ).

**Custo e disponibilidade:** +5 consultas fixas por leitura (1 de contexto e 4 do calendário), com 1 ou 30 paradas; a leitura do app é o caminho crítico do motorista, então qualquer falha do aviso só tira o aviso
(`driver_holiday_warning_unavailable`: `companyId`, `tripIds`, contagem e, na recusa do calendário, o código — nunca cidade, endereço, destinatário nem a mensagem do erro). **Lacuna aceita:** o log não é coalescido
e `nfe_addresses` não tem índice por `(company_id, participant_id)` — a junção do contexto não foi medida em escala (como a `listStopAddresses` do detalhe).

**A nota do motorista não muda com feriado (CA16):** o score, a pontualidade do comprovante, `missingAfterHours` e a fila de fotos pendentes não citam o calendário nem o aviso (contrato estático
`driver-holiday-warning-isolation`, que vigia o texto dos arquivos, e integração antes/depois de cadastrar feriado em todos os dias da história).

**Origem:** spec 252 T4.3. Registrado em 2026-10-09.

### 2026-10-07 — spec 238 T1.3 — as rotas do calendário de dias úteis: o que escrevem, quem alcança e o que ainda não protegem

**Onde:** `api-transportada`, `business-calendar/presentation/` (`/municipal-holiday-rules`, `/state-holidays`,
`/company-settings/business-calendar`, e as antigas `/municipal-holidays`); ADR-0096 §6.

**Quem alcança:** toda rota nova é `settings.manage`, para ler e para escrever — só o papel `company-admin` (medido em `COMPANY_ROLE_PERMISSIONS`); o
separador, o operador e o motorista não. `GET /municipal-holidays` segue `fleet.read` (desde a spec 060; o separador o alcança,
agora enumerado em `test/separator-role.contract.test.ts`), e as escritas dela são `settings.manage`. A empresa vem só do
contexto autenticado; `.strict()` recusa `companyId`, `sourceRuleId`, `materializedThroughYear` e qualquer campo a mais;
id de outra empresa é ausência (no-op ou 404), nunca 409, para não confirmar que a linha existe. Provado com dois tenants
em `test/integration/business-calendar-tenant-*.integration.ts`.

**Auditoria:** toda escrita grava `audit_logs` **na mesma transação** (rollback desfaz as duas), com ator, alvo, IP por
`resolveClientIp` (o do salto conhecido, não o `x-forwarded-for` do cliente), correlation id e antes/depois. Ações:
`municipal-holiday-rule.{created,updated,deleted,materialized}`, `municipal-holiday.{saved,updated,deleted}`,
`state-holiday.{created,updated,deleted}`, `company-business-calendar-settings.saved`. Feriado e regra são cadastro da
empresa, sem dado pessoal; o nome (até 120 caracteres) é texto livre do operador e entra no antes/depois.

**O que continua aberto:**

- **Sem `rateLimit`** (escrita de configuração, como as vizinhas). `POST /municipal-holiday-rules/materializations` é a
  mais cara — insere até 11 linhas por regra da empresa, em lotes de 1000, sob o lock da empresa. Se a tela a expuser
  num botão repetível, vale um teto no Postgres.
- **Um cadastro errado afeta o prazo e o roteiro**: um feriado digitado numa cidade fecha o cliente dali no roteirizador
  (a data fixa) e muda a conta de dias úteis. O controle é a permissão e a trilha acima, não validação de conteúdo.
- O feriado municipal das rotas antigas segue aceitando sete dígitos de qualquer UF (o CHECK do banco antigo); só as
  rotas novas exigem município de UF existente.
- **Fechado na T1.3b:** a adoção de uma data gerada pelo `POST /municipal-holidays` deixava a data digitada valendo para o
  roteirizador sem aviso depois que a regra mudava. Hoje a resposta traz `adoptedFromRuleId`, `PATCH`/`GET` da regra trazem
  `typedHolidaysKept` e o `DELETE` da regra grava a contagem na auditoria. Geração sem efeito, `PUT` do sábado igual e
  `POST` igual deixaram de poluir `audit_logs`.

**Origem:** spec 238 T1.3. Registrado em 2026-10-07.

### 2026-09-25 — a ocorrência tem duas conversas: anexo por URL assinada, remetente pelo DKIM, portal por referência opaca (spec 183)

**Onde:**

- `api-transportada`: `occurrence-conversation/` (rotas do operador, do motorista em `/me` e do
  portal em `/client/me/occurrences/:ref/conversation`) e o webhook do WhatsApp de entrada.
- `worker-transportada`: e-mail recebido, anexos do e-mail enviado e expurgo de upload vencido.
- Painel e portal.

**O que é:** três superfícies novas que recebem conteúdo de fora — arquivo, e-mail e WhatsApp da
contratante, e resposta do motorista — e a identidade de quem escreveu.

**Fechado na revisão (T901/T903):**

1. **Arquivo trocado depois de conferido (S1, `171fe796`).**
   - O PUT assinado vale 15 min e seguia valendo depois do envio.
   - Como o anexo apontava para a mesma chave, um PUT tardio do mesmo tamanho trocava os bytes já
     conferidos. Medido contra o S3 local.
   - Agora os bytes conferidos são copiados para uma chave final nova, que nenhuma URL alcança, e a
     chave da subida é apagada.
2. **`From` forjado aparecia como contato (S2, `28aa50ce`).**
   - Quem tivesse o endereço de resposta com o token escrevia `From:` de um contato e aparecia com
     o nome dele e o selo "aprova cobranças".
   - Agora só o DKIM alinhado com o domínio do `From` casa com o cadastro. Sem ele, a mensagem fica
     na conversa como "Remetente não confirmado" e não oferece cadastrar o endereço.
3. **Resposta do motorista sem limite de taxa (S3, `80859e7b`).**
   - Cada envio podia ler 5 × 25 MB do bucket.
   - Agora tem balde no Postgres (`driver-occurrence-conversation-send`, 30/300 s), listado no
     contrato de rotas com limite.
4. **Aviso automático em paralelo (S4, `9d8b1843`).**
   - O lote de 50 ocorrências disparava 50 envios de uma vez.
   - Agora saem em série; o pico é 1.

**Aberto:**

- **O mesmo padrão do S1 existe no upload direto da foto da ocorrência** (spec 179,
  `trips/application/confirm-occurrence-upload.use-case.ts`). Ficou fora desta spec; foi sugerido
  como tarefa própria.
- **O aviso automático à contratante não tem teto próprio por contratante nem por empresa.** Ele é
  um por ocorrência (idempotente), e registrar ocorrência já tem limite (lote 30/300 s de até 50).
  Quem tem permissão de registrar ainda consegue gerar muitos e-mails numa janela. Se virar abuso,
  entra um balde por empresa nos envios automáticos.
- **Risco aceito: o motorista lê e responde a conversa de viagem já encerrada (S5).** É intencional:
  a ocorrência costuma se resolver depois da entrega. O alcance segue recortado pela tripulação
  daquela viagem.
- **Remetente não confirmado continua na conversa.** A mensagem sem DKIM alinhado não é descartada
  (pode ser um contato real com domínio mal configurado); ela só não ganha identidade.

**O que continua valendo:**

- Portal:
  - referência opaca, com UUID recusado;
  - recorte por `ContractorScope` mais a fronteira da 164;
  - nenhum id interno nem campo do motorista na resposta;
  - `microphone=()` e sem câmera.
- Anexos:
  - tipos fechados e conferidos pelos bytes;
  - teto por canal e 25 MB somados no e-mail;
  - download assinado de 5 min, sempre `attachment`.
- A chave do objeto é um token de 256 bits, sem empresa, nota nem nome.
- Logs novos só com ids, códigos e contagens: nenhum telefone, e-mail, corpo, assunto, nome de
  arquivo nem token.
- A conversa nunca decide (D4): nada dela escreve em tratativa, cobrança ou acerto
  (`conversation-never-decides.contract.ts`).

**Origem:** spec 183, T901 (revisão de segurança) e T903. Registrado em 2026-09-25.

### 2026-09-25 — o microfone passa a ser permitido à própria origem no painel (spec 183 T705)

**Onde:** `frontend-transportada`, `server.ts` (`SECURITY_HEADERS`) e
`shared/contentSecurityPolicy.service.ts` (`media-src`).

**O que é:**

- O cabeçalho passa a `camera=(self), geolocation=(self), microphone=(self)`. O operador e o
  motorista gravam áudio na conversa da ocorrência (RF17, P9). O pedido de mudança foi feito e o
  usuário autorizou em 25/09/2026.
- `media-src` ganha `blob:`, para ouvir a gravação antes de enviar.

**O que continua fechado:**

- O **portal da contratante** segue `microphone=()`. O contrato de lá varre `src/` e falha se
  aparecer `getUserMedia` ou `MediaRecorder`.
- No painel, `(self)` não é `*`: nenhum iframe herda o microfone.

**O que a decisão limita:**

- O microfone só abre no clique em "Gravar áudio", e a trilha é parada ao terminar ou ao sair da
  tela.
- A gravação para sozinha em 5 min.
- O áudio só existe como anexo enviado: sobe por URL assinada, é conferido pelos bytes (assinatura
  OGG/MP4/WEBM) e vai para o bucket privado com a mesma retenção dos anexos.
- Nada é gravado sem o operador ouvir e escolher "Usar áudio".

**O que falta:** nada em aberto. O contrato de cabeçalhos exige `(self)` exato (falha com `*` ou com
origem de terceiro), e o da CSP exige `media-src 'self' blob:` mais só o bucket.

**Origem:** spec 183 T705.

### 2026-09-22 — foto de ocorrência vinda do WhatsApp entra sem reencode: EXIF/GPS preservado e sem miniatura (spec 161, risco aceito)

**Onde:** `api-transportada`, `whatsapp-commands` (T13, `registerOccurrence` em `src/main.ts`), que
chama `persistSeparationOccurrenceWithAttachment` com o **arquivo bruto** baixado da Meta; a mesma
rota, pelo canal web (T21–T22), reencoda no navegador antes de subir (`occurrencePhotoImage.service.ts`
— ≤ 1600 px / ≤ 400 KB, sem EXIF, com miniatura).

**O que é (risco aceito):** a foto anexada pelo operador no canal web tem EXIF removido e miniatura
gerada no cliente, mas a foto que chega pelo WhatsApp é o `mediaBytes` que a Meta entrega, sem
nenhum reprocessamento no servidor — grava com `purpose = trip_occurrence_attachment` e **sem**
`thumbnail_object_id` (D14). Dois efeitos: (1) metadado EXIF do aparelho do operador — que pode
incluir GPS, data/hora e modelo do aparelho — é preservado e servido junto com a foto por quem tiver
acesso ao presigned URL; (2) sem miniatura, as três telas (painel da nota, detalhe da ocorrência,
feed) caem para o original em resolução cheia, pesando mais a listagem.

**Por que foi aceito assim:** reencodar/stripar EXIF e gerar miniatura no servidor exigiria uma
biblioteca de imagem nativa (`sharp` é a referência) — binário nativo por plataforma (risco de
compatibilidade com Bun), superfície de CVE de decodificador de imagem exposta a arquivo de origem
externa (a Meta, não o operador autenticado), e custo de CPU no caminho de um webhook que já processa
mídia de terceiro. O produto optou por não acrescentar essa dependência nesta spec; o caminho do
canal web (reencode no navegador, de quem já está autenticado e no dispositivo) cobre o caso mais
comum.

**O que limita o estrago:** o bucket é privado, presigned URL de 5 minutos (`security.md` §7); só
quem tem `trip.manage`/`trip.report-on-behalf`/o próprio motorista vê a ocorrência. O expurgo de
cinco anos (achado acima) se aplica igual às duas origens.

**O que falta:** se o volume de uso do canal WhatsApp crescer, revisitar com `sharp` (ou equivalente
sem binário nativo) atrás de um sandbox/timeout, ou mover o reencode para um passo assíncrono no
worker em vez do caminho síncrono do webhook.

**Origem:** spec 161, T13 e revisão de arquitetura da Fase 5 (`opus`, ajuste 6). Registrado em
2026-09-22.

### 2026-09-22 — retenção de cinco anos da foto de ocorrência de separação: rotina existe, prova ponta-a-ponta pendente (spec 161)

**Onde:** `api-transportada`, `trips/domain/occurrence-attachment.policy.ts`
(`OCCURRENCE_ATTACHMENT_RETENTION_YEARS = 5`, `resolveOccurrenceAttachmentRetentionUntil`);
`worker-transportada`, `trip-occurrence-attachment-purge/` (rotina `trip.occurrence-attachment.purge`,
T17/T18).

**Atualizado em 22/09/2026 (Fase 5, T17/T18): a rotina de expurgo passou a existir.** A varredura
consultada pelo índice parcial `stored_objects_purpose_retention_idx` apaga bytes (original e
miniatura, na mesma unidade de trabalho) e marca `stored_objects.status = 'deleted'`/`deleted_at` no
mesmo `UPDATE`, além de remover a linha de `trip_document_occurrence_attachments`; objeto órfão
(sem linha de anexo) é apagado e marcado sozinho. Registrada nas quatro apps
(`job-catalog.constant.ts`) e agendada por `drizzle/20260922112706_trip_occurrence_attachment_purge_job`
(`minimumIntervalSeconds: 86_400`). Prova: `test/trip-occurrence-attachment-purge.contract.test.ts`
(17 casos — ordem das operações com portas falsas, órfão, convergência com objeto ausente, laço,
teto de lotes, teto de falhas de storage seguidas).

**O que continua aberto:** a T19 (integração contra Postgres + RabbitMQ + MinIO reais, via `make
worker-integration`) não rodou — o Docker está fora do ar na máquina onde a Fase 5 foi implementada.
É o único gate que prova que os bytes **de fato** saem do bucket; os testes de contrato substituem o
storage por porta falsa. Até a T19 rodar contra infraestrutura real, o comportamento fim-a-fim segue
não verificado, embora a lógica esteja coberta por contrato.

**Dado pessoal guardado:** a foto da ocorrência (galpão) pode conter placa, rosto, documento ou
qualquer coisa que apareça no enquadramento — dado pessoal guardado além da finalidade declarada
(LGPD, art. 6º, minimização e necessidade) até o expurgo confirmado rodar contra o ambiente real.

**Origem:** spec 161, revisão final (achado I6, 2026-09-22) e Fase 5 (T17/T18, 22/09/2026).

### 2026-09-25 — a app do motorista guarda a última viagem no aparelho, para abrir sem rede (spec 189)

**Onde:** `frontend-driver`, IndexedDB `transportada.driver-trip` versão 3, store `trip-snapshot`
(`src/modules/driver-trip/shared/tripSnapshot.service.ts`, `indexedDbQueue.service.ts`), e as filas
`field-reports`/`event-attachments` do mesmo banco; boot em `src/main.tsx` (ADR-0075 §8, plan D4/D5).

**O que é (risco aceito):** para o motorista abrir a viagem no subsolo, sem sinal e antes do
Keycloak responder, a app grava o último `GET /me/trips/current` no aparelho. Ele carrega dado
pessoal de terceiro e dado comercial — nome do destinatário, rótulo e coordenadas das paradas,
número, chave de acesso (`accessKey`) e valor (`totalAmount`) das notas, e a placa do veículo
(`vehiclePlate`) — e fica legível por quem tiver o celular desbloqueado e abrir as ferramentas do
navegador. A fila offline (`field-reports`/`event-attachments`) guarda ainda a posição de cada
toque, a foto e a assinatura do comprovante e o documento e o nome de quem recebeu
(`receiverDocument`/`receiverName`). Sem rede, a app mostra esse snapshot **sem token**: a leitura
não passa pelo Keycloak, só pela posse do aparelho.

**Como está contido:**

- **Dono.** A chave é `SHA-256(sub)` em hex (`crypto.subtle`); o `sub` em si não é gravado. O
  ponteiro `last` diz de quem é o snapshot que o boot sem rede pode abrir.
- **Descarte.** Sai quando outro `sub` autentica no aparelho, quando passa de **24 h** de
  `savedAt`, quando nenhuma viagem da resposta está aberta (todas `completed`/`cancelled`, ou lista
  vazia) e no "Sair". O vencido é apagado na própria leitura do boot.
- **Fila com dono.** Cada evento e cada anexo enfileirado leva o mesmo `subHash`. A drenagem só
  envia os do `sub` autenticado — nem o envio manual manda item de outra conta —, e o que é de outra
  conta aparece como "pendências de outra conta", com "Descartar" e aviso. Nunca sai com o token de
  quem não tocou.
- **Sem token no aparelho.** O snapshot não guarda token nem refresh token; a drenagem fica
  suspensa até haver sessão. ⚠️ **Sem prazo de descarte (spec 227, decisão do usuário em
  02/10/2026: "não apaga até sincronizar").** O descarte de 7 dias da spec 159 e o dos eventos
  parados da spec 189 T9.2 (`discardStaleAttachments`) foram removidos: o que o motorista fez e o
  aparelho ainda não enviou é a única cópia do trabalho dele. **Risco aceito:** a posição e a foto
  ficam no IndexedDB do aparelho por tempo indeterminado, legíveis por quem o desbloquear. O que
  continua tirando dado de lá: o envio, o "Descartar" do recusado de negócio com confirmação
  (`queueDiscard.service.ts`, só 4xx — nunca 5xx, 401/403/408/429 nem erro de rede), o "Descartar e
  sair" e o descarte de pendência de outra conta.
- **"Sair" com pendência própria.** Antes de sair, a app avisa "N registros seus ainda não
  subiram" e oferece "Enviar agora" (com sessão) ou "Descartar e sair" — o descarte
  (`queueOwner.service.ts:discardOwnPending`) apaga evento, blob, documento e nome do recebedor e
  posição, só do dono. Sem rede, o logout do Keycloak rejeita e a app recarrega para "sem viagem
  salva" (`signOut.service.ts`). ⚠️ Nesse caso a sessão SSO do Keycloak continua viva até o próximo
  logout com rede: o snapshot e a fila já saíram, mas quem abrir a app com rede entra sem senha.
- **Retirada do consentimento de posição que falhou (risco aceito).** Desligar o interruptor para o
  GPS e o envio **na hora**, antes da resposta do `PUT /me/location-consent`
  (`useLocationConsent.hook.ts`, `isRevokeFailed`). Se o `PUT { accepted: false }` não chega ao
  servidor, a tela avisa ("Não foi possível salvar a sua escolha") e oferece tentar de novo — mas
  a marca de falha vive só em memória: ao recarregar a app, o servidor ainda diz `acceptedAt`, o
  interruptor volta ligado e a posição volta a subir. O motorista vê o interruptor ligado no
  Perfil e o indicador na tela da viagem; o conserto é desligar de novo com rede.
- **"Confirmar em lote" (decisão do usuário, spec 189 T9.2).** Sem rede, a posse do celular basta
  para registrar em nome de quem usou por último — "Cheguei", "Entreguei", "Devolvi", ocorrência e
  foto. Tudo o que é gravado com `canSync: false` sai marcado `isUnverified` (evento e anexo), e a
  drenagem **não** o envia, nem pelo "Enviar agora". Depois de autenticar, o dono vê "N registros
  feitos sem rede às HH:MM — enviar?": um toque tira a marca e drena
  (`unverifiedPending.service.ts:confirmUnverifiedPending`); "Descartar", com confirmação, apaga
  evento, blob, documento do recebedor e posição, e o anexo pendurado num evento descartado vai
  junto (`discardUnverifiedPending`). Quem autentica com outro `sub` vê esses itens como pendência
  de outra conta, nunca como seus.
- **Só na origem da app.** O IndexedDB é da origem `motorista.<zona>`; nada disso vai para log, URL
  ou beacon.

**O que falta:** o snapshot e a fila ficam em texto claro no IndexedDB (sem criptografia em repouso
no aparelho — a chave teria de morar no mesmo aparelho, e só adiaria quem já tem o celular
desbloqueado). Se o produto passar a guardar mais do que a viagem corrente, revisitar.

**Origem:** spec 189 T3.3a (boot sem rede, snapshot e fila com dono). Registrado em 2026-09-25.

### 2026-10-07 — spec 237 T4.8 — a retenção de 90 dias dos dados da planilha: o que sai, o que fica e o dado pessoal que sobra (decisão do usuário)

**Onde:** `worker-transportada`, `cargo-preview-retention/` (rotina `cargo-preview.retention.apply`, diária);
`api-transportada`, migration `20261007133324_cargo_preview_retention` (vocabulário de quatro CHECK e a linha
do relógio); ADR-0094 §11.

**Decisão do usuário (2026-10-06, implementada em 2026-10-07):** 90 dias depois de a prévia ficar sem item em
aberto (`awaiting_xml`, `suggested`, `ambiguous`), o arquivo da planilha e o MIME bruto do e-mail encaminhado
saem do bucket e o dado pessoal dos itens é anulado. A constante é `CARGO_PREVIEW_RETENTION_DAYS = 90`.

**O que sai:**

- O objeto da planilha (`cargo_previews.file_object_id`) e, nas prévias por e-mail, **todo** MIME bruto de
  `cargo_preview_email_intakes.raw_object_id` aceito para a prévia (a reentrega guarda o dela). O objeto sai do
  bucket e `stored_objects` passa a `status = 'deleted'` com `deleted_at`; **a linha fica** — a FK `RESTRICT` e o
  trigger append-only de `cargo_preview_email_intakes` não deixam anulá-la nem apagá-la, e `raw_object_id`
  continua apontando para a linha.
- Em `cargo_preview_items`: `recipient_name`, `address`, `neighborhood` e `postal_code` viram `NULL`.

**O que fica:** valor, peso, volume, roteiro, data de roteirização, estado, vínculo com a nota, quem decidiu e
quando, evidência do vínculo, a trilha (`cargo_preview_events`) e `cargo_previews` por inteiro. Item decidido pelo
operador e vínculo não mudam.

**Quando, e como se sabe que já foi:** a prévia entra quando está `ready` ou `failed` (a que ainda está na fila
ou sendo lida nunca perde o arquivo), **não tem nenhum item em aberto, qualquer que seja a idade**, e o último
movimento — o maior entre o `updated_at` da prévia e o dos itens — tem 90 dias ou mais. O item não tem coluna de
"fechado em"; `updated_at` se move a cada decisão, desvínculo e reavaliação, e é o instante fiel que existe.
O marcador de "já retida" é o evento append-only `retention_applied` (canal `worker`, só contagens: itens
anulados, objetos apagados, prazo) — sem coluna nova. Uma prévia só recebe o evento **depois** de o último
objeto sair do bucket; falha de bucket desfaz a unidade e ela volta na próxima execução.

**Como roda:** lotes de 25 prévias, teto de 200 lotes por ciclo e de 50 objetos por prévia por passada (o resto
continua na execução seguinte); uma transação por prévia, com os bytes apagados **antes** de qualquer escrita; a
trava do contratante (a do vínculo e das ações do operador) é tomada sem esperar — com o operador na prévia, ela
espera a próxima execução. Falha de bucket ou erro imprevisto numa prévia não derruba as outras, e ela não repete
no mesmo ciclo. Log só com contagens e ids da execução, nunca id de prévia, chave do objeto, nome ou endereço.

**Dado pessoal que a decisão não manda anular (pendência, decisão do usuário):**

- `cargo_preview_items.city`, `state`, `recipient_code`, `contractor_reference` e `match_group_key` (o último é
  id de nota, não pessoa) e `cargo_previews.file_name` (nome que o contratante deu ao arquivo) ficam. A cidade e o
  código do destinatário identificam pouco sozinhos, mas **junto com o valor e o peso que ficam** podem reidentificar
  uma entrega. Anular qualquer uma é uma linha na rotina e um contrato; fica para o usuário decidir.
- `match_evidence` e `row_error` **foram conferidos no escritor e não carregam dado pessoal**: o primeiro guarda
  ids de nota e rótulos fixos de evidência (`value`, `weight`, `postal_code`…), e o segundo guarda o nome da
  coluna da planilha, o campo e uma mensagem de texto fixo. Por isso não são anulados.
- O MIME bruto de e-mail **recusado** (`outcome = 'rejected'`, sem prévia) não entra na retenção: ela é da
  prévia. Enquanto não houver prazo próprio, o objeto de uma recusa continua no bucket.
- A trilha `cargo_preview_events` é append-only e não guarda nome nem endereço (`details` só carrega ids e
  contagens, desde a T4.2); nada a anular ali.

**Limites que o desenho aceita:** (1) reabrir um item depois da retenção (desvincular a nota) o devolve a
`awaiting_xml` **sem nome, endereço, bairro e CEP** — o operador ainda decide, mas sem o dado que o casaria; a
prévia não é retida de novo (o evento só sai uma vez) e o arquivo já não existe. (2) Em passada parcial (mais de
50 objetos) o evento conta só os objetos da última passada. (3) A migration é aditiva e só mexe em vocabulário de
CHECK e na linha do relógio; o rollback devolve as listas de antes e apaga a rotina, **mas não apaga os eventos
`retention_applied` já gravados** (a trilha é append-only) — com o evento gravado, voltar a migration exige antes
trocar o `kind` dessas linhas à mão, e por isso o rollback recusa se houver alguma.

**Origem:** decisão do usuário em 2026-10-06 (spec 237 RF/SECURITY item 2 da Fase 4a); implementação T4.8.

### 2026-10-07 — spec 237 T4.6b — o endereço de entrada da prévia por e-mail é gerado no servidor, mostrado uma vez e rotacionável

**Onde:** `api-transportada`, `cargo-receiving/` (`contractor-preview-email.routes.ts`, `preview-inbound-token.policy.ts`,
`drizzle-contractor-preview-email.repository.ts`); `frontend-transportada`, `PreviewEmailPanel` na ficha do contratante (ADR-0094 §10).

**O que muda:** até a T4.6b o token do endereço e as duas listas entravam por SQL. Agora há quatro rotas (`settings.manage`, ler e escrever): ler
e editar as listas, **gerar/rotacionar** o endereço e ler as recusas recentes.

**O que segura:**

- **Gerado no servidor, ≥ 130 bits.** 26 símbolos base32 de 5 bits tirados de `crypto.getRandomValues` (máscara de 5 bits, sem viés). O cliente
  nunca escolhe o token; o CHECK do banco, que só confere o alfabeto, deixa de ser a única barreira.
- **Só o hash é guardado** (`sha256("transportada:cargo-preview-inbound:v1:" + token)`, o mesmo que o worker calcula; contrato de paridade nos dois
  lados). O token e o endereço saem **uma vez**, na resposta do `POST` (`Cache-Control: no-store`). **Nenhuma leitura devolve o hash, o token ou
  o endereço** — só `hasInboundToken` e a hora da última geração (que vem da auditoria). No painel o valor vive só na memória do componente
  (`gcTime: 0`, apagado ao fechar o painel ou sair da ficha); nunca em `localStorage`, URL, log ou telemetria (contrato de DOM varre os quatro).
- **Rotação invalida o anterior** (o hash antigo deixa de existir na mesma transação; o painel pede confirmação). **Teto de 10 gerações em 5 minutos
  por usuário**, no Postgres (`receiving-profile-inbound-token`).
- **Auditoria `audit_logs` na MESMA transação** (ator, alvo, IP por `resolveClientIp`, hora, `isRotation`) — **nunca o token nem o hash**, no
  log, no metadata ou na resposta. Falha na auditoria desfaz a troca do hash (integração com mutação). A edição das listas audita **só quando
  muda**, com antes/depois das listas (configuração do operador, e-mails da equipe e domínio do contratante; é a trilha de quem autorizou quem).
- **As duas listas validadas antes do banco** (as faixas do CHECK; quem encaminha é endereço completo, o remetente original é endereço ou domínio,
  nunca padrão), com a entrada inválida nomeada; esvaziar uma lista com endereço ativo é recusado (422) — o CHECK do banco exige as duas.
- **Só ASCII visível nas listas (revisão `opus`, L1 e L3).** Cada entrada tem de casar `/^[\x21-\x7e]+$/u` (domínio internacional entra em
  punycode, `xn--`) e é medida em **pontos de código** (`[...entry].length`), como o CHECK do banco conta caracteres: antes, `"a😀"` valia 3
  unidades UTF-16 na API e 2 no banco, a API aceitava e o upsert estourava `23514` (500). A mesma regra fecha **homógrafos** (`аcme.com` com
  `а` cirílico), **caracteres invisíveis** (zero-width) e **bidi** (RLO): nenhum deles chega à lista que o worker casa por igualdade exata. O painel
  tem a mesma regra (cópia por valor; contrato lê os dois arquivos e cobra a expressão e a medida) e **nunca desenha a entrada crua** na mensagem
  de erro (o que não é ASCII visível vira `?`). Se o CHECK ainda recusar, o repositório devolve um desfecho tipado e a API responde **422
  `RECEIVING_PROFILE_ALLOWLISTS_INVALID`**, nunca 500.
- **Teto antes da validação por entrada (L2).** Cada lista aceita no máximo 100 entradas de até 1016 caracteres no corpo (o limite útil é 20 × 254; a folga
  deixa a recusa por entrada dizer o motivo) e a resposta lista no máximo **25** recusas. Antes, 150 mil entradas `"ab"` (~750 KB, abaixo do teto do
  corpo) geravam 150 mil recusas, uma resposta de ~16 MB e um log com 150 mil nomes de campo; agora é um 400 de poucos KB e o log leva o mesmo punhado de campos.
- **Domínio de entrada aparado igual nos dois lados (i4).** `buildPreviewInboundAddress` (API) e `extractPreviewTokenCandidates` (worker) fazem
  `trim().toLowerCase()`; um espaço na configuração da 143 não gera endereço que o worker não casa. Contrato de paridade.
- **Leitura também é `settings.manage`**, não `fleet.read`: o separador, o `fiscal` e o `viewer` leem a frota e **não** alcançam as rotas (a lista do
  encaminhador mostra endereços da equipe; as recusas mostram o que chegou). Contrato `separator-role`.
- **Tenant:** contratante de outra empresa é 404 nas quatro; o domínio de entrada vem de `contractor_mail_settings` **da empresa do contexto**.

**Limites conhecidos (T4.6b):** (1) o endereço aparece em claro no `raw.eml` do e-mail aceito (L4 acima; a T4.8 o apaga em 90 dias) e na tela de
quem o gerou, uma vez — quem tem o endereço e passa a lista do encaminhador alimenta a prévia, como antes. (2) Quem copia o endereço e fecha o
painel sem guardá-lo só o recupera **rotacionando**. (2b) **Dois administradores gerando ao mesmo tempo (i2):** as gerações se serializam
(`for update` no perfil) e a última vence; quem gerou primeiro fica com um endereço que **já morreu** (a tela dele o mostra como válido). Um `If-Match` sobre
`inboundTokenSetAt` fecharia a corrida, mas pede cabeçalho novo no `POST` e a conferência no servidor — fica registrado como limite aceito (a
rotação é rara, tem teto de 10 em 5 minutos e a tela mostra "ativo desde" depois). (3) O passo seguinte (MX, domínio no Resend) continua do operador; o painel só o diz.

### 2026-10-06 — spec 237 Fase 4b — a prévia por e-mail encaminhado: o DKIM do contratante se perde (risco aceito)

**Onde:** `worker-transportada`, `cargo-preview-email/` e o trilho `contractor-mail-inbound.v1`
(`record-contractor-mail-inbound-message.use-case.ts`); `api-transportada`, migration
`20261007040900_cargo_preview_email_intake` (ADR-0094 §10).

**O que é:** o usuário encaminha o e-mail do contratante ao endereço de entrada do sistema; o worker lê a
planilha anexa e cria a prévia pelo mesmo contrato do upload. O e-mail e a planilha são entrada hostil.

**Risco aceito pelo usuário (2026-10-06):** o DKIM do **contratante** não chega ao sistema — ele não assina o
encaminhamento, e o que se verifica é o DKIM de **quem encaminha**. O remetente original é lido do cabeçalho
da mensagem encaminhada (ou do bloco no texto) e é **informação, nunca autenticação**: quem controla a conta
encaminhadora pode forjar o remetente original e a planilha. **Limite do risco:** o dano é uma prévia falsa em
estado `queued` para um contratante com perfil ligado — o vínculo continua exigindo valor **e** peso contra XML
real, e as sugestões passam pelo operador; a prévia não cria chegada, viagem nem nota.

**O que segura (mitigações):**

- **Token no endereço** (26 base32, só o hash no perfil, espaço de hash distinto do das conversas) **e**
  **lista do encaminhador** (endereço exato) **e** **DKIM do encaminhador alinhado** — conferido sobre o
  `From` do próprio MIME, depois de uma checagem barata do remetente do provedor antes de baixar. Falta de
  qualquer um é recusa com código; lista ausente ou vazia recusa tudo.
- **Remetente original na lista do perfil** (endereço ou domínio exato, nunca subdomínio); cabeçalho
  duplicado, lista de endereços ou ausência são recusa; o nome de exibição é descartado.
- **Tamanho e tipo:** MIME até 2 MiB (o gateway baixa com teto), anexo até 960 KiB (o do upload), tipo pelos
  bytes (`PK\x03\x04`), **um** anexo candidato; MIME lido com PostalMime limitado (profundidade 6,
  cabeçalhos 64 KiB) e a mensagem anexada aberta uma vez, sem recursão. O worker **nunca abre a planilha** no
  consumidor de e-mail: ela segue para o leitor com tetos, `worker_thread` e orçamento (§7).
- **Abuso (T4.7a, T4.7c, T4.7d):** janela por contratante em 300 s com **dois contadores** pelo relógio do banco — 20
  **autenticados** e 100 **recusas**. Só conta como autenticado o que o encaminhador prova: a prévia aceita e a recusa
  **depois de o remetente original passar na lista** (anexo inválido, teto de abertas). As seis recusas anteriores
  (`MIME_UNREADABLE`, `FORWARDER_FROM_MISMATCH`, `FORWARDER_NOT_ALLOWED`, `ORIGINAL_SENDER_*`) ficam nas recusas, mesmo com o DKIM
  `aligned`: o `d=` pode ser do atacante e uma mensagem assinada pelo encaminhador pode ter só sido reenviada (T4.7d). O teto de
  **autenticados** fecha o download e o DKIM (deixa **uma** linha `RATE_LIMITED` por janela); o de **recusas** só **para
  de gravar** — a checagem barata continua sendo avaliada e devolvida, sem linha nova, e o encaminhador legítimo não
  fica trancado do lado de fora por lixo endereçado ao token. No máximo 5 prévias `queued`/`processing` por
  contratante, sob a mesma trava advisory do upload.
- **Cabeçalho medido antes do DKIM (T4.7a, T4.7c, T4.7d):** seção de cabeçalhos em 64 KiB e **cada campo desdobrado** em
  2 KiB (`from`, `sender`, `reply-to`, `return-path`, e a **soma** dos repetidos de mesmo nome), **8 KiB por campo e 16 KiB na
  soma** nos destinatários (`to`, `cc`, `bcc`, `delivered-to`) ou 8 KiB (os outros), **antes** do `dkimVerify` — o
  `addressparser` é quadrático (400 KB de `Return-Path: a,a,a…` travaram o worker por 58 s; no pior padrão 2 KiB custam
  2,4 ms, 8 KiB 37 ms, 32 KiB 708 ms). Os destinatários subiram de 2 para 8 KiB na T4.7d porque uma resposta a todos de uma lista
  de ~120 endereços com nome (7,6 KiB) perdia DKIM e anexos (o falso positivo que a T4.7c registrou). O teto de 8 KiB cobre até ~125
  endereços com nome num campo `To`/`Cc`; a lista de 150 (9,3 KiB) ainda recusa, a não ser que venha repartida em campos
  repetidos (soma de 16 KiB). A regra de linha é a da
  `mailauth` (`parseHeaders`): nome sem espaços antes do `:` e linha que não abre campo soma no de cima. **Nome de campo com
  espaço exótico antes do `:`** (`\f`, `\v`, NEL, NBSP, espaços Unicode, BOM, lidos em latin1 e UTF-8) **recusa** (T4.7d): a
  `mailauth` junta `To\f:` ao campo de cima (teto de 8 KiB) e o PostalMime o lê como um `to` próprio — sete linhas de 8 KiB
  furavam o teto. O pior campo que passa custa milissegundos (provado por medição, não por conta). Vale também
  para o trilho da conversa (mensagem hostil: DKIM `absent`, sem anexos) e para a mensagem anexada que a prévia abre.
- **Assinaturas com teto e prazo (T4.7c):** no máximo 8 `DKIM-Signature` e 3 conjuntos `ARC-*` (por instância
  desdobrada) — a `mailauth` cria um hasher de corpo por combinação (canon, hash, `l=`) e consulta o DNS de cada
  assinatura em **série**: 480 assinaturas com `l=` distintos eram CPU de corpo, 600 com DNS de 10 ms eram minutos.
  Acima disso a barreira recusa antes do verificador. E a verificação inteira tem **prazo de 15 s**
  (`DKIM_VERIFICATION_DEADLINE_MS`): estourou, o resultado é `unverifiable` (na prévia, o caminho que repete a
  entrega e só grava `FORWARDER_DKIM_UNVERIFIABLE` na última; na conversa, o `dkim_result` que já existia), e passado
  o prazo o resolvedor recusa na hora — o laço da `mailauth` que seguiria em segundo plano acaba sem sair para a rede.
  Um DNS mudo não prende mais o consumidor por tempo de timeout vezes número de assinaturas.
- **O `From` que se alinha é o que se lê (T4.7c, NOVO-1):** `From: <logistica"@evil.example>"@transportadora.com.br>`
  era lido por nós como `logistica@transportadora.com.br` (as aspas saíam da string inteira antes do `<…>`) e pela
  `mailauth` como `logistica"@evil.example` — alinhado com a chave do atacante, `accepted`. Duas camadas: o leitor
  de remetente exige o endereço **literal** no fim do valor original (aspas dentro do `<…>` recusam), e o intake só
  aceita quando o `headerFrom` que a PRÓPRIA `mailauth` devolveu é **um só** e é o mesmo endereço que o nosso leitor
  tirou do MIME — divergência recusa `FORWARDER_FROM_MISMATCH` (código novo, no CHECK da migration ainda não
  publicada). O `From` do provedor (Resend) segue só como checagem barata antes do download; a identidade que vale é a
  do MIME alinhado.
- **Partes e aninhadas têm teto (T4.7d):** as linhas que começam com `--` são contadas antes do PostalMime (mais de 1000 =
  recusa; conversa devolve nenhuma parte, prévia trata como MIME ilegível) e as aninhadas abertas dividem um orçamento de 5 por
  mensagem. Antes: 5000 aninhadas com `To`+`Cc` de 2 KiB = 25,5 s; 20 000 partes pequenas = 9 s; 200 000 pequenas > 180 s;
  depois, 0–4 ms. O pior caso que PASSA (cinco aninhadas com `To`+`Cc` de 8 KiB do pior padrão) custa ~370 ms de laço — limitado,
  não zero; a `worker_thread` com prazo (ADR-0053) fica como passo seguinte se doer.
- **A mensagem anexada passa pela mesma barreira (T4.7c):** o PostalMime a abria sem limite (62 KiB de `Cc`
  aninhado = 4 s; 256 KiB = 40 s de laço travado, no trilho da conversa e na prévia). A prévia só abre a anexada
  depois da barreira de cabeçalho; a conversa não deixa o PostalMime abri-la (`forceRfc822Attachments`) — quem a abre é
  o worker, depois da barreira e até 3 níveis, e os anexos de dentro entram na mesma posição de antes.
- **`l=` nunca alinha (T4.7a):** assinatura DKIM que cobre só parte do corpo não conta como alinhada — nos dois
  trilhos.
- **DKIM sem veredito repete (T4.7a, T4.7d):** `unverifiable` (DNS fora) não é recusa permanente: a entrega repete e só a
  última grava `FORWARDER_DKIM_UNVERIFIABLE`. Desde a T4.7d só vale a falha transitória de assinatura **alinhada** ao `From`
  (a `mailauth` calcula `status.aligned` antes do DNS): assinatura com `d=` alheio e DNS mudo vira `not_aligned`, sem
  repetir. Efeito no trilho da 143/183 (mesma política): mensagem com assinatura só de domínio alheio e DNS dele fora do
  ar deixa de gravar `unverifiable` e grava `not_aligned` — nenhum dos dois alinha. Resta: um DNS lento até o prazo de 15 s
  ainda estoura em `unverifiable` (o prazo não sabe de qual assinatura veio o atraso).
- **A conversa vence (T4.7a):** e-mail com o endereço da prévia **e** o de uma conversa é resposta da conversa; a
  prévia não é consultada.
- **Sem eco e sem PII em log:** nenhuma resposta ao remetente; log só com ids, códigos e contagens. A recusa
  fica em `cargo_preview_email_intakes` (append-only) sem endereço, nome, assunto, corpo nem cabeçalho.
- **Idempotência:** `(company_id, provider_email_id)` único; o mesmo arquivo do contratante devolve a prévia
  existente; o MIME bruto só é guardado do e-mail aceito (RF3), em chave opaca.

**Pendências / limites conhecidos:**

1. **O remetente original forjado por quem encaminha não é detectável** — é o risco aceito acima.
2. **Retenção do MIME bruto:** `contractor_mail_raw` das mensagens da prévia contém a planilha e os
   cabeçalhos. A T4.8 (retenção de 90 dias) **deve cobri-lo**, junto com o arquivo e as colunas de pessoa dos
   itens; até lá o prazo não é cumprido.
3. **Sem rate limit por IP/remetente** além da janela por contratante: quem tem o token e consegue passar a
   lista do encaminhador é a própria equipe.
4. **Passo do usuário:** MX/domínio de entrada no Resend (spec 143 T012). As listas e o endereço (token) saem da
   ficha do contratante desde a T4.6b (entrada de 2026-10-07 abaixo); o código não configura DNS nem envia e-mail.
5. **L3 — a lista do encaminhador por "endereço exato" só é tão forte quanto o DKIM do domínio** (T4.7a). O
   alinhamento é **relaxado** (domínio organizacional) e o `i=` da assinatura não é verificado: quem assina por
   `team.com`, ou por um subdomínio dele, passa o DKIM com `From: forwarder@team.com` e se faz passar por
   `forwarder@team.com`. A lista barra quem **não** controla o domínio da equipe, não quem controla uma conta
   qualquer dele.
6. **L4 — o token aparece em claro no `raw.eml` guardado** (T4.7a): o MIME bruto do e-mail aceito tem o endereço de
   entrada no `To`/`Cc`, e o bucket guarda o MIME por 90 dias (T4.8). **T4.6b: o token passou a ser gerado no
   servidor** (130 bits de `crypto.getRandomValues`, nunca derivado de nome, data ou sequência) — o caminho de
   escolher à mão por SQL, em que o CHECK só confere o alfabeto (26 base32) e deixava um padrão fraco passar, deixa
   de ser o caminho normal; quem ainda gravar um hash por SQL carrega a mesma responsabilidade de antes (`openssl rand`).
   Rotacionar o endereço apaga o hash anterior (e-mail em voo para ele cai como `token_unknown`).
7. **Só se encaminha à mão** (T4.7a): a equipe **encaminha manualmente** a mensagem (inline ou como anexo). Regra ou
   redirecionamento automático do Gmail/Outlook preserva o `From` do contratante e não cria bloco encaminhado — não é
   suportado por esta versão. **[NEEDS CLARIFICATION]** decisão do usuário: se o encaminhamento automático for
   necessário, é outro desenho (a lista passa a ser de quem assina, e a defesa deixa de ser o encaminhador).
8. **Ordem de deploy:** `hasIntake` e a busca de perfil por token rodam para **toda** mensagem de conversa; se o
   worker subir antes da migration, e-mail de conversa falha até ela existir. O `deploy.yml` garante `deploy-api`
   (`preDeployCommand` + `assert-migrations`) antes de `deploy-worker`; reverter só a API quebra o trilho.
9. **O trilho da CONVERSA alinhava pelo `From` da `mailauth` e identificava pelo `from` do Resend — corrigida na T4.7d,
   decisão do usuário informada.** A conversa gravava o `dkim_result` da `mailauth` e o endereço do `from` do Resend, e a API
   mostra o nome e os selos do contato cadastrado quando `dkim_result = 'aligned'`: quem tinha o endereço de resposta
   aparecia como contato confirmado da contratante se o `From` assinado e o `from` do Resend divergiam. Agora o `aligned`
   só é gravado quando o `From` que a `mailauth` alinhou é **um só** e é o mesmo endereço (sem distinguir caixa) do remetente
   gravado; senão grava `not_aligned` (`conversation-sender-identity.policy.ts`, `verifyWithHeaderFrom`). **O que muda de
   observável:** só a mensagem com `From` assinado diferente do `from` do provedor — ela continua na conversa, sem o selo de
   verificada (o legítimo tem os dois iguais e fica `aligned`). Esta é a única mudança de comportamento da conversa na T4.7d além
   dos tetos de cabeçalho/partes e da política de DKIM descritos acima.
10. **Efeito remanescente dos tetos da janela (T4.7c, T4.7d):** 20 e-mails que o encaminhador PROVA por 5 minutos por
    contratante fecham o download e o DKIM até a janela andar — o excedente é ignorado (ack, com o rastro `RATE_LIMITED`) e a
    equipe reenvia depois; é o teto de custo, não um erro. Lixo endereçado a um token alheio ou a um perfil desligado **não**
    tranca o legítimo, **nem** as recusas anteriores à lista do remetente original (inclusive as `aligned`, T4.7d). O custo
    disso: nenhum contador fecha o download (2 MiB) e o DKIM (≤ 15 s) para quem só produz essas recusas — quem conhece o token
    e uma mensagem assinada pelo encaminhador pode gastá-los, limitado pelos tetos de MIME e de DKIM, pelo prazo de 15 s e
    pelo rate limit do Resend, e a tabela não cresce (acima de 100 recusas a linha deixa de ser gravada). Também resta o DNS
    lento até o prazo de 15 s, que ainda estoura em `unverifiable` e repete a entrega.
11. **Follow-up (T4.7c, T4.7d; MÉDIO):** o reenvio SMTP de mensagem assinada pelo encaminhador sem remetente original
    deixou de trancar o legítimo (T4.7d: é recusa, não autenticado). O que ficou: o reenvio da mesma mensagem sai com
    `provider_email_id` novo e é avaliado de novo (download, DKIM e leitura do MIME) a cada vez, sem dedupe. Deduplicar pelo hash
    do `b=` da assinatura alinhada ou pelo `Message-ID`, dentro do contratante, pede coluna e índice em
    `cargo_preview_email_intakes` — a migration ainda não foi publicada, mas o desenho do índice (por contratante, com a
    retenção da T4.8) é decisão da T4.8, que edita a migration no lugar.

### 2026-10-06 — spec 237 Fase 3 — avaria sem viagem: quem desfaz a devolução, a migration numa tabela central e o rollback destrutivo

**Autorização (decidido, ADR-0094 §9.5 ajuste 8):** abrir a ocorrência de recebimento, marcar "devolver ao
contratante" e concluir a devolução são `trip.manage` (separador e escritório); **desfazer a marcação é
`occurrences.resolve`** — o separador que registrou a avaria não devolve a caixa avariada à rota sozinho
(autoaprovação que a ADR-0067 e a 164 fecharam). Concluir exige a tratativa da ocorrência de origem `decided|closed`.
Tudo filtrado pela empresa do contexto em toda junção (contrato `cargo-arrival-occurrence-tenant-safety`), chegada
alheia é 404 na própria trava da chegada (integração com mutação). A foto entra pelo mesmo caminho da 161 (bytes
conferidos, teto 512 KiB, bucket privado, URL assinada, cinco anos de retenção), com `rateLimit` 60/300 s no
Postgres. Logs e auditoria só com ids.

**Pendência operacional antes de produção (sem medida de agente):** a migration
`20261006180700_cargo_arrival_receiving_occurrence` constrói o unique
`(company_id, cargo_arrival_document_id, id)` sobre **toda** `trip_document_occurrences` (trava inserções de
ocorrência enquanto dura; `lock_timeout` 3 s aborta em vez de enfileirar). Quem tem acesso ao banco mede
`select count(*), pg_size_pretty(pg_total_relation_size('trip_document_occurrences')) from trip_document_occurrences;`
e escolhe janela de pouco registro de ocorrência.

**Rollback destrutivo:** o `rollback.sql` recusa (exceção) se houver ocorrência de recebimento ou nota marcada, e
apaga os tipos `receiving` semeados. Rodar só com aprovação humana.

**Risco aceito e registrado:** nota marcada ainda pode ser vinculada a uma viagem pelo fluxo de viagem (ela só sai
da recomendação); a decisão do contratante no portal não mexe na marcação. Follow-ups em ADR-0094 §9.6.

### 2026-10-06 — spec 237 Fase 2 — a migration da chegada trava a importação de NF-e sem medida de produção (pendência operacional do usuário)

**Onde:** `apps/api-transportada/drizzle/20261003204733_cargo_arrivals/migration.sql`, já aplicada em staging.
O `SET LOCAL lock_timeout = '3s'` cobre só o `CREATE INDEX "nfe_participants_company_role_tax_id_idx"`
(`SHARE` em `nfe_participants`: a importação de NF-e espera enquanto o índice é construído, e o tempo cresce
com a tabela). Os `ADD CONSTRAINT … FOREIGN KEY` para `nfe_documents`, `contractors`, `companies` e
`user_company_memberships` pedem `SHARE ROW EXCLUSIVE` nessas tabelas **sem prazo**, na mesma transação.

**Por que não se corrige no arquivo:** o drizzle confere o hash de `migration.sql` aplicada; editá-la
quebra o deploy de staging. O hash está preso em `PRESERVED_MIGRATION_HASHES`
(`test/database-migration/static-migration.contract.ts`). O `rollback.sql` (não conferido por hash) passou a
pôr o `lock_timeout` **antes** dos `DROP TABLE` (revisão das Fases 1–2, M5).

**Checagem OBRIGATÓRIA antes de promover a 237 a produção** — feita por quem tem acesso ao banco de
produção, **nunca por agente** (leitura de produção é proibida a ele):

```sql
select count(*) as participants,
       pg_size_pretty(pg_total_relation_size('nfe_participants')) as size
from nfe_participants;
```

e a janela de importação de NF-e (cron e uploads) do horário escolhido para o deploy. Se a tabela for grande
(o índice leva mais que poucos segundos), o deploy vai para uma janela de baixa importação. Se nem a janela
servir, o caminho é tirar o índice desta migration e criá-lo numa migration própria com
`CREATE INDEX CONCURRENTLY` fora de transação (o drizzle roda a pasta numa transação) — mas isso **muda o
hash de uma migration já aplicada em staging** e é decisão do usuário, nunca do agente. Sem a medida, não
promover.

**Origem:** revisão de código das Fases 1–2 da spec 237 (M5), 2026-10-06. Emenda no ADR-0094 §6.

### 2026-10-04 — spec 237 Fase 4a — a planilha de prévia entra por upload e é lida pelo worker

**Onde:** `api-transportada`, `POST /cargo-previews` (`cargo-receiving/presentation/cargo-preview.schema.ts`,
`domain/cargo-preview-upload.policy.ts`, `infrastructure/drizzle-cargo-preview-upload.repository.ts`);
`worker-transportada`, `cargo-preview/` e o leitor copiado em `cargo-receiving/domain/` (ADR-0094 §7 e §8).

**O que é:** um arquivo de terceiro (o `.xlsm` do contratante, com macro) entra pelo painel, fica no
bucket e é aberto por código nosso no worker. É entrada hostil, e os itens guardam dado de pessoa
(razão social do destinatário, endereço, CEP, valor por linha).

**O que segura:**

- **Quem envia é autenticado** (`trip.manage`, o separador tem); a empresa vem do contexto, e o
  formulário é estrito (`companyId` no formulário é 400). Leitura com `fleet.read`; outra empresa é 404.
- **Tamanho e tipo antes de tudo:** 960 KiB (o corpo da API para em 1 MiB) e `PK\x03\x04` nos bytes —
  nunca `Content-Type` nem extensão. A API **não abre** o zip; quem abre é o worker, com os tetos do
  leitor (zip, descompressão contada, entradas, `DOCTYPE`, linhas, tempo; ADR-0094 §7), macro e aba
  `RESULTADO` nunca descomprimidas, fórmula nunca avaliada. Arquivo ruim vira prévia `failed` com o
  código, nada parcial.
- **Bucket privado, chave opaca:** `tenants/<empresa>/cargo-previews/<uuid>` — o nome do arquivo não
  entra na chave; o nome guardado é só a base, sem caminho nem controle. O worker confere o sha256 do
  objeto antes de ler (`PREVIEW_FILE_CORRUPTED`).
- **Fila com referência, nunca bytes:** o envelope é estrito (`bucket`, `objectKey`, `previewId`).
- **Sem PII em log:** API e worker logam ids, códigos e contagens; a linha recusada guarda coluna e
  motivo, nunca o valor da célula; o evento de vínculo guarda ids de nota e evidências.
- **Uma nota, uma prévia** e o operador acima da máquina: unique no vínculo e trava advisory comum.

**Revisão de segurança da Fase 4a (2026-10-04) — o que passou a ser limitado, e como** (medições e
contratos em `specs/237-…/evidence.md` § "Correções da revisão de segurança da Fase 4a"):

- **S1/S4 — o "teto de 5 s" não existia.** O orçamento do leitor é cooperativo e o parse é síncrono:
  87 KiB comprimidos (uma linha de ~760 mil células) travaram o event loop por 7,8–8,3 min e subiram a
  2,27 GB; 123 KiB, 1,36 GB; 2 000 linhas apontando para um decimal de 32,7 mil dígitos, 22,9–23,7 s.
  Agora: o cabeçalho é linear; decimal em texto acima de 40 caracteres é inválido antes do regex e do
  `BigInt`; teto de **512 células por linha e 120 000 no total**, contado no texto antes do parser
  (`PREVIEW_TOO_MANY_CELLS`); o orçamento é conferido por linha também no cabeçalho e nos itens; aba
  até **8 MiB**, total lido **16 MiB**, última linha com dado **5 000** (a real: 3,39 MB, 3 036
  células, linha 233). E **a leitura roda numa `worker_thread` terminada em 10 s**
  (`PREVIEW_PARSE_TIMEOUT`, sem voltar à fila): o event loop do worker segue livre. ⚠️ O Bun 1.3.14
  **ignora** `resourceLimits` (medido: thread com 64 MB de teto alocou ~500 MB): o teto de memória
  real são os tetos acima, não a thread. A reentrega do broker de uma leitura já começada não relê
  (`PREVIEW_PROCESSING_INTERRUPTED`).
- **S2 — o vínculo sob a trava do contratante era quadrático.** 19 900 linhas num cliente: 9,9 s →
  0,17 s. Orçamento cooperativo de 5 s por prévia e `statement_timeout` de 30 s na transação; a prévia
  nova que estoura fica `PREVIEW_MATCH_TIMEOUT` sem itens, a pronta fica como estava.
- **S3 — a expressão regular do usuário saiu.** O perfil guarda o TEXTO que antecede o número da
  carga (`arrival_reference_label`, literal, 1..60, sem controle) e o motor monta
  `literal + \s{0,5}([A-Za-z0-9]{1,30})`; nada do usuário vira expressão (antes: 2,7 s e 23,6 s com
  padrões que passavam no filtro). `arrival_reference_pattern` fica no banco, sem leitor nem escritor.
- **S5 — envio com teto:** 20 por 300 s por usuário (Postgres, `cargo-preview-upload`) e no máximo
  5 prévias `queued`/`processing` por contratante (`CARGO_PREVIEW_TOO_MANY_OPEN`, sob trava advisory).
- **S6 —** o vínculo reforçado que contradiz um alias o **invalida** (nunca o troca).
- **S7 —** o worker monta a chave do objeto pela linha da prévia (nunca pela mensagem) e recusa acima
  de 960 KiB pelo `Content-Length` antes de baixar, contando os bytes enquanto baixa.
- **S9 —** `fflate` 0.8.3 e `fast-xml-parser` 5.10.1 fixados em versão exata nas duas apps.

**Riscos aceitos / pendências:**

1. **A memória da thread não tem teto do runtime** (o Bun ignora `resourceLimits`): o limite são os
   tetos do leitor. Se o Bun passar a honrar a opção, ela já está passada (256 MiB).
2. **Retenção dos itens e do arquivo — decidida pelo usuário em 2026-10-06: 90 dias.** Os itens guardam
   razão social, endereço, CEP e valor por linha, e o arquivo fica no bucket. 90 dias depois de a prévia
   ficar sem item em aberto, o arquivo é apagado e as colunas de pessoa (nome, endereço, bairro, CEP) dos
   itens são anonimizadas, mantendo valor, peso, roteiro, vínculo e trilha. **Implementada na T4.8**
   (2026-10-07): ver "2026-10-07 — spec 237 T4.8" abaixo.
3. O teto de 960 KiB é do transporte: planilha maior que isso é recusada (413) mesmo dentro dos 5 MiB
   do leitor. As medidas reais estão em 0,80–0,82 MB.

### 2026-10-03 — spec 234 — o relógio do aparelho vale mais para a nota

**Onde:** `api-transportada`, `src/trips/domain/occurred-at.policy.ts` (`resolveOccurredAt`,
`resolveRecordedEventClock`), `src/trips/domain/delivery-proof-punctuality.policy.ts` (D3a da spec 159
T11, `resolveTimeReference`), `src/trips/presentation/me-trip.schema.ts` e `delivery-proof.schema.ts`
(`tappedAt`, `clockOffsetMs`), `src/fleet/domain/driver-score.policy.ts` (prazo de "foto ausente").

**A decisão (do usuário, 03/10/2026):** a rede e o relógio do aparelho não são culpa do motorista; o que
vale para a nota é o momento em que o evento foi criado, não o momento em que ele chegou ao servidor.

**O que mudou na regra da spec 159 T11 D3a:** o piso `recebimento − missingAfterHours` (24 h por padrão)
sobre o `capturedAt` da foto **deixa de valer** para quem manda o desvio do relógio (`clockOffsetMs`) **e**
tem posição na entrega. A foto vale pela hora corrigida (`tappedAt + clockOffsetMs`) mesmo chegando dias
depois. O prazo de "foto ausente" passa a contar de `max(momento da entrega, recebimento da entrega)`, e o
momento da entrega da nota e da pontualidade é a hora corrigida, quando há (`deliveredMomentSql`).

**O limite, sem rodeio:** medir o desvio corrige o relógio **errado**; não impede adulterar o relógio
**depois** do último contato com a API, e `clockOffsetMs` pode ser **forjado no corpo** — o PWA se forja
pelo devtools, basta mandar `0` ou o valor que faz o `tappedAt` cair onde se quer. A nota continua sendo
sinal de gestão, não prova (mesma premissa da spec 159).

**O que sobra de defesa:**

- A hora corrigida nunca é futura (tolerância de +2 min do recebimento) nem tem mais de 30 dias. Fora
  disso a **correção é descartada** e o evento segue com a regra antiga; **o evento nunca é recusado** por
  causa de relógio (um `422` aqui faria o app tratar como "recusado de negócio" e o motorista poderia
  descartar a entrega).
- A foto precisa estar no raio da entrega (a precisão soma no máximo um raio; acima de 10 km é recusada).
- **Sem posição na entrega o relógio não vale** (D4b): vale o horário de envio e a entrega conta como
  "longe". O mesmo para o evento: relato sem posição não grava `occurred_at` nem `clock_offset_ms`. Fecha
  o furo de forjar `clockOffsetMs: 0` numa entrega sem prova de lugar.
- **GPS desligado pune em todo cliente** (D4c, decisão do usuário em 2026-10-02): a entrega do app do
  motorista (`trip_stop_events.channel = 'driver_app'`) sem posição conta como "longe" mande ou não o
  desvio. A baixa do escritório (`office`) e a entrega pelo WhatsApp (`whatsapp`, com ponto só quando o motorista compartilha a localização)
  não punem — o canal é gravado pelo servidor a partir da rota, o motorista não o escolhe. Limite: o
  WhatsApp é uma via de entrega sem prova de lugar e sem punição; hoje ele não entra na nota (spec 159 T11
  D2), e liberá-lo exige rever isto. **Pendência de decisão do usuário (2026-10-03, spec 196/ADR-0081 §3.1):**
  o ponto da mensagem de localização do WhatsApp pode ser um pino escolhido no mapa, não GPS; decidir se o ponto
  declarado entra na distância/pontualidade antes de subir os pacotes `meta-whatsapp-*`. Nada foi implementado.
  **Decisão do usuário (2026-10-04):** o ponto do WhatsApp entra na distância e na pontualidade do canhoto, como o do app, sem filtro por canal (risco do pino escolhido no mapa aceito). `confirm-load` e `start-route` continuam aceitando e descartando `tappedAt`/`clockOffsetMs` (decisão do usuário, mesma data).
  **Resposta do usuário (2026-10-03):** o bot deve **pedir a geolocalização** ao motorista no WhatsApp e gravar o
  ponto como `captured`; o pedido ainda não existe no fluxo e só funciona após subir os pacotes. A relação do ponto
  declarado com a distância/pontualidade da nota segue sem decisão.
  A migration `20261002153258` (CHECK de coordenada) e a corretiva `20261003010806` tomam ACCESS EXCLUSIVE até
  o COMMIT; aplicar fora do horário de campo.
- Cliente que **não** manda o desvio segue com o piso antigo de tempo.
- Com posição na entrega, a foto corrigida só vale se o evento de entrega também foi corrigido (senão a
  entrega é hora crua e a comparação seria entre relógios diferentes); a foto segue a regra antiga.
- A decisão é gravada (`trip_stop_events.occurred_at`/`clock_offset_ms`, `trip_delivery_proofs.clock_offset_ms`):
  a linha da foto guarda o desvio que julgou esta foto, antes da fusão com a anterior (nulo quando a
  correção não foi usada), e uma correção descartada não volta a valer na leitura.

**Consequências aceitas pelo usuário:** a penalidade de "foto ausente" passa a ser **temporária e
reversível** (a foto que chega fora do prazo, com prova de lugar, vira pontual e a nota se recalcula), e
**some o incentivo** de mandar a foto no prazo — quem tem 3G fraco não é punido, e quem forja também não é
barrado por isso.

**O que falta (achado fora do escopo, apontado pelo arquiteto em 2026-10-03):** o `location.capturedAt` da
entrega **não tem limite** — `me-trip.schema.ts` (~linhas 24-27, `locationSchema`) só valida o formato ISO
e o valor é gravado cru em `trip_stop_events.captured_at`. Como a leitura do momento da entrega é
`coalesce(occurred_at, captured_at, recorded_at)`, uma posição com 100 dias de idade tira a entrega da
janela de 90 dias da nota. Pré-existente à spec 234 (a leitura anterior, `captured_at ?? recorded_at`,
tinha o mesmo furo), mas a 234 dá mais motivo para fechar: aplicar a `resolveOccurredAt` (ou o mesmo
teto de +2 min / 30 dias) ao `captured_at` da posição. Também não há atestado do aparelho.

**Limites aceitos da revisão da Fase 1 (o item 2 segue com decisão pendente do usuário):**

1. **Assimetria da D4b — DECIDIDA pela D4c (2026-10-02, spec 234 T1.8):** "sem posição na entrega =
   longe" virou regra do canal do motorista para qualquer cliente; omitir `clockOffsetMs` não livra mais
   da punição. Registro original, mantido para o histórico: a punição por "sem posição = longe" só vale para quem manda `clockOffsetMs`.
   Cenário: o motorista com o app novo e honesto, numa entrega sem GPS, recebe `away`; o que tira o campo
   do corpo (ou ainda usa o app antigo) cai no comportamento antigo, em que a distância sem posição na
   entrega não pesa, e não é punido. Há incentivo a omitir o campo. Opção futura: tornar "sem posição na
   entrega = longe" regra do canal do motorista para qualquer cliente (muda a nota do cliente antigo).
2. **Desvio forjado empurra a entrega para trás.** Cenário: um motorista no local manda `clockOffsetMs`
   perto de −(30 dias − 1 min); `occurred_at` cai em recebimento − 30 dias (dentro do teto que
   `resolveOccurredAt` aceita). Como a janela de 90 dias, o `effectiveSince` e o `expiresAt` da nota
   ancoram no momento da entrega, a entrega pode sair da nota inteira (se o `effectiveSince` foi ativado
   há menos de 30 dias) ou a penalidade expirar até 30 dias antes. Mitigação futura: ancorar
   janela, `effectiveSince` e `expiresAt` em `recorded_at` e usar o momento corrigido só para a
   pontualidade.

**Origem:** spec 234 (decisões D1–D6 e D4b; limite em "O que esta decisão NÃO protege"). Registrado em
2026-10-03.

### 2026-09-18 — posição e horário da foto do comprovante são declarados pelo aparelho (spec 159)

**Onde:** `api-transportada`, `POST /me/trips/current/documents/:documentId/proof` (multipart
`latitude`, `longitude`, `accuracyMeters`, `capturedAt`) e a nota do motorista que deriva deles
(ADR-0070); `frontend-transportada`, fila offline de anexos do PWA (IndexedDB).

**O que é (risco aceito):** a pontualidade da foto (`on_time`/`late`/`away`) sai de dados que o
**cliente declara**. Um aparelho adulterado pode mandar a coordenada da parada e um `capturedAt`
plausível sem estar lá. O servidor limita o que dá: `capturedAt` só vale dentro de
`[max(entrega − 2 min, recebimento − missingAfterHours), recebimento + 2 min]`, a precisão soma ao
raio no máximo um raio e acima de 10 km é recusada, a foto substituta nunca melhora a pontualidade, e
a foto sem posição conta como longe. Não há atestado do aparelho (Play Integrity/App Attest) nem
checagem de EXIF — a nota é sinal de gestão, não prova. A decisão foi do usuário na spec 159.

**Dado pessoal guardado:** a posição da foto é dado de localização (LGPD). Ela não entra em log nem
em resposta (a ficha mostra só motivo, pontos e datas) e cai aos 90 dias pelo expurgo
`trip.location.purge` do worker (latitude, longitude e precisão; `captured_at` fica). O `params:` do
`DrizzleQueryError` é apagado antes de sair para o Sentry. **Resta:** a fila offline do PWA guarda a
foto **com a posição** no IndexedDB do aparelho até conseguir subir — sem prazo de descarte no
aparelho e legível por quem tiver o celular desbloqueado. Desde a spec 227 isso é decisão, não
pendência: o prazo de 7 dias foi removido de propósito.

**O que falta:** ~~prazo de descarte da fila offline no PWA~~ (removido pela spec 227 — a fila só
esvazia sincronizando, descartando o recusado de negócio com confirmação, ou ao sair da conta);
avaliar atestado do aparelho se a nota passar a pesar em
dinheiro. Limitação conhecida da atribuição: o evento de entrega anterior à T11, sem
`reported_by_driver_id`, ainda acha o motorista pelo vínculo atual da conta — se o acesso ao app for
desligado, essa parte do histórico some da ficha (as entregas novas não dependem mais do vínculo).

**Origem:** spec 159, revisão T11 (achados de segurança sobre posição e tenant). Registrado em
2026-09-18.

### 2026-09-18 — a linha do tempo junta nomes, motivo de devolução e nota de ocorrência numa leitura só

**Onde:** `GET /trips/:id/timeline` (spec 158), política `TRIP_FIELD_READ_POLICY` (`fleet.read` ou
`trip.report-on-behalf`).

**Achado (B1 da revisão da T9):** o `finance` e o separador passam a ver, numa lista só, o nome de
quem registrou cada evento, o do motorista em nome de quem o escritório agiu, o motivo de devolução
e o texto livre da ocorrência — que pode trazer dado pessoal de destinatário digitado no campo. Cada
campo já saía para a mesma política em `GET /trips/:id` e em `…/documents/:documentId/occurrences`;
a diferença é de agregação, não de alcance. Do motorista só sai o nome (spec 156 D11).

**Decisão:** aceito. A resposta nunca traz id de usuário, recebedor, coordenada, chave de storage
nem XML (aceite 8, validador estrito no front), e a nota não vai ao portal do contratante.

**Achado relacionado (B2):** `trip_status_events.actor_user_id` não tem FK de membership (ADR-0068
§1, para não travar a remoção de usuário). O ator vem sempre do contexto autenticado e o canal é
decidido na composição, nunca pelo cliente; a leitura só resolve nome por membership escopado pela
empresa. Aceito, com o risco residual de um escritor futuro gravar id errado sem erro do banco.

**Dono:** time da API. **Origem:** revisão de segurança da T9 da spec 158.

### 2026-09-16 — chave de envio do Resend e senha do SMTP expostas em conversa

**Onde:** worker de produção no Railway — `RESEND_API_KEY` (referenciada da chave que o operador
mantém como `RESEND_TRANSPORTADORA_FERNANDES_API_KEY`) e a senha da caixa
`nao-responda@fernandes-transportadora.com.br` no `SMTP_URL`.

**O que é:** ao destravar o envio de convite por e-mail, a chave do Resend e a senha do SMTP foram
escritas em texto numa sessão de assistente de código, e parte de uma senha anterior apareceu em saída
de terminal. Pela regra deste repositório, segredo que passa por terminal ou log está queimado.
A decisão do dono foi manter a chave em produção para liberar os convites agora.

**O que falta:** gerar chave nova no Resend (só envio, domínio `fernandes-transportadora.com.br`),
gravar no worker de produção e revogar a antiga; trocar a senha da caixa `nao-responda@` no Zoho (ou
remover o `SMTP_URL`, já que com `RESEND_API_KEY` o worker não usa mais SMTP). Tirar a chave do
`~/.zshrc` local, onde fica em texto puro.

**Origem:** incidente de convites que não chegavam, 2026-09-16.

### 2026-09-16 — quatro rotas novas da spec 152 sem rate limit dedicado (T14 item 6)

**Onde:** `api-transportada`, `nfe-documents/presentation/package-box.routes.ts` e
`package-box-measurement-export.routes.ts` (spec 152, medida de caixa pela câmera).

**O que é:** as quatro rotas novas —
`GET /nfe-package-boxes/measurement-settings`, `GET /nfe-package-boxes`,
`PUT /nfe-package-boxes/:id` (as três sob `cargo.measure`) e
`GET /nfe-package-box-measurements` (sob `settings.manage`, export do histórico) — não declaram
`rateLimit: { store: 'postgres', scope, maxRequests, windowSeconds }`, o padrão que
`contractor-mail` já usa (spec 150 T406) e que `test/rate-limited-routes.contract.test.ts` cobra.
Todas exigem autenticação e permissão de empresa (nunca são anônimas), então o risco é abuso por um
usuário autenticado — não enumeração nem custo externo direto —, mas `PUT /nfe-package-boxes/:id`
grava linha de histórico a cada chamada (`nfe_package_box_measurements`, append-only) e um cliente
comprometido ou automação com bug poderia inflar a tabela sem limite.

**O que falta:** decidir o `scope`/`maxRequests`/`windowSeconds` de cada rota e implementar, seguindo
o padrão de `contractor-mail`. Fica pendente, fora do escopo da revisão de segurança T14 (que corrigiu
CSP × `data:`, injeção de fórmula em CSV, a validação de margem de `camera_adjusted`, a lista de
rotas do separador e a negociação de `Accept-Encoding`).

**Atualização 2026-09-18:** a rota nova `GET /nfe-package-boxes/pending-export` (a exportação do que
falta medir, até 10 000 caixas numa resposta) já nasceu com teto por usuário em memória
(`package-box-pending-export.rate-limit.ts`, 10 a cada 5 min). As quatro acima continuam pendentes.
⚠️ O balde é em memória: vale **por réplica** (com N réplicas o teto real é N × 10) e **zera a cada
deploy/restart** — é contenção de abuso casual, não garantia; garantia exige o balde no Postgres.

**Origem:** spec 152, revisão de segurança T14, achado item 6. Registrado em 2026-09-16.

### 2026-09-18 — `GET /delivery-charges` e as regras de cobrança não recortam pelo vínculo do motorista (pré-existente, fechado em 2026-10-03)

**Onde:** `api-transportada`, `delivery-clients/presentation/delivery-charge.routes.ts`
(`CHARGE_READ_POLICY = trip.read`) → `delivery-charges.use-case.ts` (`list` filtra só por
`companyId`). Mesmo caso de `GET /delivery-clients/:id/charge-rules`.

**O que é:** `trip.read` é das contas de campo (`driver`, `aggregate`) e do `separator`. As duas
leituras pedem `trip.read` e devolvem as cobranças e as regras da **empresa inteira** — um motorista
ou agregado lê cobrança de viagem que não é dele (BOLA, API1:2023). As rotas `/me` que também pedem
`trip.read` recortam pelo vínculo; estas não.

**Ampliação (2026-10-03, spec 235):** o papel `helper` (ajudante) também tem só `trip.read` (D7) e,
por isso, alcança as mesmas duas leituras — o público que lê cobrança de viagem alheia passou a incluir
quem não dirige. A decisão pendente abaixo agora vale para os três papéis de campo.

**O que limita o estrago:** só usuários da própria empresa; cobrança não carrega CPF nem endereço do
cliente final. Não foi alterado na T15 (fora do escopo das rotas do escritório).

**Fechado em 2026-10-03 (spec 243 T1, D1):** a leitura de cobrança é do **escritório**.
`CHARGE_READ_POLICY` passou de `trip.read` para `trip.financials` nas duas rotas
(`GET /delivery-charges` e `GET /delivery-clients/:id/charge-rules`); as escritas seguem
`trip.manage`. Leem: `company-admin`, `finance` e `operator` — os mesmos que abrem o workspace
`extra-charges` do painel (`billing.create` ou `trip.financials`), único consumidor das rotas. Nenhuma
tela do campo, do portal do contratante, do worker ou do cron as chama (busca em todas as apps). Achado
de passagem: antes da troca o próprio escritório recebia `403` nelas — nenhum dos três papéis tinha
`trip.read`. Se um dia o campo precisar ler cobrança, nasce rota `/me` própria, recortada pelo
vínculo. Contrato negativo, um caso por papel e por rota:
`apps/api-transportada/test/delivery-clients/charge-read-policy.contract.ts` (`driver`, `aggregate`,
`separator`, `helper`, `viewer`, `fiscal`, `contractor`, `automation` → `403`; a tabela cobre
`COMPANY_ROLES` inteiro) e `test/helper-role.contract.test.ts` (o ajudante alcança 7 rotas, não 9).

**Origem:** revisão de segurança da spec 156 (T15), ao corrigir a frase sobre `trip.read` no
`CLAUDE.md` da API. Registrado em 2026-09-18.

### 2026-09-18 — o IP da auditoria vem de `x-forwarded-for`, que o cliente pode forjar (pré-existente, fechado em 2026-09-25)

**Onde:** `api-transportada`, `http/client-ip.service.ts` (`resolveClientIp`), usado pela trilha
das rotas do escritório em nome do motorista (`audit_logs.metadata.ipAddress`, spec 156) e pelos
limitadores em memória por IP.

**O que é:** `resolveClientIp` confia no **primeiro** endereço de `x-forwarded-for` (e depois em
`x-real-ip`). Atrás do proxy do Railway/Cloudflare, o primeiro endereço da cadeia é o que o próprio
cliente mandou, se ele mandou o cabeçalho — o proxy acrescenta o dele no fim. Então quem chama pode
escolher o IP que a trilha grava (`security.md` §10 pede "ator, alvo, IP e timestamp") e o balde do
limitador por IP em que cai. Anterior à spec 156; a T15 só o expôs de novo, ao mover a auditoria do
escritório para dentro da transação.

**O que limita o estrago:** o ator da trilha é o usuário autenticado pelo token (não forjável), e os
tetos das escritas do escritório contam por empresa e usuário no Postgres, não por IP. O IP é dado
de apoio da investigação, não a identidade.

**Fechado em 2026-09-25 (spec 191 T1.1, ADR-0076 §6):** o desenho do branch nunca mesclado
`fix/client-ip-trusted-proxy` (`51cd186c6`) foi portado. `createClientIpResolver` lê só o cabeçalho
de `CLIENT_IP_SOURCE`: `x-real-ip` por padrão, que o edge do Railway sobrescreve (medido em
2026-09-14: 429 no 13º pedido com `X-Real-IP` forjado rotativo); `cf-connecting-ip` só com a
Cloudflare obrigatória; `x-forwarded-for` com `TRUSTED_PROXY_HOPS` contados do fim. Valor ausente ou
que não é IP cai no balde único `unknown`. O resolvedor do ambiente é injetado nos oito pontos que
gravam IP em trilha ou chaveiam limite (`router.service.ts`, `trip.routes.ts`, as três rotas de
`trip-field-office-trip.routes.ts`, `trip-field-office-occurrence.routes.ts`,
`trip-field-office-document.routes.ts` e `aggregate-account.routes.ts`), e o limitador em memória
ganhou teto de 50 000 baldes. Contratos em `test/client-ip/` (cadeia forjada nos oito pontos) e
`test/fleet-http/aggregate-applications.contract.ts` (XFF rotativo continua levando `429`). A
medição em staging com `x-forwarded-for` e `x-real-ip` forjados se repete na T7.4 da spec 191.

**Origem:** revisão de segurança da spec 156 (T15). Registrado em 2026-09-18.

### 2026-09-18 — objeto órfão no bucket do comprovante: limpeza por requisição, sem varredura periódica (spec 156 T15)

**Onde:** `api-transportada`, `trips/application/stored-object-cleanup.service.ts`, usado por
`report-document-delivery.use-case.ts` (`field-delivery`), `report-field-proof.use-case.ts`
(`field-proof`) e `register-office-document-occurrences.use-case.ts` (`field-occurrences`).

**O que é:** as três rotas do escritório sobem o arquivo **dentro** da transação da baixa, para que
o anexo recusado desfaça a entrega inteira. Quando a transação desfaz depois do upload, o objeto já
está no bucket sem nenhuma linha em `stored_objects` apontando para ele. A T15 acrescentou a limpeza
por requisição (`runWithStoredObjectCleanup`: apaga o objeto e relança o erro original), mas ela não
cobre três casos: o processo morrer entre o upload e o `catch`; a própria remoção falhar (ela é
engolida para não trocar o erro que o cliente recebe); e o canhoto do escritório **substituído**
pelo unique `(company, stop_event, kind)`, cuja linha antiga de `stored_objects` e cujo objeto ficam
sem referência (o mesmo vale para a foto substituta do motorista, desde a spec 082).

**O que limita o estrago:** o bucket é privado (`security.md` §7), a chave do objeto só tem
identificadores opacos (`tenants/<empresa>/delivery-proofs/<evento>/<objeto>`) e ninguém serve um
objeto sem linha que o referencie. O custo é armazenamento e retenção de imagem de canhoto (dado
pessoal: assinatura e, às vezes, nome) além do necessário.

**O que falta:** uma varredura periódica (cron) que liste os objetos de `delivery-proofs/` sem linha
viva que os referencie há mais de N horas e os apague, com contagem no log. Até lá, a remoção
depende da limpeza por requisição.

**Fechado parcialmente em 22/09/2026 (spec 161, T17):** para `trip-occurrence-attachments/`, a
rotina `trip.occurrence-attachment.purge` agora cobre o objeto órfão (sem linha em
`trip_document_occurrence_attachments`) — mas só depois que `retention_until` vence (cinco anos), não
logo após a transação desfazer. `delivery-proofs/` continua sem varredura nenhuma.

**Piorado em 30/09/2026 (spec 220, T3.2):** o comprovante ganhou miniatura
(`trip_delivery_proof_thumbnail`), e cada recaptura passa a deixar **dois** objetos órfãos em vez de
um. A miniatura nasce com `retention_until` nulo, igual ao original — decisão tomada com o usuário
para manter a 220 no escopo dela, e não porque exista retenção. Pôr o purpose novo na lista de
`trip.occurrence-attachment.purge` seria pior que não fazer nada: o gateway daquela rotina está
amarrado a `trip_document_occurrence_attachments`, então ela não acharia a linha do comprovante,
trataria a miniatura como órfã e apagaria os bytes dela deixando o original — a inversão exata do
invariante da 161 RF22. Fechar isto exige rotina própria (`trip.delivery-proof.purge`) e, antes
dela, uma decisão de prazo: guardar menos que o CT-e que a foto contesta destrói a prova antes do
fim da discussão.

**Origem:** revisão de código da spec 156 (T15). Registrado em 2026-09-18.

### 2026-09-18 — `GET /trips/field-delivery-settings` sem rate limit (spec 156 T13)

**Onde:** `api-transportada`, `trips/presentation/trip-field-delivery-settings.routes.ts`.

**O que é:** a leitura estreita do interruptor da leitura do canhoto (ADR-0069 §6) não declara
`rateLimit`. É autenticada, exige `trip.report-on-behalf` na empresa do contexto, só lê um booleano
por chave primária e não grava nada nem dispara custo externo — o risco é o mesmo das leituras de
configuração da spec 152 acima (abuso por usuário autenticado), menor por não gravar.

**O que falta:** entrar no mesmo lote de decisão de `scope`/`maxRequests`/`windowSeconds` das rotas da
spec 152. O cliente (T14) pede uma vez por abertura do assistente, com o cache do TanStack Query.

**Origem:** validação do architect sobre a T13 da spec 156 (R8). Registrado em 2026-09-18.

### 2026-09-18 — `GET /trips/:id/field-delivery-documents` sem rate limit (spec 156 T14)

**Onde:** `api-transportada`, `trips/presentation/trip-field-delivery-documents.routes.ts`.

**O que é:** a leitura da chave de acesso das notas da viagem, para o OCR do canhoto casar pela
chave inteira (ADR-0069 §3), não declara `rateLimit`. Mesmo perfil da rota de configuração acima:
autenticada, `trip.report-on-behalf` na empresa do contexto, só leitura (nunca grava), sem custo
externo — o risco é abuso por usuário autenticado, e a resposta é limitada às notas de uma viagem.

**O que falta:** entrar no mesmo lote de decisão de `scope`/`maxRequests`/`windowSeconds` das rotas
da spec 152 e da rota de configuração acima. O cliente (T14) pede uma vez por abertura do
assistente do escritório, com o cache do TanStack Query.

**Origem:** spec 156 T14 (ADR-0069 §2/§3, R8). Registrado em 2026-09-18.

### 2026-09-16 — foto congelada da medida pela câmera quebrava sob a CSP real (T14 item 1, fechado)

**Onde:** `frontend-transportada`, `components/ui/useBoxDimensionScanner.hook.ts` e
`box-dimension-scanner.tsx` (spec 152, medida de caixa pela câmera).

**O que era:** a foto congelada (o retrato usado para marcar os quatro cantos da caixa) era gerada
com `canvas.toDataURL('image/png')` e consumida como `<img src="data:...">`. A CSP real de produção
(`contentSecurityPolicy.service.ts`) tem `img-src 'self' blob: <api>` — sem `data:` — então a imagem
nunca carregava fora de desenvolvimento (onde o servidor de dev não serve CSP nenhuma, e por isso o
defeito não aparecia em nenhum teste até agora).

**Fechado:** trocado para `canvas.toBlob` + `URL.createObjectURL` (já coberto por `blob:` na
diretiva), com a URL de objeto revogada em `returnToLive()` e na limpeza do efeito, ao lado do
`worker.terminate()`. Prova: sonda headless com Chromium real
(`test/design-system/box-dimension-scanner-csp.contract.ts`) aplica a MESMA diretiva que o build
emite e confirma, num navegador de verdade, que um `<img src="data:...">` dispara
`securitypolicyviolation` em `img-src` sob essa política e que um `<img src="blob:...">` carrega sem
nenhuma violação. `content-security-policy.contract.ts` ganhou asserção travando `data:` fora de
`img-src` para sempre.

**Origem:** spec 152, revisão de segurança T14, achado item 1. Fechado em 2026-09-16.

### 2026-09-16 — injeção de fórmula em CSV nos exports que usam dado de XML de terceiro (T14 item 2, fechado)

**Onde:** `frontend-transportada`, `nfe-workspace/shared/cameraMeasurementExport.service.ts`,
`fleet/shared/freightRegionExport.service.ts` e `fleet/shared/vehicleSelectionExport.service.ts`.

**O que era:** `escapeField` só duplicava aspas (RFC 4180), sem neutralizar o gatilho de fórmula do
Excel (`=`, `+`, `-`, `@`, tab, CR no início do campo). `productCode`/`cartonGtin` do export de
medida pela câmera vêm direto do XML da NF-e — dado de terceiro, sem validação de conteúdo — e um
código de produto começando com `=` abriria execução de fórmula (incluindo comando de sistema via
DDE) para quem abrisse o CSV no Excel.

**Fechado:** o escape ganhou prefixo `'` quando o campo casa `/^[=+\-@\t\r]/u`, extraído para
`modules/shared/csv.service.ts` (`escapeCsvField`) e reusado pelos três exports — segunda
implementação do mesmo escape não diverge mais em silêncio. Prova:
`test/shared/csv.contract.ts` (o helper) e um caso vermelho-para-verde em
`test/nfe-workspace/camera-measurement-validation.contract.ts` com `productCode` malicioso.

**Origem:** spec 152, revisão de segurança T14, achado item 2. Fechado em 2026-09-16.

### 2026-09-15 — texto livre do modelo de e-mail pode carregar URL (M1, revisão final da Fase 4)

**Onde:** `api-transportada`/`frontend-transportada`, `contractor-mail-templates` (spec 150, RF13/RF14).

**O que é:** `intro`, `closing`, `itemText` e `subject` são texto livre — quem tem `settings.manage`
pode cadastrar um modelo com uma URL dentro (legítima ou não). O e-mail sai como transacional da
transportadora, então um link malicioso ali tem a credibilidade do remetente de verdade; nada na
rota `POST`/`PATCH /contractor-mail-templates` detecta ou avisa sobre URL no texto, e não há trilha
de quem editou o quê (o mesmo buraco do M2, agora aplicado à edição de modelo, não só ao envio).

**O que falta:** duas frentes, as duas **pendentes antes de produção**: (1) a auditoria de edição de
modelo — quem mudou o texto e quando — que o M2 já cobre para o resto do fluxo; (2) um aviso na tela
(e, opcionalmente, na fronteira HTTP) quando o texto salvo contém uma URL, para quem revisa o modelo
decidir se ela é esperada. RF12 (escapar toda variável interpolada) já protege contra injeção de
HTML/script — este achado é sobre **conteúdo intencionalmente digitado**, que RF12 não cobre.

**Origem:** spec 150, revisão de segurança final da Fase 4. Decidido pelo usuário em 2026-09-15.

### 2026-09-15 — teto do limitador de e-mail é por usuário, não por empresa (L1)

**Onde:** `api-transportada`, `POST /address-correction-requests/mail` e
`POST /contractor-mail-settings/test-email` (mesmo par do M1 fechado abaixo).

**O que é:** a janela do Postgres (`rate_limit_windows`) tem chave `scope:companyId:userId` — o teto
é por usuário dentro da empresa, não agregado por `companyId`. N operadores da mesma transportadora
multiplicam o volume total em N × teto/h.

**Por que fica assim:** decisão consciente, não lacuna esquecida — a distribuição é **instalação
dedicada por transportadora** (ADR-0021): não existe o cenário de uma empresa hostil compartilhando
banco com outra para inflar custo alheio, e o teto por usuário já limita o dano de uma única
credencial comprometida ou de um operador em loop. Um teto agregado por empresa é reavaliado se o
produto deixar de ser instalação dedicada.

**Origem:** spec 150, RF18, revisão de segurança final da Fase 4. Decidido pelo usuário em 2026-09-15.

### 2026-09-15 — rotas anônimas seguem só com limitador em memória, por processo (L4)

**Onde:** `api-transportada`, todas as rotas sem autenticação: `POST`/`.../confirm
/password-resets`, `POST /public/aggregate-application-attachments`, o webhook do WhatsApp, o
inbound do Resend (`contractor-mail`), o CEP/geocodificação públicos.

**O que é:** o limitador com estado compartilhado (`rate_limit_windows`, Postgres) só cobre as duas
rotas de e-mail autenticadas da spec 150 (M1, fechado); toda rota anônima continua só com o
limitador em memória do processo — sob múltiplas réplicas, o teto real é `N réplicas × teto/janela`,
não o teto declarado. `POST /password-resets` já tem uma marcação própria (`api-transportada/CLAUDE.md`,
"⚠️ Sem rate limit") por ser a rota que mais se presta a enumeração/abuso sem credencial nenhuma — é
a **candidata natural** a migrar para o limitador com estado compartilhado primeiro, pelo mesmo
desenho de `DrizzleRateLimiterRepository`/`rate_limit_windows` que a spec 150 já construiu.

**O que falta:** decidir se/quando estender o limitador com estado compartilhado às rotas anônimas,
começando por `password-resets`. Fora do escopo desta spec.

**Origem:** spec 150, RF18, revisão de segurança final da Fase 4 (achado geral já citado no M1
fechado, registrado aqui com identidade própria). Decidido pelo usuário em 2026-09-15.

### 2026-09-15 — trilha de auditoria do envio de e-mail e do CRUD de contatos da contratante (M2)

**Onde:** `api-transportada`, módulos `contractor-mail` e `address-correction` (spec 150, Fase 4).

**O que é:** nenhuma ação deste fluxo grava linha em `audit_logs`: nem o envio do pedido de correção
(`POST /address-correction-requests/mail`), nem criar/editar/(des)ativar um contato de e-mail da
contratante (`POST`/`PATCH /contractors/:id/contacts`, T301), nem o CRUD de modelos de e-mail
(`POST`/`PATCH /contractor-mail-templates`, T402/T403). O §10 do baseline pede trilha para "ação
sensível" — envio dispara e-mail em nome da transportadora para um terceiro, e o contato decide quem
recebe esse e-mail; os dois qualificam. É o M2 da revisão de segurança da Fase 4 desta spec.

**O que já existe, e não é trilha de auditoria:** `contractor_mail_messages` grava o que foi enviado
(`thread_id`, destinatários, `template_id`); `contractor_contacts` e `contractor_mail_templates` têm
`created_at`/`updated_at` (`actor_user_id` só existe nos modelos e na configuração, não no contato);
o log estrutural de cada requisição carrega `correlationId`, sem PII. Responder "quem cadastrou este
contato" ou "quem mandou este e-mail" hoje exige cruzar a tabela de negócio com o log de requisição —
o mesmo problema já registrado no achado de `audit_logs` sem IP, logo abaixo.

**O que falta:** decidir e implementar a trilha (RF19). Decisão do usuário nesta rodada: fica fora da
Fase 4, pendente **antes de produção**.

**Origem:** spec 150, RF19, revisão de segurança da Fase 4. Decidido pelo usuário em 2026-09-15.

### 2026-09-15 — CPF/CNPJ ainda viaja na URL de `GET /contractors/by-tax-id/:taxId` (B3, fechado só no fluxo novo)

**Onde:** `api-transportada`, `delivery-clients/presentation/contractor.routes.ts`.

**O que é:** a revisão de segurança da Fase 4 achou o CPF/CNPJ do emitente viajando no **caminho** da
URL do fluxo de correção de endereço — o mesmo problema do §8 do baseline (CEP/coordenada em query
string), agora com documento de pessoa/empresa, que fica gravado em log de proxy e de CDN.

**Fechado para o fluxo novo:** `POST /address-correction-requests/recipients`, body
`{ contractorTaxId }`, substitui as duas chamadas antigas (`GET /contractors/by-tax-id/:taxId` +
`GET /contractors/:id/contacts`) por uma só, com o documento no **corpo**
(`find-address-correction-recipients.use-case.ts`; frontend em `findAddressCorrectionRecipients`,
`nfeWorkspaceClient.service.ts`). Prova: o teste do client confere que `request.url` nunca contém o
CNPJ.

**Continua aberto:** `GET /contractors/by-tax-id/:taxId` (`fleet.read`) não foi removida — outros
consumidores do produto ainda a chamam, por exemplo a resolução de `contractorId` a partir do
relatório de endereços no `nfe-workspace` (`docs/ai-context/frontend-transportada.md` § "Clientes a
atualizar"). Migrar esses consumidores para mandar o documento no corpo, em vez do caminho, é
trabalho fora do escopo desta spec e fica pendente.

**Origem:** spec 150, revisão de segurança da Fase 4, correção pós-revisão final (item 10 do
`evidence.md`). B3.

### 2026-09-15 — CSP: `frame-src` deixa de ser `'none'` para a prévia do modelo de e-mail (spec 150 T403)

**Onde:** `frontend-transportada`, `shared/contentSecurityPolicy.service.ts`.

**O que é:** `frame-src` era `'none'` desde a ADR-0037 — nenhum `iframe` existia no bundle. A prévia
de modelo de e-mail (T402/T403) precisa renderizar HTML de terceiro (o texto que o operador digitou,
já escapado no servidor) sem `dangerouslySetInnerHTML`; a escolha foi um
`<iframe sandbox="" srcDoc={html}>`, sem `allow-scripts`, e isso exige abrir `frame-src` para pelo
menos a própria origem.

**O limite:** `frame-src 'self'`, nunca liberado (`'none'` solto) nem `*`. `about:srcdoc` de um
`iframe` `sandbox` é resolvido contra a origem do documento que o criou, então `'self'` já basta —
nenhum `iframe` de terceiro passa a ser aceito, e sem `allow-scripts` o conteúdo do sandbox não
executa script. `frame-ancestors` e `object-src` continuam `'none'`: a própria app segue impossível
de embutir em terceiro.

**O que falta:** nada em aberto. `test/shared/content-security-policy.contract.ts` cobra os dois
sentidos — falha se `frame-src` voltar a `'none'` (quebraria a prévia) e falha se deixar de ser
`'self'` ou virar algo mais permissivo.

**Origem:** spec 150, T403.

### 2026-09-13 — `audit_logs` não guarda IP

**Onde:** `audit_logs` (todo o produto, não só `contractor-mail`) — sem coluna de endereço de
origem.

**O que é:** o §10 do baseline (`security.md`) pede que ação sensível grave "ator, alvo, IP e
timestamp". A trilha grava os três primeiros e o quarto, mas nunca o IP de quem fez a chamada — nem
aqui, nem em nenhuma outra tabela de auditoria do repositório. O IP só se recupera **cruzando** o
`correlationId` da linha de auditoria com o log de acesso da requisição (que carrega
`resolveClientIp`, via `http/client-ip.service.ts`), e isso exige acesso aos dois sistemas ao mesmo
tempo — não é uma consulta, é uma investigação.

**O que limita o estrago:** o cruzamento é possível hoje — `correlationId` está em toda linha de
`audit_logs` e em todo log de requisição, então nada foi perdido, só não fica pronto numa coluna só.

**O que falta:** decidir, por escrito, se vale a pena desnormalizar o IP para dentro de
`audit_logs` (replicando o que `resolveClientIp` já resolve por requisição) ou se o cruzamento por
`correlationId` é aceitável como política permanente do produto. Achado válido para o produto
inteiro, não só para `contractor_mail_settings` — registrado aqui porque foi a revisão da T008
(spec 143) que o notou, ao conferir a auditoria de `saveSettings`.

**Origem:** spec 143, revisão da T008.

### 2026-09-13 — webhook de e-mail recebido: anônimo, assinado, e o corpo dele decide dinheiro

**Onde:** `POST /public/inbound-emails/{webhookId}` (`api-transportada`, módulo `contractor-mail`,
spec 143). É a **terceira** superfície anônima do produto, depois do postback da NFS-e e do lote de
taxas da ADR-0048, e a primeira **assinada**.

**O que é:** o Resend assina o webhook por Svix (HMAC-SHA256 sobre `svix-id.svix-timestamp.corpo`),
então o §3 do baseline é cumprido, ao contrário do postback da NFS-e. O risco que sobra é de outra
natureza: **o que chega por aqui decide dinheiro**, porque uma resposta `APROVADO` aprova uma taxa
(ADR-0063).

**O que limita o estrago:**

- A assinatura é conferida contra o segredo **daquela empresa**, com `timingSafeEqual` e janela de
  5 minutos, e o `email_id` repetido converge sem gravar de novo (por empresa —
  `unique(company_id, provider_email_id)`; o `svix-id` não é guardado, porque um replay assinado
  repete o corpo e, portanto, o `email_id` — ver a correção pós-revisão da T010 no RF11 do
  `spec.md`).
- O corpo do webhook não é fonte de nada: remetente, conteúdo e MIME vêm da API do Resend, com a
  chave.
- A decisão exige DKIM alinhado ao `From`, **verificado por nós** sobre o MIME bruto. Forjar a
  resposta de uma contratante exige a chave privada DKIM do domínio dela.
- O tenant sai do token da conversa e **precisa** coincidir com o do `webhookId`.
- Remetente fora da lista da contratante, ou sem `can_decide`, nunca decide.
- Correção pós-revisão da T010 (2026-09-13): a rota **tem** limitador agora
  (`public-inbound-email.routes.ts`, no molde de `public-cnpj-info.routes.ts`), e a ordem de
  checagem dentro do caso de uso barateia a rejeição — cabeçalhos `svix-*` ausentes/malformados e
  timestamp fora da janela nunca chegam a consultar o banco (`lookupSettings`) nem a abrir o
  segredo, então um `POST` em rajada sem assinatura de verdade nem toca o repositório.

**O que falta:** nada específico desta rota — ela deixou de ser o "buraco" citado antes. Os demais
achados abaixo (recuperação de senha, definição de senha por admin) continuam sem limitador.

**Origem:** spec 143, T002. Atualizado na revisão da T010.

### 2026-09-13 — a chave do Resend que lê recebidos alcança a caixa inteira da conta

**Onde:** `contractor_mail_settings.secret_envelope` (`api-transportada` e `worker-transportada`).

**O que é:** para buscar o conteúdo e o MIME bruto de uma resposta, o worker usa uma chave de API do
Resend capaz de ler e-mails recebidos. Essa chave lê **todo** e-mail recebido pela conta, não só os
das contratantes, e também envia em nome do domínio. Vazada, ela serve para ler a correspondência e
para mandar e-mail que passa no DKIM da transportadora.

**O que limita o estrago:** selada em envelope A256GCM com AAD por empresa, no padrão da credencial
da Nota RP; nunca volta na resposta da API, nunca entra em log, e é aberta só no gateway, uma vez
por operação.

**O que falta:** usar uma chave **só para este fim**, separada da que o `SMTP_URL` já usa, e o
escopo mínimo que o Resend permitir (a T007 confirma qual é). Rotação fica com o administrador, pela
própria página.

**Origem:** spec 143, T002.

### 2026-09-13 — respostas das contratantes guardadas sem prazo de descarte

**Onde:** `contractor_mail_messages.body_text` e o original bruto no bucket privado (`raw_object_id`).

**O que é:** a resposta de uma contratante é dado pessoal (nome, e-mail e o que ela escreve), e fica
guardada **sem expirar**, porque é o comprovante de uma decisão financeira: é ela que prova "o
cliente aprovou". O mesmo raciocínio do rascunho da spec 070.

**O que limita o estrago:** o corpo nunca entra em log (há contrato por texto de fonte), o bucket é
privado, e as mensagens são filtradas por `company_id`.

`contractor_mail_messages.body_html` (spec 150 T302, só em mensagens de saída, teto de 512 KiB) tem
o mesmo tratamento de `body_text`: fora de log, filtrado por `company_id`, e com a mesma retenção
ainda por decidir.

**O que falta:** decidir a retenção. Uma saída possível é descartar o corpo das mensagens que **não**
decidiram nada depois de um prazo e manter só as que decidiram.

**Origem:** spec 143, T002.

### 2026-09-12 — a liquidação por procuração: quatro baixos que a revisão da Fase 3 liberou com ressalva

**Onde:** `api-transportada`/`worker-transportada`, `whatsapp-commands`/`whatsapp-command-settlement`
(spec 144, ADR-0064). `security-reviewer` revisou `93fa655b..76879561` em 2026-09-12: **LIBERA COM
CORREÇÕES**, 0 crítico, 0 alto, 2 médios (M1 e M2, fechados pela T014b — `795cb137`) e 4 baixos. Os
quatro baixos ficam aqui, como a task pediu.

- **B1 — a retomada de pedidos em `confirming` não tem reivindicação atômica no banco.** Só a linha
  de `job_executions` serializa, e isso vale **só** para o worker: uma chamada paralela pela rota
  `POST /whatsapp-command-requests/:id/settlement` não tem a mesma trava. Duas chamadas concorrentes
  sobre o mesmo pedido parado se apoiam só nas chaves de idempotência da emissão
  (`confirm-document-selection.use-case.ts:144-160`) para não duplicar lote ou nota — o que já limita
  o estrago, mas não é reivindicação exclusiva por construção.
- **B3 — as consultas do worker filtram por `batchItemId` e aplicam a empresa depois, em memória.**
  `drizzle-settlement-candidate.repository.ts:174-191` lê `cte_issuance_attempts`/
  `cte_fiscal_documents` sem `company_id` na cláusula SQL, e confere o tenant no código depois de ler.
  O resultado está certo — provado por contrato de tenant —, mas não é filtro por construção como o
  resto do repositório.
- **B4 — o digest da prévia não cobre o ambiente fiscal nem o certificado.** Uma retomada depois de
  15 minutos (`issuance-preview-digest.policy.ts:40-65`) emite pelo **perfil atual**, enquanto a
  fatura agrupa pelo **tomador congelado** na prévia — se o perfil de emissão mudar de certificado ou
  de ambiente fiscal entre a confirmação e a retomada, a emissão segue o novo perfil e a fatura pode
  discordar de qual documento ela está cobrando.
- **B2 — fechado pela T014b.** O `resolveActor` da liquidação aceitava papel de serviço como "quem
  confirmou"; hoje `resolveHumanActor` recusa `SERVICE_COMPANY_ROLES` nos dois caminhos (revalidação
  e retomada). Ver "Fechados" abaixo.

**Mitigação em vigor:** a procuração revalida `billing.create` do ator antes de faturar (ADR-0064); a
digital de idempotência de cada passo (lote, emissão, nota, fatura) impede duplicar mesmo sob corrida;
nenhum dos quatro é explorável hoje sem já ter passado pela confirmação de um pedido real.

**Desfecho pendente:** reivindicação atômica da rota de liquidação (B1); filtro de tenant por
construção no repositório de candidatos do worker (B3); o digest cobrir versão do perfil de emissão,
não só dos perfis de CT-e/NFS-e (B4).

**Registrado também (spec 144 T014b):** `mdfe.auto-issue` era **concedível a pessoa** por grupo ou
concessão avulsa antes desta spec — o mesmo furo que a revisão achou em `whatsapp.settle` (M1) já
existia nele, e não tinha sido notado porque nenhum papel humano dependia dele. A T014b fechou os
dois juntos: `SERVICE_ONLY_PERMISSIONS` em `authorization.policy.ts` tira as duas permissões de
`isGrantablePermission`, e `resolveCompanyPermissions` ignora qualquer linha gravada com elas.

### 2026-09-11 — o webhook público do WhatsApp passa a disparar ação de negócio

**Onde:** `api-transportada`, `whatsapp-commands` (spec 144, Fases 2–4: FlowActions do motorista, do
operador e da emissão por seleção).

**O que é:** até a spec 062 o webhook do WhatsApp só gravava mensagem na inbox. A partir desta spec
uma mensagem recebida pode **separar nota, despachar viagem, registrar entrega, emitir CT-e/NFS-e e
faturar** — o mesmo webhook público (`X-Hub-Signature-256`, ADR-0051) agora aciona efeito real, sem
nenhum humano abrir o painel.

- **Teto por número: 30 mensagens em 10 minutos, limitador em memória por processo.** Com N réplicas
  da API o teto real é `30 × N`, e um `restart` zera o contador — o mesmo M4 já registrado abaixo (a
  chave hoje é `phone_key`, sem o nono dígito, então as duas grafias da Meta não dobram o teto dentro
  de um processo, mas entre processos o problema é o mesmo dos outros limitadores desta API).
- **Resposta neutra.** As quatro recusas de `resolveWhatsAppActor` (D1/ADR-0063) e as de verificação de
  telefone chegam à conversa como a mesma frase, no máximo uma vez a cada 24 h por número — quem não
  é dono do número não aprende nada por tentativa.
- **O achado de rate limit global continua aberto.** Esta API não tem limitador de infraestrutura em
  lugar nenhum (rotas de senha, CEP, candidatura de agregado, e agora o webhook que aciona negócio) —
  não é um problema novo desta spec, é o mesmo de sempre com uma superfície de acionamento maior:
  antes o pior caso de um webhook sem teto era inflar a inbox; hoje é inflar `cte_batches` e
  `nfse_service_invoices`.
- **`toMetaRecipient` ainda envia sem o `55`.** Achado da Fase 1 (validação do architect, 2026-09-11):
  `worker-transportada/src/whatsapp/infrastructure/whatsapp-code-sender.gateway.ts:100-102` só tira
  dígitos não numéricos do telefone (`phone.replaceAll(/[^0-9]/gu, '')`), sem passar por
  `toWhatsAppPhone` (a canonicalização da spec 144 que garante o prefixo `55`). Conferido em
  2026-09-13 contra o HEAD desta branch: **ainda não corrigido**. O convite por WhatsApp da spec 062
  T005 continua saindo sem código de país quando o contato foi digitado sem ele.

**Mitigação em vigor:** toda FlowAction de negócio passa por `withAuthorizedActor`, que re-resolve o
ator a cada chamada e confere a permissão real da membership (nunca confia no que a sessão gravou);
nada de ator, PII ou permissão entra no `context` persistido da sessão; o menu raiz é filtrado por
permissão antes de ser oferecido (`whatsapp-root-menu.policy.ts`); o despachante nunca deixa erro de
infraestrutura ou de domínio propagar ao webhook (`whatsapp.command.failed`, sempre `handled`) — um
500 ali desativaria o webhook de todas as empresas na Meta.

**Desfecho pendente:** limitador com estado compartilhado, a mesma decisão já pendente para as rotas
anônimas de senha e do portal do contratante; corrigir `toMetaRecipient` para usar `toWhatsAppPhone`.

### 2026-09-11 — o bot do WhatsApp: tetos por processo, código na inbox e o Keycloak desativado

**Onde:** `api-transportada`, `whatsapp-commands` (spec 144, revisão de segurança antecipada; as
correções de código são a T005b).

**O que é:** três resíduos que a T005b registra em vez de corrigir.

- **M4 — os tetos vivem em memória, por processo.** O teto de mensagens por número (30 em 10 min),
  a resposta neutra (uma por número a cada 24 h) e o de pedidos de código (5 por usuário em 10 min)
  são `createRateLimiter`, sem estado compartilhado. Com N réplicas o teto de mensagens vira 30×N e
  a resposta neutra vira N por 24 h; restart zera tudo. A chave passou a ser a `phone_key` (sem o
  nono dígito) — as duas grafias da Meta não dobram mais o teto dentro de um processo.
- **B1 — o código de verificação fica em texto** no log de mensagens do
  `@adatechnology/meta-whatsapp-module` e na inbox, porque a mensagem que o traz é uma mensagem como
  outra qualquer. Ele é de uso único, vale dez minutos e só verifica vindo do `from` assinado; o
  risco é quem lê a inbox ver um código já gasto ou prestes a vencer.
- **B6 — usuário desativado direto no Keycloak segue ativo pelo bot** até o vínculo vencer (90
  dias): o contexto do canal é montado pela membership no nosso banco, sem token, e o provedor não é
  consultado. Suspender pelo produto desfaz o vínculo (com trilha, desde a T005b); desativar só no
  console do Keycloak, não.

**Mitigação em vigor:** número verificado é credencial só de gente — service account, plataforma e
contexto de canal são recusados na rota e no resolve (T005b A1); a política de membership não sobe
fora de `/me/` (M2); o vínculo vencido libera o número (M1).

**Desfecho pendente:** limitador com estado compartilhado (a mesma decisão das rotas anônimas de
senha e do portal); pedir ao pacote que não persista o corpo da mensagem que é só o código; e
consultar o `enabled` do provedor, ou sincronizá-lo, antes de aceitar o número.

### 2026-08-31 — a foto de perfil ganha endereço público, sem login e sem trilha

O atributo `picture` do realm passa a guardar `\${API}/public/company-users/{token}/picture`, uma
rota **anônima**. É o que permite a um consumidor do provedor exibir a foto: a rota autenticada não
servia a ninguém do lado de lá, porque `<img src>` não manda `Authorization`.

O que isso expõe, e é decisão consciente:

- **Quem tiver o link vê o rosto da pessoa sem se identificar.** O token é a credencial inteira: 32
  bytes de aleatório em base64url, imprevisível por varredura, mas um link que vaze num print, num
  e-mail ou no log de um proxy vale enquanto a foto não mudar.
- **A leitura não deixa trilha.** A rota autenticada registra quem pediu; esta não tem quem registrar.
- **A revogação é a troca da foto.** O token gira a cada gravação, e o endereço anterior passa a
  responder 404. Não há outra forma de revogar um endereço sem login.
- Isto **contraria o `security.md` §7** desta base, que reserva URL pública para asset comprovadamente
  não sensível (logo, ícone). Rosto não é ícone, e a exceção é deliberada.
- `cache-control: no-store` mesmo sendo público: com o token girando, cache intermediário serviria a
  imagem antiga de um endereço que já deixou de valer.

A alternativa avaliada e descartada foi guardar a imagem inteira no atributo (`data:` URI): ela não
amplia exposição, mas põe centenas de kilobytes por pessoa na tabela de atributos do Keycloak — e
não resolve o caso de quem precisa **exibir** a foto fora do nosso sistema.

### 2026-08-31 — telefone e foto passam a viver no realm, ao lado do documento

O provedor passa a guardar a identificação completa da pessoa: além do `tax_id` que já estava em
claro, entram `phone` e `picture`. A foto vai como `data:` URI — o conteúdo, não um endereço: a URL
anterior apontava para a nossa rota autenticada, e nenhum consumidor do lado de lá conseguia buscá-la
(`<img src>` não manda `Authorization`), então o atributo existia sem servir para nada.

O que muda em exposição, e é decisão consciente:

- **Telefone em claro no realm.** Havia um contrato dizendo que o contato do convite não vazava para
  os atributos; ele foi reescrito. Quando o canal do convite é telefone, contato e telefone são o
  mesmo valor por construção — não há como guardar um e não o outro.
- **A foto passou a ser endereço público**, não conteúdo no atributo — ver a entrada seguinte, do
  mesmo dia, que substitui esta decisão poucas horas depois.
- **Nenhum dos três tem mapper de claim**, e isso é o que impede o pior: só `company_id` entra no
  token. Mapear `picture` poria centenas de kilobytes dentro de cada token emitido.
- **A senha continua fora**, e isso não se negocia — há contrato cobrando.

Um defeito que veio junto e foi corrigido: `updateAttributes` do Admin API **substitui o conjunto
inteiro**, e a edição de perfil mandava só `company_id` + `tax_id`. Gravar o CPF apagava a foto do
provedor. Era invisível enquanto ninguém lia o atributo; com a imagem morando lá, seria perda de
dado. Toda edição passa a escrever a ficha completa.

### 2026-08-31 — administrador define senha definitiva de outro usuário, sem limitador

`PUT /company-users/:id/password` (`users.manage`, escopo `company`) grava a senha do usuário no
Keycloak. O vínculo com a empresa do token é conferido antes de a rota tocar no provedor, o piso é
de 12 caracteres, a senha não passa pelo banco desta aplicação e a resposta é 204 sem eco do corpo.
A trilha (`company-user.password.set`) guarda ator, alvo e correlação, nunca o valor.

O que fica em aberto, e é decisão registrada e não esquecimento:

- **Sem rate limit**, como toda esta API — não existe limitador aqui. Uma conta com `users.manage`
  comprometida pode reescrever senha de todo mundo da empresa dela sem atrito nenhum.
- **A senha definitiva passa pela mão do administrador.** O caminho preferido continua sendo o link
  de redefinição, oferecido lado a lado no mesmo painel, e a opção temporária existe para forçar a
  troca no primeiro acesso. A senha definitiva ficou porque instalação com e-mail quebrado é caso
  real desta base, e sem ela a única saída era o provedor.
- **Não há notificação ao dono da conta** quando um terceiro troca a senha dela. Quem só olha a
  trilha descobre depois; quem não olha, não descobre.

### 2026-08-27 — o portal do contratante não tem limite de requisição, como o resto da API

**Onde:** `api-transportada`, módulo `contractor-portal` (`GET /client/me/deliveries`).

**O que é:** a rota exige sessão autenticada e recorta pelo vínculo da conta — não há enumeração de
documento a fazer, porque o documento nunca chega do cliente. O que fica em aberto é o mesmo buraco
já registrado para as rotas de recuperação de senha: **não existe limitador nesta API**, e agora há
uma conta legítima na mão de alguém de fora da transportadora.

**Risco:** um contratante (ou credencial dele, vazada) pode varrer a rota sem teto. O que ele lê é o
que já é dele — o custo é de disponibilidade, não de confidencialidade.

**Mitigação em vigor:** o recorte é por vínculo, com `company_id` nas duas chaves estrangeiras; o
payload é lista fechada, sem id interno; e o teto de leitura é cem linhas por chamada.

**Desfecho pendente:** limitador por usuário autenticado, junto com o das rotas anônimas de senha —
é uma decisão só, e é infraestrutura, não regra de domínio.

### 2026-09-02 — a leitura do anexo grava CPF e CNH em texto puro, e sem prazo de descarte

**Onde:** `api-transportada`/`worker-transportada`, coluna
`aggregate_application_attachments.extracted_fields` (jsonb).

**O que é:** a spec 071 ampliou o que o servidor lê do anexo da candidatura, e tudo que ele lê é
gravado nessa coluna **inteiro, como veio**. Antes só o CCMEI era lido, e dele saíam razão social,
CNPJ, endereço e o nome do empresário. Agora saem também:

- do **CRLV**: `ownerTaxId` — o **CPF do proprietário do veículo** — e `ownerName`;
- da **CNH**, por OCR: `licenseNumber` (o número de registro), `licenseCategory` e `name`.

O `licenseNumber` é exatamente o campo que a ADR-0039 decidiu cifrar em `fleet_drivers`, e o
argumento que tornava aquela mudança barata — "não há leitor" — não vale aqui: esta coluna existe
para ser lida, é o que o operador confere na fila de revisão.

⚠️ E ela **não tem prazo de descarte**. A tabela nasceu sem `expires_at` por decisão de 2026-08-27,
registrada no próprio schema, porque o rascunho é o comprovante do que o candidato digitou. A
consequência que aquela decisão já antecipava — "PII sem prazo de descarte torna a ADR-0039 mais
urgente, não menos" — cresceu com a 071: agora é PII de quem **não foi aprovado** e talvez nunca
seja, guardada sem data para sair.

**Risco:** dump de banco ou backup vazado expõe CPF, número de CNH e nome de todo mundo que se
candidatou — inclusive de terceiros que nunca se candidataram, porque o proprietário do veículo do
CRLV frequentemente **não é** o candidato (é o caso normal do agregado que roda com veículo de
outra pessoa, e a própria spec 071 o trata como esperado). Essas pessoas não têm relação com a
transportadora e não consentiram com nada.

Este é o **terceiro** lugar do mesmo banco com CPF em claro, ao lado de `fleet_drivers.tax_id` e
`identity_user_profiles.tax_id` (achados de 2026-08-20 e 2026-08-26).

**Mitigação em vigor:** a coluna só é lida por rota autenticada com `fleet.manage` e escopo de
empresa; a leitura nunca volta para o formulário de quem se candidatou; o bucket é privado e o
backup é cifrado antes de subir, com a chave fora dele. Nada disso protege contra dump do banco.

**Resolvido em parte, em 02/09/2026 — a retenção do anexo revisado.** A decisão da revisão passou a
**descartar a leitura**: `extracted_fields` vai a `null` no **mesmo `UPDATE`** que grava
`status`/`reviewed_by`/`reviewed_at` (`drizzle-aggregate-application-attachment-review.repository.ts`).
Em duas escritas, uma falha no meio deixaria a PII para trás justamente no caminho de erro, que é o
menos observado. Nada se perde: o arquivo original continua no bucket, e a rota de download continua
servindo-o; o que sai é a **cópia** do que o documento dizia, depois que ela já cumpriu a função de
sustentar a conferência.

A tela ganhou um terceiro estado junto, porque "não consegui ler" e "descartei depois de revisar"
chegam as duas como `null` — chamá-las pelo mesmo nome faria o painel dizer que falhou em ler um
documento que leu, e mandaria o operador abrir o arquivo à toa.

Prova em `test/integration/aggregate-application-attachment-link.integration.ts`, contra Postgres de
verdade, nos dois desfechos da revisão.

**Desfecho pendente:** duas decisões, e elas são independentes.

1. **Cifra:** entra junto com a decisão já pendente de `fleet_drivers` + `identity_user_profiles` —
   resolver um lugar de três não fecha nada, e são três. **Não mexida.**
2. **Retenção do que nunca foi revisado:** o descarte acima só alcança o anexo que **passou pela
   revisão**. O rascunho abandonado — quem anexou e não enviou a candidatura, ou candidatura que
   ninguém abriu — continua sem prazo, e é o volume que só cresce. Fechar isso é dar prazo ao
   rascunho, e prazo exige job agendado: é trabalho com spec própria, não uma linha a mais.

⚠️ O mesmo padrão existe em `aggregate_documents.extracted_fields` (o documento do agregado já
cadastrado, spec 046), que também guarda a saída de `extractCnhFields`. Não foi tocado aqui: aquele
registro é da ficha aprovada e tem outro ciclo de vida, mas herda a mesma pergunta de cifra.

**Dono:** a definir.

### 2026-08-26 — CPF do usuário fica em texto puro em `identity_user_profiles`

**Onde:** `api-transportada`, módulo `identity` (coluna `identity_user_profiles.tax_id`).

**O que é:** o `security.md §5` pede campo sensível em repouso — CPF entre eles — cifrado com
chave de aplicação. A coluna nova nasceu em texto puro, deliberadamente, porque o mesmo dado já
está assim em `fleet_drivers.tax_id`, com `check` de formato e unique por empresa. Cifrar só de um
lado teria dois custos concretos: a unicidade deixaria de ser verificável pelo banco (texto cifrado
com IV aleatório não colide mesmo quando o CPF é igual), e o casamento entre o convite e a ficha de
frota — que é a razão da coluna existir — passaria a exigir decifrar a tabela inteira a cada
convite. Também criaria um terceiro padrão de armazenamento para o mesmo documento no mesmo banco.

**Risco:** dump de banco ou backup vazado expõe CPF de todo usuário e de todo motorista. A
exposição não aumentou com esta coluna — `fleet_drivers` já a tinha —, mas o alcance cresceu:
agora pega também quem não é motorista.

**Mitigação em vigor:** a API nunca devolve o CPF por extenso; a listagem e a resposta do convite
saem mascaradas (`***09`), como o contato. Backup é cifrado antes de subir ao bucket, com a chave
fora dele.

**Desfecho pendente:** decidir de uma vez, para `fleet_drivers` e `identity_user_profiles` juntos,
entre (a) cifra determinística com chave de aplicação, que preserva unicidade e igualdade, ou (b)
aceitar o texto puro e registrar a exceção. Resolver só um dos dois lados não fecha nada.

**Dono:** a definir.

### 2026-08-25 — `POST /public/aggregate-applications` é anônima e sem limitador dedicado

**Onde:** `api-transportada`, módulo `fleet` (spec 053, T007).

**O que é:** a rota aceita candidatura de agregado sem autenticação, e a resposta é `202`
invariável de propósito — documento novo, reenvio ou documento já motorista respondem igual,
para não existir sonda de "este documento já existe". Isso fecha o oráculo de enumeração, mas não
substitui um limitador: sem teto, a rota é um canal de escrita (uma linha por chamada) acionável
por qualquer um. O mesmo item já registrado para recuperação de senha e para a landing pública
continua em aberto — falta o limitador de borda, mais duro aqui por escrever no banco a cada
chamada em vez de só ler.

**O que já limita o estrago:** o `CHECK` de documento (T005) recusa entrada fora do formato de
CPF/CNPJ antes de gravar, e o unique parcial por `(company_id, tax_id) where status = 'pending'`
faz reenvio update em vez de inserir linha nova — flood do mesmo documento não cresce a tabela.

**Origem:** spec 053, T007.

### 2026-08-25 — `GET /public/landing-settings` é anônima e sem limitador dedicado

**Onde:** `api-transportada`, módulo `landing` (spec 053, T004).

**O que é:** a rota responde sem autenticação e sem chave de tenant no path — ela sempre lê a
empresa provisionada da instalação (`PROVISION_COMPANY_ID`). Não há PII na resposta (marca,
contatos institucionais já públicos, endereço das unidades) e o corpo é idêntico para qualquer
chamador, então não é oráculo de nada. O que falta é o mesmo item já registrado abaixo para
recuperação de senha: um limitador de borda — aqui o risco é menor (raspagem de conteúdo público),
mas a rota soma à lista de anônimas sem teto.

**Origem:** spec 053, T004.

### 2026-08-26 — o worker passa a ter identidade de máquina, e ela alcança todas as empresas

**Onde:** `api-transportada`, caminho de autenticação; `worker-transportada`, credencial de cliente.

**O que é:** o worker vira um cliente do Keycloak com service account (ADR-0047), para acionar a
emissão automática de MDF-e que a spec 065 decidiu. Ele é reconhecido por papel em
`realm_access.roles`, pela mesma porta em que `platform-admin` já é.

**O que muda em risco, e é o motivo desta entrada:** o `§2` acima manda derivar o tenant do contexto
autenticado e nunca de campo livre do cliente. Um token de gente carrega `company_id` e fica **preso a
uma empresa**; um service account **não pode** — o worker processa CT-e de todas elas. Então a empresa
chega no pedido e continua sendo **validada contra a membership real do usuário do serviço**: a
autorização é idêntica à de gente, o que muda é o transporte.

O preço é concreto: **o token do serviço é cross-tenant**. Vazado, ele alcança toda empresa onde a
membership sintética existir — enquanto um token de gente alcança uma.

**As três guardas, e nenhuma é opcional:**

1. **Escopo de uma rota.** O serviço não recebe `mdfe.manage`, que também descarta manifesto: recebe
   uma permissão criada para isto, e o papel dele concede só ela.
2. **Segredo rotacionável**, em variável validada no boot, e a troca vale a partir do próximo token —
   rotacionar não pode exigir janela de emissão parada.
3. **Trilha com a identidade do serviço**, nunca "o sistema": é a linha que responde por que aquele
   manifesto saiu.

**O que falta:** **tudo.** Nesta data existe só a decisão registrada — o caminho de autenticação, o
papel, a permissão e a credencial do worker **não foram implementados**. Enquanto não forem, o MDF-e
automático só sai se alguém chamar a rota na mão, e o painel de prontidão é quem avisa que dá.

**Origem:** spec 065, ADR-0047.

### 2026-08-26 — a posição passa a ser permitida à própria origem, e a coordenada tem prazo

**Onde:** `frontend-transportada`, `server.ts` (mapa `SECURITY_HEADERS`); `api-transportada`,
`trip_stop_events`.

**O que é:** o cabeçalho passa a `camera=(self), geolocation=(self), microphone=()`. O motorista
confirma a entrega no celular e a coordenada carimba **onde ele estava quando confirmou** — é o que
separa "entreguei" de "entreguei lá" (ADR-0045 §3). Abrir capacidade de dispositivo é decisão que se
audita, e por isso ela é registrada aqui em vez de ser uma linha mudada em silêncio.

**O que continua fechado:** `microphone=()`, para todo mundo. E `(self)` não é `*`: nenhum `iframe` de
terceiro herda a posição, e a CSP declara `frame-src 'none'` desde a ADR-0037.

**O que a decisão proíbe, e é a parte que importa:** a captura é `getCurrentPosition` **uma vez por
confirmação**, nunca `watchPosition`. A coordenada mora no evento de entrega e **não existe tabela de
posição do motorista** — não há "onde ele está agora", só "onde estava quando confirmou". Recusar a
permissão **não bloqueia a entrega**: ela é gravada com `location: null`, porque produto que exige
coordenada é produto que o motorista contorna anotando no papel.

**Retenção:** 90 dias. Depois disso o expurgo agendado apaga `latitude`, `longitude` e
`accuracy_meters` **preservando o evento** — a viagem continua auditável, a localização da pessoa não
fica. Dado de localização de pessoa identificada é dado pessoal na LGPD (art. 5º, I), e reter "por
garantia" transforma comprovante em passivo.

**Quem lê a coordenada (ADR-0081 §6, spec 196):** a permissão `trip.event-location`, de
`company-admin`, `operator`, `fiscal` e `viewer` — a regra do usuário foi "quem gere a frota"
(`fleet.read`), menos quem só separa. `finance` e `separator` abrem a mesma tela e recebem
`location: null` com o estado ao lado, não um `403`: eles precisam da linha do tempo, não da posição.
A coordenada aparece **em texto** no tooltip do ícone de GPS, com a precisão e a distância até a
parada (emenda §6.1, de 2026-10-01). O que **não** mudou: coordenada nunca em query string, nunca em
URL, nunca numa requisição a tile de terceiro — o mapa base é o PMTiles de um serviço nosso, que vê a região das telhas pedidas, não o ponto (ver abaixo) — e nunca
em log, em nível nenhum, nem em `debug`. O que foi liberado é o que a tela mostra a quem tem a
permissão, não o que sai da instalação.

**Qual estado o evento declara:** `location_state` (`VARCHAR(16)` com CHECK, nunca ENUM) distingue
`captured` (tem ponto), `unavailable` (o motorista tocou e a posição não veio), `expired` (os 90 dias
apagaram) e `null` (não se aplica — o toque não foi do motorista, ou o carimbo ainda não existe
naquele caminho). Sem o estado os quatro casos seriam o mesmo `null`, e a tela acusaria falha de GPS
onde não houve tentativa. O histórico sem coordenada fica `null`, não `unavailable`: o banco não sabe
se o GPS falhou ou se o app daquela época nem pedia posição, e o palpite sairia em vermelho.

**Retenção, nas cinco tabelas (atualizado em 2026-10-02):** `trip_stop_events`, `trip_delivery_proofs`,
`trip_status_events`, `trip_stop_occurrences` e `trip_document_occurrences` carregam ponto e
`location_state`. O job `trip.location.purge` do worker varre as cinco, uma por vez, com teto de lotes por
tabela, apaga `latitude`, `longitude`, `accuracy_meters` e `captured_at` com 90 dias e grava
`location_state = 'expired'`, preservando o evento. O rastro ao vivo (`trip_location_pings`) tem expurgo
próprio, de horas, e **roda sempre** (decisão de 2026-10-03: fora do interruptor). ⚠️ **O expurgo de 90 dias
nasce desligado** (cada empresa liga na tela, spec 239; sem linha de configuração nada expira, e a variável
`TRIP_LOCATION_PURGE_ENABLED` deixou de existir): ver o achado de 2026-10-02 abaixo. O contrato de cabeçalhos guarda os dois sentidos (falha se `geolocation` voltar a `()` e
falha se `microphone` deixar de ser `()`), e o expurgo tem teste de integração com relógio injetado —
retenção escrita e não implementada é retenção que não existe.

**O que o host do mapa base vê (2026-10-02):** o mapa da linha do tempo lê o PMTiles do serviço
`map-tiles` (`map-tiles-production` em produção), que é nosso (`deploy/map-tiles/server.ts`) — não um
terceiro. Ele recebe, por requisição de faixa de bytes (`Range`) ao `area.pmtiles`, o IP de quem abriu o
mapa, o `User-Agent`, a origem do painel e **quais telhas foram pedidas**; como o diretório do PMTiles é
público, as faixas dizem a região (telha de até zoom 14, ~2 km de lado) que a pessoa estava olhando. Não
recebe a coordenada do evento, o id da viagem, nem a identidade do usuário. O servidor não escreve log
de aplicação; o log de acesso é o da plataforma (ver o achado de 2026-10-02).

**Origem:** spec 057, T001/T005/T012; ADR-0081 e spec 196 para a leitura e o estado.

### 2026-10-02 — auditoria da spec 196: o expurgo de posição nasce desligado, e o log de acesso do mapa não foi verificado

**Onde:** `apps/worker-transportada` (`company_location_retention_settings`, spec 239; antes, a variável
`TRIP_LOCATION_PURGE_ENABLED`, que saiu);
`.railway/railway.ts` (`VITE_MAP_TILES_URL: preserve()`); `deploy/map-tiles/server.ts`.

**O que a auditoria (T7.3) encontrou:**

1. **A retenção de 90 dias não está em vigor enquanto o job estiver desligado.** O padrão é `false` por
   decisão de produto (apagar coordenada é irreversível; o controle vai virar configuração). **Emenda de
   2026-10-03:** o interruptor suspende **só** o expurgo de 90 dias das cinco tabelas de evento; o expurgo de
   36 h dos pings do rastro ao vivo (`purgeStalePings`) roda sempre. O resultado, para as cinco tabelas, é
   que a coordenada das cinco tabelas **não expira** até a empresa ligar o expurgo na tela (spec 239; a
   variável `TRIP_LOCATION_PURGE_ENABLED` foi removida). É dado pessoal (LGPD, art. 5º, I) retido além do prazo escrito. **Pendência:**
   ligar em staging, medir um ciclo, ligar em produção — decisão do usuário.
2. **Origem do mapa base não verificável pelo repositório.** `VITE_MAP_TILES_URL` é `preserve()` nos dois
   ambientes: o valor vive no painel do Railway e entra no bundle em tempo de build. A intenção declarada é
   um domínio nosso (`map-tiles` em staging, `map-tiles-production` em produção); o `.env.example` aponta o
   desenvolvimento para o de staging. **Pendência:** conferir os dois valores no painel — não foi lido
   (produção não foi acessada) — e confirmar que nenhum aponta para provedor de terceiro.
3. **Log de acesso do host do mapa: não sei.** O servidor não loga; o log HTTP da plataforma Railway guarda
   caminho e faixa de bytes por requisição, e a retenção dele não está no repositório. **Pendência:**
   conferir a retenção do log HTTP do serviço `map-tiles-production`. Enquanto isso vale o pior caso: IP +
   telhas pedidas ficam guardados pelo tempo da plataforma.
4. **O que se confirmou limpo:** nenhuma coordenada em `logger.`/`console.` dos arquivos `.ts`/`.tsx` tocados pela
   spec (124, testes incluídos) nem na API de demonstração do motorista; nenhuma resposta fora da tabela do D7 carrega posição
   (contrato `event-location-readers`, 222 testes do schema da API verdes, e varredura independente por
   referência qualificada às cinco tabelas); a leitura da linha do tempo faz o mesmo número de consultas
   com 1 e com 50 notas (9 e 9); o `EXPLAIN` do expurgo usa `Index Scan` no índice parcial nas cinco tabelas
   (Postgres 17.10, `enable_seqscan` e `enable_bitmapscan` desligados na sessão, tabelas vazias — mede que o
   índice casa com a consulta, não o tempo).

**Origem:** spec 196, T7.3, 2026-10-02.

### 2026-08-24 — a câmera passa a ser permitida à própria origem no `Permissions-Policy`

**Onde:** `frontend-transportada`, `server.ts` (mapa `SECURITY_HEADERS`).

**O que é:** o cabeçalho era `camera=(), geolocation=(), microphone=()`. `camera=()` nega a **própria**
origem: `getUserMedia` falha antes de qualquer diálogo do navegador. Passa a `camera=(self)`, para o
separador ler o QR da nota pela câmera do celular na tela de viagem (spec 055). Abrir capacidade de
dispositivo é decisão que se audita, e por isso ela é registrada aqui em vez de ser uma linha mudada
em silêncio.

**O que continua fechado:** `geolocation=()` e `microphone=()` — a tela não pede posição nem áudio, e
nada nesta mudança os toca. `(self)` não é `*`: nenhum `iframe` de terceiro herda a câmera, e a CSP
já declara `frame-src 'none'` desde a ADR-0037, então não há moldura de terceiro dentro da nossa tela
para herdar coisa alguma. O navegador continua pedindo consentimento ao usuário a cada origem — o
cabeçalho remove o bloqueio, não a permissão.

**O que falta:** nada em aberto. O contrato
`frontend-transportada/test/shared/security-headers.contract.ts` guarda os dois sentidos: falha se
`camera` voltar a `()` e falha se `geolocation` ou `microphone` deixarem de ser `()` — a carona de
capacidade de dispositivo é o risco real de seis meses adiante, não a câmera que alguém pediu.

**Origem:** spec 055, T003.

### 2026-08-21 — a rota de CEP chama provedor externo sem limitador de requisição

**Onde:** `api-transportada`, `addresses/presentation/postal-code.routes.ts` e
`addresses/infrastructure/postal-code.gateway.ts` (`GET /postal-codes/{cep}`).

**O que é:** a rota é autenticada (`addresses.read`, escopo `company`) e, quando as nossas tabelas não
sabem o CEP, chama a BrasilAPI e, se ela falhar, o ViaCEP. **Esta API não tem limitador de requisição
nenhum**, então um cliente em laço vira uma chamada externa por requisição, com a nossa infraestrutura
como origem em vez do navegador do operador — o que é exatamente o que a ADR-0037 apontou como preço
do proxy ("pediria um limitador de taxa que esta API não tem"). É o §3 do baseline, que manda limitar
"qualquer rota que dispare custo externo".

**O que já limita o estrago:** a rota exige token com `addresses.read` (fora de `finance`, `viewer`,
`driver` e `aggregate`) e resolve o tenant antes de tocar no domínio, então não há caminho anônimo; só
chega ao provedor **o que a base não souber**, e a base tende a saber cada vez mais; o campo da tela é
debounced e cancelado por `AbortSignal` a cada tecla; o `AbortSignal` e o timeout do gateway impedem
que uma resposta pendurada acumule requisição; e a resposta sai com `cache-control: no-store`, sem
nada logado do endereço.

**O que falta:** um limitador na borda — por empresa e por usuário autenticado, mais duro nesta rota
por ela disparar custo externo. É o **mesmo limitador ausente** dos dois achados abaixo
(recuperação de senha e o de 2026-08-13); não são três problemas, é um, cobrado em três lugares. Um
cache curto de CEP por empresa reduziria a chamada externa, mas não substitui o teto.

**Decisão:** **ADR-0040**, item 5 — a rota sobe assim, com o achado datado. O saldo é positivo (o
volume de transferência ao provedor cai) e o preço está escrito em vez de descoberto depois.

**Atualização 2026-09-24 (spec 186):** a busca passou a correr em paralelo — banco e provedores
partem juntos, e entre os provedores entra a AwesomeAPI (`cep.awesomeapi.com.br`). Duas frases acima
deixam de valer: agora **todo CEP consultado sai para os três provedores** configurados
(`brasilapi.com.br`, `cep.awesomeapi.com.br`, `viacep.com.br`), inclusive quando a base sabia, e um
cliente em laço vira **três** chamadas externas por requisição, não uma. O que sai continua sendo
oito dígitos de CEP e nada mais — a porta do provedor não recebe `companyId`, e os perdedores da
corrida são abortados. Com `GOOGLE_MAPS_API_KEY` presente, `maps.googleapis.com` é o quarto destino:
**cada busca é uma chamada paga** (um laço aqui é custo, não só volume), e o resultado preenche campo
que é gravado, o que os termos do Google Maps Platform não permitem guardar para sempre (ADR-0044
§3) — risco aceito por decisão do usuário, spec 186. O limitador que falta passou a pesar três vezes mais; a prioridade dele não
muda, mas este é o argumento mais forte que ele tem hoje.

**Origem:** spec 050, T7.2.

### 2026-08-20 — endereço do motorista sai do navegador para quatro terceiros, sem CSP para conter

**Onde:** `frontend-transportada`, `fleet/shared/driverAddress.service.ts` e
`fleet/hooks/useDriverAddressLookup.hook.ts` (formulário de motorista e cadastro rápido).

**O que é** (como estava quando foi achado; o estado de hoje está em "Decisão", abaixo)**:** o
preenchimento de endereço consultava quatro provedores públicos direto do navegador do
operador — `brasilapi.com.br` e `viacep.com.br` pelo CEP, `photon.komoot.io` e
`nominatim.openstreetmap.org` pela busca textual — e o mapa é um `iframe` de
`openstreetmap.org/export/embed.html` com a coordenada na URL. O que viaja é **dado pessoal de
pessoa física** (CEP e endereço residencial do motorista, digitados na tela), e viaja **na query
string**, que é exatamente o que o §8 do baseline proíbe. São quatro operadores sem contrato, sem
DPA e fora do inventário de tratamento — e o `Referer` entrega de quebra a origem da instalação do
cliente.

Um quinto destino sai do mesmo formulário e **não** carrega dado pessoal: a lista de municípios do
IBGE (`brasilapi.com.br/api/ibge/municipios/v1/{UF}`, em `fleet/shared/municipality.service.ts`)
manda só a sigla do estado. Ele não é achado de LGPD; entra aqui porque a CSP que faltar precisa
enumerá-lo também, senão publicar a diretiva quebra o select de cidade.

Não há **CSP nenhuma no repositório** (`rg 'connect-src|Content-Security-Policy'` não devolve nada),
o que é violação autônoma do §3 e o que faz este achado ser sem teto: nada na borda declara para
onde o bundle pode falar, então qualquer destino novo — nosso ou de dependência comprometida — sai
sem obstáculo.

A política de uso do Nominatim ainda pede no máximo 1 req/s e um `User-Agent`/`Referer`
identificável. `User-Agent` é cabeçalho proibido ao `fetch` do navegador: **não temos como cumprir
essa metade** de dentro da página.

**O que já limita o estrago:** a busca é debounced (400ms), sai só a partir de cinco caracteres, é
cancelada por `AbortSignal` a cada tecla e pede no máximo seis resultados; nenhuma resposta é logada;
e a chamada parte do navegador do operador, não do servidor, então o endereço não passa pela nossa
infraestrutura a caminho do terceiro.

**Decisão (2026-08-20):** a **ADR-0037** decidiu, status `aceito`, e está **executada**. A leitura
campo por campo mostrou que não é um trilho, são quatro com exposição muito diferente: a consulta de
CEP manda **oito dígitos** e nada mais, enquanto quem mandava o endereço residencial inteiro era
`locateAddress` — e ela existe **para o mapa**, não para preencher o formulário, que já está
preenchido quando ela roda. Então: saiu o mapa (com o `iframe`, a coordenada e a geocodificação de
confirmação), saiu o Nominatim (a política pede `User-Agent`, cabeçalho proibido ao `fetch` — termo
que não temos como cumprir de dentro da página), ficaram a consulta de CEP com os dois provedores, o
Photon e a lista do IBGE. **Não
há proxy:** hoje a requisição parte do navegador do operador e o endereço não passa pela nossa
infraestrutura; o proxy inverteria isso, criando superfície de PII onde não existe nenhuma, e pediria
um limitador que esta API não tem.

**Executado (spec 046, T007-A):** saíram o mapa, o `iframe`, a coordenada, a geocodificação de
confirmação e o provedor Nominatim. Sobraram três destinos com dado pessoal — `brasilapi.com.br` e
`viacep.com.br` recebendo **oito dígitos de CEP**, e `photon.komoot.io` recebendo o **termo
digitado** — mais a lista do IBGE, que leva só a sigla do estado. O endereço residencial completo
**não sai mais do navegador**. O contrato-guarda
`apps/frontend-transportada/test/fleet/address-map-removed.contract.ts` falha se algum dos símbolos
ou dos dois destinos voltar ao bundle.

**Atualizado (spec 069, 2026-09-01) — o endereço passou a sair também do servidor, e por dois
trilhos novos.** Até aqui o parágrafo acima descrevia bem o risco: as chamadas partiam do navegador
do operador, e a nossa infraestrutura não via o dado. A geocodificação inverte isso de propósito.

- **Degrau 1, sempre**: o CEP vai à BrasilAPI (`/cep/v2`) **a partir do worker** — na rotina de
  população adiantada e dentro da sugestão. São **oito dígitos**, a mesma exposição que a consulta de
  CEP já tinha, agora com a nossa infraestrutura no caminho.
- **Degrau 2, só por marca humana**: o endereço **por extenso** — logradouro, número, bairro, cidade,
  UF e CEP — vai ao Google Geocoding, a partir da API. É a maior exposição de endereço que o produto
  já teve para um terceiro, e ela é deliberada: a ADR-0044 §3 escolheu o provedor por cobertura em
  cidade do interior e **assumiu por escrito** a exceção aos Termos do Google Maps Platform, que não
  permitem o armazenamento permanente que fazemos.

**O que limita o estrago:** o degrau 2 **não tem gatilho automático** — só um humano com
`trip.manage` o dispara, há teto de 60 marcas por hora por empresa, e um contrato de teste
(`worker/test/routing/paid-provider-never-called.contract.ts`) falha se a sugestão passar a chamá-lo
sozinha. O endereço enviado é lido **escopado pela empresa do contexto**. Nada do endereço entra em
log, em nenhum nível, e há contrato varrendo as linhas emitidas nos três cenários — inclusive no erro
do provedor, que devolve o endereço na mensagem.

⚠️ **Aberto:** `geocoded_addresses` guarda `cityCode|postalCode|number` em claro e sem tenant. Não há
nome, documento nem razão social, e é isso que sustenta a tabela não ter `company_id` — mas o CEP e o
número **são** um ponto de entrega identificável, e a decisão de não criptografá-los não foi tomada
por escrito em ADR, como foi a da ficha do motorista (ADR-0039). Fica registrado para ser decidido,
não redescoberto.

⚠️ **Aberto:** a rota da marca **não tem rate limit de infraestrutura** — o teto é de aplicação,
contado na própria trilha. É o mesmo achado já registrado para as rotas de senha: não existe
limitador nesta API.

**Executado (spec 046, T008):** a CSP existe e é servida em toda resposta. Ela é composta no
**build** — `VITE_API_URL` e `VITE_KEYCLOAK_URL` são inlinadas no bundle e não existem no contêiner
que serve o `dist` —, sai por `dist/content-security-policy.txt` e o `server.ts` **não sobe** sem o
arquivo (`FRONTEND_MISSING_CONTENT_SECURITY_POLICY`), porque publicar sem cabeçalho é a única falha
que não quebra nada visível. `connect-src` enumera os três destinos mais a API e o Keycloak;
`frame-src`, `frame-ancestors` e `object-src` são `'none'`; `script-src 'self'` sem `unsafe-eval`. A
folga de `'unsafe-inline'` existe **só** em `style-src`, pelo atributo `style` da camada flutuante que
nonce não cobre (`style-src-attr` é ignorado pelo Safari < 15.4 e quebraria todo select no iPhone).
O contrato `test/shared/content-security-policy.contract.ts` varre `src/**` por origem `https://` e
falha se alguma não estiver na diretiva ou declarada como nunca buscada — destino novo em qualquer
módulo cai ali.

**Executado (spec 050, T6.1–T6.4):** o CEP **não sai mais do navegador**. Ele passa por
`GET /postal-codes/{cep}` (`addresses.read`, escopo `company`), que consulta primeiro as nossas quatro
tabelas de endereço — `nfe_addresses`, `fleet_drivers`, `company_fiscal_profiles` e os dois CEPs de
`mdfe_manifests`, cinco consultas em corrida, `company_id` no `where` de cada uma — e só chama a
BrasilAPI e o ViaCEP quando a base não sabe. Todo acerto local é uma transferência a terceiro que não
acontece, e é a primeira redução deste achado que é **medida** em vez de declarada.
`viacep.com.br` saiu do `connect-src`; `brasilapi.com.br` ficou pelo cadastro por CNPJ e pela lista de
municípios do IBGE, que continuam saindo do navegador. **ADR-0040** — que reverte, para o CEP e só
para ele, o "não há proxy" do item 5 da ADR-0037: o proxy volta porque o navegador não lê as nossas
tabelas, não como remédio de privacidade.

**O que falta:** inventariar no registro de tratamento o que sobrou — o termo digitado indo ao Photon,
e o CEP indo aos dois provedores **quando a base não souber**. O achado **encolheu três vezes**, e não
fechou: a borda declara para onde o bundle pode falar e o volume caiu, mas o caminho ao provedor sem
contrato continua existindo, agora com a nossa infraestrutura como origem (ver o achado de
2026-08-21, no topo).

**Origem:** auditoria de lacunas do cadastro de motorista (spec de endereço, ainda sem
`spec.md`/`evidence.md`).

### 2026-08-20 — data de nascimento do motorista em claro, contra o §5

**Onde:** `fleet_drivers.birth_date` (`api-transportada/src/database/fleet.schema.ts`).

**O que é:** o §5 do baseline manda criptografar campo sensível em repouso e nomeia data de
nascimento entre eles, com chave de aplicação separada da chave do banco. A coluna é `date` em
claro. `license_number` (CNH, onze dígitos), o endereço residencial e o trio do RG
(`identity_document`, `identity_document_issuer`, `identity_document_state`, acrescentados em
2026-08-23) estão na mesma situação, e o `tax_id` do motorista — CPF — já estava, desde antes desta
feature.

**O que já limita o estrago:** a tabela é por empresa, toda query filtra `company_id`, o banco não
tem exposição pública e o acesso é só pela rede interna; nenhum destes campos vai para log, e
nenhum aparece em nome de objeto no bucket. O backup é criptografado antes do upload.

**Revisão (2026-11-05):** a ADR-0039 foi **revogada** pelo dono — perder a chave de aplicação é perder o dado. O achado fica aceito como risco: a ficha segue em claro, protegida por banco privado, acesso mínimo e nenhum PII em log.

**Decisão (2026-08-20, revogada):** a **ADR-0039** decidiu, status `aceito`, e **não está executada**. A leitura
coluna por coluna mostrou que a tabela não tem uma resposta só, e que o campo mais sensível é o único
que não dá para proteger: `birth_date`, `license_number`, o endereço e o telefone vão para um envelope
A256GCM único, com AAD por motorista e índice cego com HMAC para a CNH continuar única por empresa —
justamente porque **não têm leitor**, e por isso é o momento mais barato que vai existir. O adendo de
2026-08-23 põe o trio do RG no mesmo envelope, pelo mesmo motivo, sem índice cego: o RG não é único no
produto.
`tax_id` fica em claro por decisão: `mdfe-payload.builder.ts:72` já o lê, e o mesmo CPF está em claro
em `mdfe_issuance_payloads.payload`, comprometido por `payload_sha256`, e no XML que o produto
preserva — criptografá-lo protegeria o motorista que nunca entrou em manifesto e cobraria a unicidade,
o CHECK e o caminho de outra app. `name` (busca por trecho) e `license_expires_at` (a data que o aviso
de CNH vai varrer) ficam em claro por serem o que se consulta.

**O que a ADR não promete:** o chaveiro vive no ambiente da própria API. Isto defende **leitura do
banco sem a aplicação** — credencial somente-leitura vazada, Adminer ou Metabase mal configurado,
`pg_dump` indevido, backup restaurado em outro lugar —, que é a ameaça que o §5 descreve ao pedir
chave separada da do banco. Não defende aplicação comprometida.

**O que falta:** executar. Migração de expansão, backfill que sela pela aplicação, índice cego e
contração — que é **destrutiva** e exige aprovação humana, com `rollback.sql` que devolve as colunas e
não os valores. É spec própria. Até ela existir, as colunas seguem em claro: o achado saiu de "sem
decisão" para "decidido e pendente", e não fechou.

**Lacuna que este achado revelou e não resolve:** **não existe rotação de chave neste repositório**,
para nenhum envelope — nem para as credenciais de NFS-e. O `keyId` deixa a porta aberta; re-selar
linha não está escrito.

**Origem:** auditoria de lacunas do cadastro de motorista.

### 2026-08-17 — postback de NFS-e sem assinatura, autenticado só pelo token do caminho

**Onde:** `POST /public/nfse-callbacks/{token}` (`api-transportada`, módulo `nfse-callbacks`).

**O que é:** a Nota RP **não assina o postback**. A coleção oficial da v2 mostra os quatro exemplos
de retorno saindo com um único cabeçalho, `Content-Type: application/json` — não há
`X-Hub-Signature-256`, `X-Signature` nem equivalente para verificar. Isso quebra a regra do §3 do
baseline ("todo webhook público valida assinatura HMAC com `rawBody`"), e não por escolha nossa: não
há o que validar. A única prova de origem é o token opaco no caminho, e ele viaja na URL — logo
aparece em log de proxy e de CDN, que é justamente onde token não deveria estar.

**O que já limita o estrago:** o postback é **gatilho, não fonte da verdade**. O corpo não é lido,
não é validado e não é logado; quem chama a rota só consegue **antecipar** uma reconciliação que o
cron `nfse.status.pull` faria de qualquer jeito, e o estado da nota vem depois disso da consulta
autenticada ao provedor. A resposta é 204 invariável — token válido, inventado, empresa inexistente
ou banco fora do ar respondem igual, então a rota não é oráculo de existência. O token é opaco, por
empresa, guardado só como digest sha256, comparado com `timingSafeEqual` e sem saída antecipada do
laço. E a rota **só existe** onde `NFSE_CALLBACK_BASE_URL` está configurada.

**O que falta:** um limitador na borda (a API não tem nenhum — ver o achado abaixo, é o mesmo
buraco), e reavaliar se o provedor passa a assinar. Rotação do token de callback por empresa
continua sendo o remédio se um endereço vazar.

**Origem:** spec 040, T011.

### 2026-08-13 — rotas anônimas de recuperação de senha sem rate limit

**Onde:** `POST /password-resets` e `POST /password-resets/confirm` (`api-transportada`, módulo
`identity`).

**O que é:** as duas rotas atendem sem autenticação nenhuma, e esta API **não tem limitador para
registrá-las** — `rg 'rateLimit|rate-limit|RATE_LIMIT' apps/api-transportada/src` não devolve nada.
Sem teto, a primeira rota é um canal de envio de e-mail acionável por qualquer um, e a segunda
aceita tentativa ilimitada de adivinhar o código.

**O que já limita o estrago:** o código é de uso único, expira em 15 minutos e vem de fonte
criptográfica; a primeira rota responde 204 para login existente e inexistente, então não serve de
oráculo de enumeração; e nenhuma das duas escreve `username`, endereço ou código em log.

**O que falta:** um limitador na borda da API — por IP e por login alvo, mais duro nestas duas
rotas — e o gate de tentativas por pedido, que hoje só existe pela expiração.

**Origem:** spec 033, T006. A task pedia "registrar no limitador"; não havia onde.

### 2026-08-25 — staging passa a conter os dados pessoais de produção

**Onde:** `deploy/staging-refresh/`, serviço Railway com `cronSchedule` semanal.

**O que é:** staging aponta para o ambiente de homologação da SEFAZ, e homologação não devolve nota
real — a distribuição roda e traz nada, deixando staging sem massa para testar. A decisão foi
espelhar a base de produção inteira em staging uma vez por semana, **sem anonimização**, porque o
objetivo declarado é replicar o ambiente.

A consequência é que staging passa a guardar os mesmos dados pessoais de terceiros que produção:
CPF/CNPJ, nome, endereço e telefone de destinatário em `nfe_participants`/`nfe_addresses`. Sob a
LGPD isso é tratamento com finalidade diferente da coleta, e o dado não é da transportadora: é dos
clientes dos clientes dela.

**O que ficou de fora, por decisão:** os XML assinados **não** são copiados — copiá-los exigiria uma
credencial de leitura do bucket fiscal de produção morando dentro de staging, e isso é acesso
permanente, não o retrato semanal que foi decidido. Também não atravessam: nenhum dado de emissão
(CT-e, MDF-e, NFS-e, faturamento), a numeração fiscal, as credenciais de provedor de NFS-e, e o
`secret_envelope` de `digital_certificates` — o certificado A1 que assina documento fiscal de
verdade, que num restore cru iria junto e é risco maior que qualquer PII.

**O que já limita o estrago:** a réplica roda **dentro do Railway**, como o ciclo de backup — o dump descriptografado e os XML não atravessam runner hospedado de terceiro, que era o desenho inicial e foi descartado por isso. O banco de produção nunca é acessado — a origem é o backup cifrado
que o ciclo diário já produz, e o bucket é copiado com credencial de leitura. O Keycloak de
produção **não** atravessa: staging mantém os próprios usuários e realm, então login de produção
não passa a valer lá. A guarda do primeiro passo recusa qualquer alvo cujo host seja o de produção,
antes de baixar qualquer coisa.

**Atualização de 2026-09-14 — as identidades são religadas ao realm de staging.** O restore traz
`external_identities` com o issuer e os subjects de produção, e com eles todo login de staging
respondia 401. O passo `rebind_identities` casa cada usuário do realm de staging com a pessoa do
sistema pelo username (e, na falta dele, pelo e-mail do perfil), e grava o vínculo no issuer de
staging. Consequência declarada: **quem tem conta no realm de staging passa a entrar como a pessoa
de produção com o mesmo username ou e-mail**, com as memberships dela. A conta de serviço com o papel
`transportada-service` é ligada ao ator sintético com membership `automation` (ADR-0047) — sem isso
o worker de staging levaria 401. O casamento ambíguo (um e-mail em mais de um perfil, ou mais de um
ator `automation`) fica de fora, as demais `service-account-*` ficam de fora, e o log registra só
contagens. O passo recusa rodar se o issuer configurado já estiver nos dados restaurados — é o sinal
de que a variável aponta para o Keycloak de produção. O serviço passa a guardar o client secret de
admin do realm de staging.

**O que falta:** tratar staging com o mesmo controle de acesso de produção, que é o preço da
decisão — quem entra em staging passa a ver PII real. Concretamente: revisar quem tem credencial do
banco e do bucket de staging, e definir retenção (hoje o refresh sobrescreve, mas nada expira).
Reavaliar a anonimização se algum dia staging for aberto a alguém de fora do time.

**Origem:** pedido de operação, 2026-08-25. O risco foi levantado e a cópia idêntica foi decidida
conscientemente.

**Atualização de 2026-11-02 — staging passa a receber só um recorte (spec 291).** A cópia deixou de ser
a base inteira. O dump é restaurado num banco temporário dentro do mesmo Postgres de staging, recortado
ali (`prune-source.sql`) e só então levado para staging. Cadastros e configuração vão inteiros; notas,
viagens, entregas, ocorrências e boletos só dos últimos 60 dias (`STAGING_REFRESH_WINDOW_DAYS`);
conversas, anexos, filas, auditoria e credenciais ficam de fora; e telefones e e-mails de motoristas,
contratantes, destinatários e agregados viram fictícios (`@example.com`) **antes** de tocar a base de
staging. Tabela sem política é esvaziada, e o contrato `staging-refresh-prune.contract.ts` quebra o CI
quando uma tabela nova aparece sem decisão. Continua valendo que o nome e o CPF/CNPJ de destinatários
das notas do recorte atravessam (são o conteúdo da massa de teste).

### 2026-09-25 — `style-src 'unsafe-inline'` na app do motorista (risco aceito)

**Onde:** `apps/frontend-driver`, `src/modules/shared/contentSecurityPolicy.service.ts`
(`buildContentSecurityPolicy`), cópia por valor de `apps/frontend-client` (ADR-0075 §7).

**O que é:** a CSP emitida declara `style-src 'self' 'unsafe-inline'`, em vez de restringir só a
`style-src-attr` (a diretiva mais estreita, que cobriria o atributo `style=""` sem abrir `<style>`
solto). A folha já traz o motivo escrito ao lado da linha: `style-src-attr` é ignorada pelo Safari
< 15.4, e sem `style-src` declarando `unsafe-inline` o navegador que não reconhece a diretiva mais
nova cai para bloquear inline por completo — e a app do motorista é aberta no celular, onde Safari
antigo ainda existe em campo.

**Por que foi aceito assim:** apertar para `style-src-attr` sozinho troca um risco conhecido e
contido (inline permitido, sem `<style>` externo controlado por atacante — o `object-src`/`frame-
src none` e o `script-src` sem `unsafe-inline` continuam de pé) por uma quebra silenciosa: Safari
antigo perde todo estilo inline da app (React `style={{...}}`, os poucos usos de `style` do design
system copiado) sem aviso nenhum na tela, pior que manter a exceção.

**O que limita o estrago:** `unsafe-inline` aqui só afeta `style-src` — `script-src` continua sem
ele fora do smoke autenticado (`allowsInlineScript`), e é `script-src` que carrega o risco real de
XSS. CSS injetado por essa via não executa código; o pior caso é desfiguração visual, não
exfiltração.

**O que falta:** revisitar quando o piso de Safari suportado subir de 15.4 — aí `style-src-attr`
some sozinho da lista de "ignorado" e a diretiva mais estreita passa a valer sem quebrar ninguém.

**Origem:** spec 189, T9.2 (revisão final, achado L1). Registrado em 2026-09-25.

### 2026-09-25 — CI não roda `bun audit` (pendência, com os números)

**Onde:** `.github/workflows/ci.yml` e `deploy.yml` — nenhum job chama `bun audit` nem equivalente.

**O que é:** a auditoria de dependência exigida por `security.md` §4 ("CI roda auditoria de
dependência e falha em vulnerabilidade alta/crítica sem exceção registrada") não existe neste
repositório. Rodado à mão em 25/09/2026 contra o lockfile atual:

```
$ bun audit
44 vulnerabilities (29 high, 12 moderate, 3 low)
```

em 10 pacotes transitivos: `@xmldom/xmldom` (via `@adatechnology/fiscal-provider`),
`brace-expansion` (via `eslint`/`typescript-eslint`/`vite-plugin-pwa`), `mailauth`/`nodemailer` (via
o worker), `nanoid` e `postcss` (via `vite` do portal), `sharp` (via `@vite-pwa/assets-generator`),
`fast-xml-parser` (via a API e o pacote fiscal), `joi` (via `mailauth`), `fast-uri` (via `eslint` e
`vite-plugin-pwa`) e `browserslist` (via `@vitejs/plugin-react`/`vite-plugin-pwa`). Todos
transitivos de ferramenta de build/lint ou de um pacote de terceiro (`mailauth`, usado pelo
worker para DKIM/DMARC) — nenhum é dependência direta do produto, e nenhum destes CVEs tem
caminho de exploração conhecido a partir de entrada do usuário nesta base (a maioria é
`ReDoS`/DoS em parser de XML/URI que não recebe payload externo não confiável, ou vulnerabilidade
de ferramenta de build que roda só no CI, nunca em produção).

**O que falta:** um job de auditoria no `ci.yml` (gate de qualidade), com `--audit-level` no piso
que a instalação aceitar e uma lista de exceção registrada por CVE (`--ignore`) para o que for
avaliado e aceito — este achado não fecha a lacuna, só documenta que ela existe e dá o número atual
para comparar na próxima medição.

**Origem:** spec 189, T9.2 (revisão final, achado L9). Registrado em 2026-09-25.

### 2026-09-25 — o link "navegar até a parada" manda o endereço para o Google (risco aceito)

**Onde:** `apps/frontend-driver`, `driverTripView.service.ts:buildNavigationHref`, chamado por
`DriverStopCard.component.tsx` (`window.open`, `NON_FETCH_ORIGIN` inclui `https://maps.google.com`
em `contentSecurityPolicy.service.ts`).

**O que é:** o botão "Navegar" da parada monta `https://maps.google.com/?q=<coordenada ou
endereço>` e abre numa aba nova — o endereço de entrega (ou a coordenada, quando existe) do
destinatário vai na query string para o Google, um terceiro fora do produto. O destinatário é
pessoa física em boa parte das entregas, e o endereço é dado dele, não do motorista.

**Por que foi aceito assim (ADR-0045 §8):** "navegar é delegar" — a app não implementa roteirização
turn-by-turn própria; ela entrega a parada ao aplicativo de mapa que o motorista já tem instalado,
e não há como abrir navegação nativa sem passar o destino por algum canal. É `window.open` de um
gesto do próprio motorista (não um `fetch` em segundo plano, não some do controle do usuário), e
`maps.google.com` está declarado à parte em `NON_FETCH_ORIGIN`, justamente para não entrar em
`connect-src` — o bundle nomeia a origem sem nunca buscar nela.

**O que limita o estrago:** só o endereço/coordenada da parada viaja, nunca nome do destinatário,
documento, telefone ou qualquer outro campo — os mesmos que a API já não expõe a quem não tem
`fleet.read`. O Google já processa a mesma classe de dado quando qualquer pessoa cola um endereço
na própria busca; não é um canal novo de vazamento em massa, é uma consulta pontual por toque.

**O que falta:** nada de código pendente — é decisão de produto (delegar navegação), não defeito.
Revisitar só se o produto um dia trocar por navegação própria ou por um provedor de mapa sem esse
acoplamento.

**Origem:** spec 189, T9.2 (revisão final, achado L10); ADR-0045 §8. Registrado em 2026-09-25.

## CPF em claro no Keycloak, para casar a pessoa dos dois lados

**Data:** 2026-08-29 · **Decidido conscientemente**

A reconciliação entre os usuários da empresa e o realm precisa saber quando duas contas são a mesma
pessoa. A pessoa tem **um documento e vários e-mails**, então o documento é a chave que funciona — e
o realm não guardava documento nenhum: o produto só escrevia `company_id`.

A partir de agora o CPF é gravado **em claro** no atributo `tax_id` do usuário do Keycloak, no
convite, na edição de perfil e num backfill de quem já existe. Isso espalha PII para um segundo
sistema: o CPF passa a existir no banco do Keycloak e nos backups dele, fora do alcance das nossas
regras de retenção.

**A alternativa que foi oferecida e recusada:** índice cego com HMAC, o mesmo padrão que a ADR-0039
escolheu para a CNH do motorista. Ele casaria a pessoa igual — compara-se hash com hash — sem que o
documento saísse da nossa base. O custo era uma chave nova para gerenciar e um valor ilegível no
console do Keycloak. A escolha por valor em claro foi do dono do produto, com o risco declarado.

**O que limita o estrago hoje:** o atributo não é lido por ninguém além da reconciliação, e ela
mascara o documento na resposta (`***09`) — o valor cru é usado só para casar, dentro do servidor.
O backfill não escreve documento vazio, e a escrita leva `company_id` junto porque o Admin API
substitui o conjunto inteiro de atributos.

**O que falta:** decidir a retenção do atributo no realm (hoje nada o expira), e reavaliar o índice
cego se o Keycloak passar a ser acessado por mais gente do que hoje.

## Miniatura do canhoto no aparelho do motorista, para a tela mostrar a foto enviada

**Data:** 2026-10-01 · **Decidido conscientemente** · **Pedido do usuário**

**Amplia** o achado "snapshot e fila offline no aparelho do motorista" (2026-09-25, spec 189 T3.3a):
o cofre é o mesmo, muda o que entra nele.

**Onde:** `frontend-driver`, IndexedDB `transportada.driver-trip` versão 4, store `proof-thumbnails`
(`shared/proofThumbnailArchive.service.ts`, `shared/indexedDbQueue.service.ts`).

**Que dado passa a ficar no aparelho.** A **miniatura** do canhoto que o servidor já aceitou — a
mesma que a spec 220 já gera no cliente, com teto de 128 KiB —, uma por nota, chaveada pelo
`documentId`. O original **não** fica: ele sai da fila com a drenagem, como sempre. Antes disso a
foto já passava pelo aparelho (fila de anexos, prazo de 7 dias); o que muda é que uma cópia reduzida
sobrevive ao envio, para a tela mostrar a foto em vez da frase "Comprovante já enviado" — a foto é a
prova da entrega, e o motorista precisa ver qual subiu.

**Por quanto tempo.** Até 24 h (`PROOF_THUMBNAIL_MAX_AGE_MS`), o mesmo prazo do snapshot. O expurgo é
preguiçoso, como o do snapshot: a vencida sai na primeira leitura daquela nota.

**Quem apaga.** `retainOnly(subHash)` no boot autenticado apaga a miniatura de qualquer outro dono (o
registro carrega o `subHash`, e a leitura recusa e remove o que não é do motorista da sessão);
`discardProofThumbnails` esvazia a store no "Sair", junto do snapshot.

**Se o motorista perder o telefone.** Mesmo cenário do snapshot: aparelho desbloqueado expõe, por
posse, a imagem reduzida do canhoto das notas das últimas 24 h — assinatura e nome de quem recebeu
podem aparecer nela. É menos do que a fila já guardava durante o envio, e por menos tempo.

**Emenda do mesmo dia — o canhoto também passa a ser legível pelo servidor.** `GET
/me/trips/current/documents/:documentId/proof` (`trip.read`) devolve URL assinada de 5 min do
original e da miniatura, para a foto que não está neste aparelho. Três limites, todos no código e em
teste: a nota é resolvida por `findReachableDocument`, que só acha dentro das viagens **daquele**
motorista (`trip.read` sozinha alcançaria a empresa inteira — OWASP API1); a resposta não carrega
quem recebeu, documento mascarado, veredito nem distância; e nenhuma chave de objeto ou bucket sai no
corpo. Um motorista passa a poder rever o canhoto de qualquer nota que já esteve numa viagem dele,
sem prazo — antes isso exigia `fleet.read`, do escritório. A origem do storage entrou no `img-src`
da CSP do app por causa disso (ADR-0075 §4).

## CPF do destinatário no aparelho do motorista, para a busca dentro da viagem

**Data:** 2026-09-26 · **Decidido conscientemente** · **Spec 214** · **ADR-0090 §3**

**Amplia** o achado "snapshot e fila offline no aparelho do motorista" (2026-09-25, spec 189 T3.3a,
mais acima nesta seção). Aquele achado descreve o cofre; este diz o que passou a entrar nele.

**Onde:** `api-transportada`,
`trips/infrastructure/drizzle-current-driver-trip.repository.ts` (`toDriverDocument`) e
`trips/application/find-current-driver-trip.use-case.ts` (`DriverTripDocument.recipientTaxId`);
`frontend-driver`, IndexedDB `transportada.driver-trip` versão 3, store `trip-snapshot`.

**Que dado passa a ficar no aparelho.** O documento do destinatário de cada nota da viagem —
**CNPJ e CPF**, em texto claro. Até aqui o snapshot levava nome do destinatário
(`recipientName`, `recipientDisplayName`), rótulo e coordenada das paradas, número, chave de acesso e
valor das notas; o documento era o único campo que o mapper buscava do banco e **descartava de
propósito**, e o use case dizia por escrito "o documento nunca sai". Passa a sair. O bairro da parada
(`district`) desce junto, só para casar busca.

**Por quanto tempo.** Até 24 h (`TRIP_SNAPSHOT_MAX_AGE_MS`), e menos que isso na prática: o registro é
apagado quando todas as viagens ficam concluídas, o que é reavaliado a cada 30 s de leitura.

**Quem apaga.** As mesmas travas do achado de 2026-09-25, que são cegas ao conteúdo e portanto já
valem para o campo novo: `retainOnly` apaga o snapshot de qualquer outro dono quando um `sub`
autentica; o vencido é removido do disco, não só ignorado; viagem concluída apaga em vez de gravar;
"Sair" faz `clear()` da store inteira **antes** do `logout()`; e o snapshot é montado por allowlist
explícita, então a API mandar o campo não basta — ele tem de ser admitido de propósito.

**O que não guarda uma segunda cópia.** Não há cache de API no service worker (`sw.ts` sem
`runtimeCaching`, cliente com `cache: 'no-store'`, vigiado por
`test/shared/service-worker.contract.ts`), e nada disso vai para log, URL ou beacon. A única cópia
persistida é a store `trip-snapshot`.

**Se o motorista perder o telefone.** Aparelho bloqueado: nada, o IndexedDB é da origem
`motorista.<zona>` e não há como abri-lo sem desbloquear. **Aparelho desbloqueado, e é o cenário que
importa:** quem o tiver abre a app sem rede e vê a viagem **sem token** — a leitura passa só pela posse
(`readLastTripSnapshot`). A mitigação desta spec é que **o CPF nunca é renderizado**: ele é chave de
busca, não conteúdo de tela (ADR-0090 §3.2), então a tela não o escreve em lugar nenhum. Sobra a
leitura pelas ferramentas do navegador, que continua possível. E o expurgo das 24 h é **preguiçoso**:
num aparelho que nunca mais for aberto, nada roda para apagar — a spec 214 acrescenta uma varredura de
vencidos no boot, que melhora isso mas não alcança o aparelho nunca aberto.

**A alternativa que foi oferecida e recusada.** A ADR-0090 propunha descer **só o CNPJ** (registro
público da Receita) e deixar o CPF fora, ao custo de buscar por CPF não achar nada — recusa parcial do
pedido. O dono do produto decidiu o contrário em 2026-09-26, com o custo declarado no texto que leu:
_"o CPF de cada destinatário pessoa física da viagem passa a ficar guardado no celular […] e isso entra
no `docs/SECURITY.md` como ampliação do que se compartilha"_. As razões que sustentam a decisão: ele é
o responsável pelo tratamento e pesa finalidade contra risco; o motorista está entregando para aquela
pessoa e o DANFE impresso que ele carrega já traz o CPF; e o dado já vinha do `select` hoje, de modo
que a proteção que caiu era o descarte de um valor que o sistema já buscava.

**Travas que a spec 214 cria, porque faltavam.** Contrato que enumera os campos de dado pessoal
admitidos no snapshot e reprova campo novo não declarado (não existia: `isStoredTripSnapshot` só
confere que `trips` e `pendingProofs` são arrays); varredura de registros vencidos no boot, de qualquer
dono; e proibição de o documento do destinatário ser copiado para `field-reports` ou
`event-attachments` — a fila sobrevive ao "Sair" e tem prazo de 7 dias, e já há precedente de campo do
destinatário vazando para ela (`recipientDisplayName` alimenta `receivedBy`). O documento que a fila
carrega continua sendo só o de **quem recebeu**.

**O que falta:**

1. **Criptografia em repouso do IndexedDB — e a gravação em disco foi decidida, não omitida.** O CPF
   fica em texto claro, e o achado de 2026-09-25 já dizia "se o produto passar a guardar mais do que a
   viagem corrente, revisitar": este é o gatilho, e ele **foi** olhado. O dono do produto decidiu em
   2026-09-26 **gravar o documento no snapshot em disco**, nomeando o custo na própria frase com que
   aceitou: _"Buscar por CPF funciona no meio do nada, sem sinal, que é o cenário real do motorista. Em
   troca, o número fica no aparelho por até 24 h (menos, se a viagem fechar antes) e um telefone
   desbloqueado nas mãos erradas o entrega a quem souber abrir as ferramentas do navegador."_ A
   alternativa **descartada** foi manter o documento **só em memória**, retirando-o antes de persistir o
   snapshot: o CPF nunca tocaria o disco, mas buscar por CPF passaria a exigir sinal — e sem rede é o
   cenário do motorista, então uma busca que só funciona com sinal não serve para o campo. Registro em
   ADR-0090 §3.5. **A mitigação que sustenta a decisão é F10: o documento nunca é renderizado** — a tela
   não escreve o número em lugar nenhum, então o alcance do risco é quem souber abrir as ferramentas do
   navegador num aparelho desbloqueado, não quem simplesmente pegar o telefone. O que continua faltando
   é a criptografia em si, e ela segue sem conserto barato (a chave teria de morar no mesmo aparelho).
2. **`taxid` não está na lista de chaves redigidas do logger.** `DEFAULT_REDACTED_KEYS` de
   `@adatechnology/logger` tem `cpf` e `cnpj`, e casa por igualdade ou sufixo — `recipienttaxid` não
   casa nenhum dos dois. O valor bem-formado ainda é redigido pela camada de padrão (CPF de 11 dígitos,
   CNPJ de 14, com ou sem pontuação), mas documento truncado ou com espaços passaria. `createApiLogger`
   (`main.ts:1373-1381`) não passa `extraKeys`, então não há conserto por configuração neste
   repositório: a spec 214 garante que nada aqui coloque o campo em objeto de log, e o conserto durável
   é `taxid` entrar na lista do pacote, no repositório `adatechnology-packages`.
3. **Retenção no aparelho nunca aberto.** As 24 h são validade lógica, não expurgo garantido.

**Origem:** spec 214 (busca dentro da viagem, na app do motorista), ADR-0090 §3. Registrado em
2026-09-26.

## Fechados

### 2026-11-05 — o token de service account era recusado em 401 antes do caminho do serviço (ADR-0047)

**Onde:** `api-transportada`, `src/identity/infrastructure/keycloak-jwt.gateway.ts` (verificador) e
`src/identity/application/authentication.service.ts`; consumidores no `worker-transportada` (MDF-e
automático, revisão automática do canhoto, foto da CNH da spec 295, baixa do WhatsApp).

**O que era:** o verificador exigia `requiredClaims: ['company_id']`. Token de `client_credentials` não
carrega empresa (ADR-0047 §3), então toda chamada worker→API morria em 401 antes de
`AuthenticationService` reconhecer o papel `transportada-service`. Não era brecha — falhava fechado —, mas
escondia que nada automático chegava à API (0 MDF-e para 2437 CT-e autorizados em 60 dias). Os clients do
worker também não tinham o mapper de audiência `transportada-api`, então o token seria recusado de novo
pela audiência.

**Corrigido:** o verificador exige assinatura, emissor, `aud`, `exp` e `sub` de todo token; `company_id`
passou a ser exigido só em `AuthenticationService`, para todo token sem o papel de realm exato
`transportada-service`. Para o serviço, a empresa vem só de `x-company-id` e precisa de membership ativa do
usuário sintético (403 sem ela, 403 sem cabeçalho); rota de membership (`/me/...`) recusa serviço. Contrato
com tokens assinados pelo verificador real em `test/service-token.contract.test.ts`. O MDF-e automático
ganhou o interruptor `MDFE_AUTO_ISSUE_ENABLED` no worker **e na API** (a rota automática responde 404
`MDFE_AUTO_ISSUE_DISABLED`), **desligado** por padrão nos dois (decisão do dono).

**Endurecido na revisão de segurança (mesma data):**

- _Médio_ — service account deixou de ser "tem o papel de realm": exige também `azp` em
  `SERVICE_CLIENT_IDS` e ausência de `company_id`; com o papel e outra forma, 401 (fail-closed).
- _Médio_ — separação de permissões em `AuthorizationService`: `SERVICE_ONLY_PERMISSIONS` só para token de
  serviço, e token de serviço só para elas. Papel de serviço não se atribui a gente pela API (400
  `INVALID_REQUEST` em convite, troca, lote e grupo), e a membership sintética não ganha papel de gente
  (409 `COMPANY_USER_IS_SERVICE_ACCOUNT` na troca; fora das escritas em lote).
- _Médio_ — interruptor do MDF-e automático também na API.
- _Baixo_ — `typ` precisa ser `Bearer`: refresh e ID token recusados.
- _Baixo_ — contratos negativos com o verificador real: expirado, `aud`/`iss` errados, `alg: none`, HS256
  com a chave pública, `x-company-id` fora de forma ou repetido, serviço em `trip.manage`, pessoa com
  `automation` em rota de serviço.

**Pendente por ambiente (manual):** mapper de audiência `transportada-api` em cada client de serviço no
Keycloak (`transportada-worker` ainda não tem em staging nem produção) e membership do usuário sintético
por empresa. Passos na emenda 2026-11-05 da ADR-0047 e no runbook (`docs/runbooks/producao.md` §5.15).

### 2026-09-25 — PUT tardio na URL de subida trocava a foto da ocorrência já conferida (spec 179)

**Onde:** `api-transportada`, `trips/application/confirm-occurrence-upload.use-case.ts` e
`trips/domain/occurrence-attachment.policy.ts` (`buildOccurrenceUploadFinalObjectKey`). Mesmo defeito
de forma do achado S1 da spec 183 (T903, anexo da conversa da ocorrência), achado depois ali e
procurado aqui.

**O que era:** a URL de PUT assinada da foto/PDF da ocorrência do motorista vale 15 minutos e segue
valendo depois da confirmação — a assinatura cobre chave e `Content-Length`, não um "uso único".
`confirmOccurrenceUpload` lia o objeto na chave da subida, conferia tipo pela assinatura dos bytes,
teto e sha256, e gravava `stored_objects.object_key` **na mesma chave**. Um PUT tardio com outro
arquivo do mesmo tamanho trocava os bytes já conferidos: o download passava a devolver o arquivo
novo, com tipo nunca conferido e sha256 que não bate mais com o registrado. Medido contra o MinIO
local antes da correção: o download devolveu o byte trocado.

**Corrigido:** a confirmação grava os bytes que acabou de conferir numa chave final nova
(`tenants/<empresa>/trip-occurrence-attachments/<viagem>/<token>`, 256 bits aleatórios em base64url),
que nenhuma URL assinada alcança, e aponta o registro para ela. A chave da subida só é apagada
**depois** de o registro gravado. Falha na gravação do registro apaga a cópia final (melhor esforço)
e sobe o erro; a chamada que perde a corrida de confirmação concorrente (achado [2]) apaga a própria
cópia e deixa a chave da subida para a vencedora. Contrato em
`test/trip-occurrence/upload.contract.ts` (ordem `store → confirm → delete`, limpeza na falha e na
corrida perdida); integração contra Postgres e S3 em
`test/integration/trip-occurrence-upload-confirm.integration.ts` (PUT tardio na mesma URL não muda o
download).

**Residual aceito:** o PUT tardio ainda **escreve** — recria a chave da subida com bytes que nada
referencia. `trip.occurrence-upload.expire` só varre linhas `pending`, e a linha já está
`confirmed`, então esse objeto fica órfão no bucket. Mesmo destino de uma falha ao apagar a chave da
subida depois da confirmação. Só quem recebeu a URL (o próprio motorista) consegue fazer isso, dentro
dos 15 minutos, com o tamanho declarado — nunca muda o anexo. ⚠️ A integração pula quando o S3 não
responde, e a CI não sobe o MinIO: a prova contra storage real só roda localmente.

### 2026-09-24 — objeto do upload de ocorrência sem dono no bucket, sem expurgo (spec 179)

**Onde:** `api-transportada` (`shared/job-catalog.constant.ts`, migration
`20260924033423_lumpy_scalphunter`); `worker-transportada`
(`trip-occurrence-upload-expire/`); `cron-transportada` e
`frontend-transportada/src/modules/shared/jobCatalog.constant.ts` (cópia do catálogo). Achado [3] da
revisão de código de 23/09 do lote da spec 179, registrado aberto em 23/09, fechado em 24/09 com
escopo ampliado para o worker.

**O que era:** `TRIP_OCCURRENCE_UPLOAD_STATUSES` incluía `'expired'`, mas nada escrevia esse status e
não havia varredura de `trip_occurrence_uploads` nem do objeto correspondente no bucket. Dois
vazamentos, contra §1/§7 deste documento:

1. Motorista pede a URL assinada, sobe a foto, perde sinal antes de chamar `confirm`: bytes ficavam
   no bucket, a linha em `trip_occurrence_uploads` ficava `pending` para sempre, e **não existia**
   `stored_objects` para essa foto — invisível para `trip.occurrence-attachment.purge` (spec 161
   RF21), que só varre `stored_objects`.
2. `confirm` roda e nunca é seguido do registro da ocorrência: `stored_objects` nasce com
   `retentionUntil` de cinco anos e nenhuma `trip_document_occurrences` aponta para ele.

**Corrigido (1):** nova rotina `trip.occurrence-upload.expire`
(`worker-transportada/src/trip-occurrence-upload-expire/`), registrada em `JOB_CATALOG` nas quatro
apps e agendada a cada `JOB_TICK_INTERVAL_SECONDS` (300s) via `job_schedules`
(migration `20260924033423_lumpy_scalphunter`). A cada batida: acha `trip_occurrence_uploads`
`pending` com `expires_at` vencido há mais de `TRIP_OCCURRENCE_UPLOAD_EXPIRE_GRACE_SECONDS` (900s —
a folga soma aos 900s da própria URL, para relógio/latência entre API e worker nunca apagarem um
objeto no instante em que um `confirm` legítimo ainda pode fechar `pending → confirmed`); trava a
linha com `for update skip locked` reconferindo `status = 'pending'` no momento do lock (perde a
corrida para um `confirm` concorrente com naturalidade); apaga o objeto do bucket **antes** de marcar
`expired` — a exclusão é idempotente do lado do storage (S3/MinIO aceitam apagar uma chave que já não
existe, cobrindo o caso do motorista que nunca chegou a subir nada), então rodar de novo sobre a
mesma linha nunca falha por "objeto já removido". Prova contra Postgres e MinIO reais em
`worker-transportada/test/integration/trip-occurrence-upload-expire.integration.ts`: o pendente
vencido (com e sem objeto de fato subido) vira `expired` e o objeto some do bucket; o pendente dentro
da janela continua intocado; o segundo ciclo não encontra mais nada.

**(2) já estava coberto, sem código novo:** a linha `stored_objects` que o `confirm` grava
(`drizzle-occurrence-upload.repository.ts`, achados [1]/[2] deste mesmo lote) usa
`resolveOccurrenceAttachmentRetentionUntil`, a mesma função e o mesmo prazo de cinco anos que
`trip.occurrence-attachment.purge` já aplica. Essa rotina resolve a unidade por
`findAttachmentByObjectId` em `trip_document_occurrence_attachments` (o anexo múltiplo do escritório,
spec 161) — a ocorrência do motorista (T203, spec 179) referencia o objeto por uma coluna diferente,
`trip_document_occurrences.attachment_object_id`, que essa consulta não conhece. Um objeto confirmado
por este caminho e nunca vinculado a uma ocorrência entra, portanto, no ramo "objeto órfão"
(`purgeOrphanObject`) da rotina existente assim que os cinco anos de retenção vencerem — mesmo se a
ocorrência **for** registrada depois, o objeto já legitimamente referenciado seria apagado só ao fim
dos mesmos cinco anos, que é exatamente a retenção pretendida (RF21) para toda foto de ocorrência,
não um vazamento paralelo. Não há um segundo vazamento aqui, só o mesmo prazo de sempre.

### 2026-09-17 — `GET /trips` devolvia dinheiro sem `trip.financials` (H3)

**Onde:** `api-transportada`, `trips/presentation/trip.routes.ts` (rota `GET /trips`, achado
anterior à spec 153, fechado pela T707).

**O que era:** a spec 153 (D10/RF9) tornou todo dinheiro de viagem — pedágio, combustível, custo da
rota, frete, receita, valor da NF-e — condicionado à permissão `trip.financials`, com redação
aplicada em route-geometry, valuation-preview, NF-e e no detalhe da viagem (`T301`). A listagem
ficou de fora: `serializeTrip` sempre devolvia `amounts.documentsTotal` (soma das notas vinculadas)
e `amounts.revenueTotal` (receita) para qualquer papel com `fleet.read`, sob a mesma política de
leitura de viagem — a primeira resposta de viagem que qualquer operador enxerga.

**Corrigido:** `redactTripAmountsMoney` (`shared/monetary-redaction.service.ts`), no mesmo formato
das demais funções de redação — omite `documentsTotal`/`revenueTotal` do objeto quando o chamador
não tem `trip.financials` (chave ausente, nunca `null` nem zero), mantendo `revenueSource` (é a
origem do número, não o número). `serializeTrip` passou a receber `canReadFinancials` e aplica a
redação; o mesmo caminho é usado pela listagem (`GET /trips`) e pelo detalhe (`GET /trips/:id`, que
já mandava `amounts: null` de qualquer forma). Prova em
`test/trip-http/list.contract.ts` — sem a permissão, as duas chaves somem e `revenueSource`
continua; com `trip.financials`, a resposta permanece igual à de hoje.

**Frontend:** `TripTable.component.tsx` e `tripTable.service.ts` já leem `amounts?.documentsTotal`/
`amounts?.revenueTotal` com encadeamento opcional e toleram a ausência. `TRIP_AMOUNTS_KEYS`
(`modules/trip/shared/trip.constant.ts`) ficou só com `['revenueSource']` — `documentsTotal` e
`revenueTotal` migraram para `TRIP_AMOUNTS_OPTIONAL_KEYS`, e `isAbsentOrTripAmounts`
(`modules/trip/shared/tripResponse.validation.ts`) passou a aceitar `amounts` presente sem as duas
chaves, sem reprovar a resposta inteira. `TripAmounts` (`trip.types.ts`) tem os dois campos como
opcionais (`documentsTotal?: null | string`, `revenueTotal?: string`), e `TripTable.component.tsx`
omite a receita quando `revenueTotal` está ausente, nunca formatando `undefined` como dinheiro
(D10). Corrigido pela T710 (`63317a9b`, Fase 7 da 153).

### 2026-09-12 — o ator da liquidação por procuração podia ser conta de serviço (B2)

**Onde:** `api-transportada`, `whatsapp-command-settlement` (spec 144, T014b, `795cb137`).

A revisão de segurança da Fase 3 (2026-09-12) achou que `resolveActor` da rota
`POST /whatsapp-command-requests/:id/settlement` aceitava um ator de papel `automation` como "quem
confirmou" — hoje inexplorável, porque o ator sempre nasce de pessoa, mas a defesa não estava
escrita. **Corrigido:** `resolveHumanActor` embrulha `deps.resolveActor` nos dois caminhos (revalidação
e retomada) e recusa qualquer membership de `SERVICE_COMPANY_ROLES`, a mesma marca que
`resolve-whatsapp-actor.use-case.ts` já usava na entrada da conversa. Papel de serviço agora dá
`actor_not_authorized` sem faturar e sem resumo, e a retomada devolve `resume_denied` sem chamar
`resume`. Prova em `settle-whatsapp-command.contract.ts`.

### 2026-09-07 — CPF real em fixture versionada

`test/fleet/vehicle-owner-completeness.contract.ts` e `test/fleet/vehicle-owner-fix.contract.ts`
carregavam nome, CPF e RNTRC do proprietário de um CRLV real — dado de pessoa física commitado,
contra o §1 do baseline.

Descoberto por acaso: o mesmo trio apareceu na tela de quem subiu aquele documento, e a busca pelo
nome só achou os dois arquivos de teste. O CPF era o **único** com dígitos verificadores válidos em
toda a base de teste; os seis do seed local são inválidos de propósito.

Trocado por dado sintético. `test/fleet/synthetic-tax-id.contract.ts` passa a reprovar CPF válido em
qualquer fixture, com lista fechada de exceções para os canônicos de documentação.

### 2026-09-15 — envio de e-mail à contratante sem teto de requisição (M1)

**Onde:** `api-transportada`, `POST /address-correction-requests/mail` e
`POST /contractor-mail-settings/test-email` (spec 150, revisão de segurança da Fase 4, fechado pela
T406).

**O que era:** as duas rotas disparam e-mail pelo Resend e não tinham limitador nenhum — um operador
(ou uma credencial comprometida) podia reenviar em rajada, sem teto, gerando custo direto no
provedor. É o M1 da revisão de segurança da Fase 4 desta spec.

**Corrigido:** as duas rotas declaram `rateLimit: { store: 'postgres', scope: 'contractor-mail',
maxRequests, windowSeconds }` — o `rateLimit` de rota virou união discriminada entre o limitador em
memória que a API já tinha (`store: 'memory'`) e este novo, com estado no Postgres
(`http/rate-limit-window.port.ts`, `DrizzleRateLimiterRepository`, tabela `rate_limit_windows`).
Janela fixa **compartilhada entre instâncias** (ao contrário do limitador em memória, que é por
processo), chave `scope:companyId:userId` — só UUIDs, nunca PII —, aplicada no mesmo ponto de hoje:
depois de `authorize`, antes de `parse`/idempotência (corpo inválido e replay idempotente contam
contra o teto). **Fail-closed**: erro do limitador propaga sem `try/catch` e vira 500 pelo Router —
sem saber quantos envios já saíram, o envio não sai. Estourado, `429 TOO_MANY_REQUESTS` com
`Retry-After`. Tetos vêm de env (`RATE_LIMIT_CONTRACTOR_MAIL_MAX`/
`RATE_LIMIT_CONTRACTOR_MAIL_WINDOW_SECONDS`), padrão 20 por hora. As janelas vencidas são apagadas
pela rotina `rate-limit.window.purge` do worker (corte de 48 h). Prova:
`test/integration/rate-limiter.integration.ts` — 30 chamadas concorrentes, exatamente 20 passam.

**O que continua aberto:** o teto é **por usuário**, não por empresa — não há um segundo teto
agregado só por `companyId`, então N operadores da mesma empresa multiplicam o volume total em
N × 20/h. E este achado fecha só o par de rotas de e-mail: as demais rotas autenticadas e todas as
rotas públicas/anônimas do produto (recuperação de senha, CEP, portal do contratante, candidatura de
agregado, webhook do WhatsApp — cada uma já registrada acima) continuam só com o limitador em
memória por processo, sem estado compartilhado entre instâncias. O achado geral "sem limitador com
estado compartilhado" segue aberto para o resto da API.

**Origem:** spec 150, RF18, revisão de segurança da Fase 4. T406, 2026-09-15.

### 2026-10-02 — expurgo da posição passa de interruptor para configuração por empresa (spec 239, ADR-0081 emenda)

**Onde:**

- `api-transportada`: rotas `GET`/`PUT /company-settings/location-retention` (`settings.manage`), tabela
  `company_location_retention_settings` com `purge_enabled BOOLEAN DEFAULT false`, `retention_days INTEGER
DEFAULT 90 CHECK (30–90)`, `purge_effective_at TIMESTAMPTZ` (carência), índices parciais
  `(company_id, <coluna de tempo>) WHERE latitude IS NOT NULL` nas cinco tabelas; auditoria com IP em
  `metadata.ipAddress` (adicionada por esta spec, junto com a tabela nova).
- `worker-transportada`: redatores com junção (innerJoin) por `company_id` contra a tabela nova; pings do
  rastro ao vivo (36 h) fora do interruptor.
- `frontend-transportada`: aba **Localização** em `/trips` (`TripLocationRetentionPanel`, módulo `trip`);
  campo `locationRetention` em `SETTINGS_PANEL_PLACEMENT`.

**O que é:**

- **Antes:** o expurgo das cinco tabelas de evento com ponto (latitude, longitude, precisão e timestamp
  capturado) nascia **desligado** e só ligava por variável de ambiente (`TRIP_LOCATION_PURGE_ENABLED`, padrão
  `false`, D11 da spec 196) — decisão de deploy, não de quem responde pelo dado. O prazo era constante de
  código: 90 dias (ADR-0045 §3.3). Enquanto a variável não fosse ligada, a coordenada sobrevivia além do
  prometido.
- **Agora:** quem tem `settings.manage` liga, desliga e ajusta o prazo (30–90 dias, padrão 90) do expurgo
  **da própria empresa**, na aba Localização, sem redeploy. Padrão do sistema: desligado (sem linha = desligado).
  Ligar mostra, antes de confirmar, quantos pontos cairão. Toda mudança entra em `audit_logs` na mesma
  transação da gravação (ator, empresa-alvo, antes/depois, IP e estimativa em `metadata`). O worker lê a
  configuração a cada ciclo e apaga cada empresa pelo prazo dela (`CROSS JOIN LATERAL` por tabela, sem cruzar
  empresas). Ligar ou encurtar o prazo abre uma carência de 24 h (D5) antes de a primeira linha ser apagada.
- **Pings do rastro ao vivo** (36 h, `trip_location_pings`) ficam fora da configuração e **rodam sempre**; o
  painel avisa isso na tela.

**O que continua aberto:**

- **Coordenada do transcript do WhatsApp** (`meta_whatsapp.messages.payload.location` e o rótulo em `content`,
  achado da 196 T3.7). **Redigida na origem desde 2026-10-06 (spec 245, `meta-whatsapp-module@0.8.0`)** para
  o que chegar **depois do deploy** da API com a opção ligada; o ponto vai só para o evento da viagem e segue o
  prazo dele. ⚠️ **O legado ainda NÃO foi redigido** (Fase 3 da 245: dry-run com contagem, aprovação do usuário
  e `--confirm`, por ambiente e por empresa) — até lá, a coordenada gravada antes do deploy **não expira**.

**Pré-condições de publicação (spec 239, T4.6):**

- **Gate A (antes do deploy do worker):** conferir que `TRIP_LOCATION_PURGE_ENABLED` **não** é `true` em
  nenhum worker de nenhum ambiente — `railway variables --service <worker> --environment <env>`, olhando só a
  chave. Se for `true`, o deploy desliga o expurgo daquele ambiente em silêncio (a variável deixa de existir e
  a tabela não tem linha). Saída: criar **antes do deploy do worker** a linha de configuração da empresa (90
  dias, já vigente) — escrita de dado, decisão do usuário.
- **Gate B (painel não espera o worker):** o job do painel depende só de `deploy-api` (`deploy.yml`), então num
  push único o painel pode subir antes do worker. Saída: pushes separados (worker antes do painel) ou worker
  confirmado no ar antes de alguém ligar o expurgo na tela.
- **Lock da migration em produção (outra pré-condição):** as migrations da spec 196 (`20261001123700`,
  `20261002153258`, `20261003010806`) tomam `ACCESS EXCLUSIVE` nas mesmas cinco tabelas, e a migration da 239
  cria um índice parcial em cada (`SHARE`: escrita do motorista espera). Promover a 196 em deploy **separado,
  antes** da 239; medir `pg_total_relation_size` das cinco tabelas; aplicar fora do horário de campo.
- **Follow-up (fora desta spec):** migration futura com `DROP INDEX` dos cinco índices só-por-tempo
  (`<tabela>_located_<tempo>_idx`), depois de conferir `idx_scan` em produção.
- Rollback da migration recusa (`RAISE EXCEPTION`) se `company_location_retention_settings` tiver qualquer
  linha: apagar configuração de empresa é decisão humana.

**Origem:** spec 239 (D3, D5, D9), T4.1. Registrado em 2026-10-03. Emenda correspondente na ADR-0081 §3.2.

### 2026-10-19 — logo e foto de quem assina o e-mail da ocorrência por endereço público estável (risco aceito)

**Onde:** `api-transportada`, `GET /public/mail-assets/:companyId/logo` e
`GET /public/mail-assets/:companyId/users/:userId/picture`
(`occurrence-conversation/presentation/public-mail-assets.routes.ts`).

**O que é:** o cliente de e-mail da contratante busca `<img src>` sem login, então logo e foto saem por
endereço aberto. Diferente da foto de perfil do realm (`/public/company-users/:token/picture`), o endereço
**não leva credencial**: são os ids da empresa e da pessoa, que não giram quando a imagem muda — e-mail antigo
mostra a imagem atual e não quebra. Quem conhece os dois ids vê o logo e o rosto de quem assina.

**Por que aceito (decisão do dono, 2026-10-19):** é o padrão de e-mail transacional e evita a parte inline por
mensagem. Mitigações: UUIDv4 (não enumerável), foto só abre com vínculo ativo da pessoa na empresa (recorte do
banco), id torto é 404 antes de consultar, foto removida responde 404 e o e-mail cai nas iniciais, `cache-control`
de 5 minutos e `nosniff`. Só sai com `API_PUBLIC_URL` configurada; sem ela o logo continua por `cid:` e não há foto.

### 2026-11-13 — permissões `expenses.read` e `expenses.manage` (spec 325)

**Onde:** `api-transportada`, `identity/domain/authorization.policy.ts`; painel em
`frontend-transportada/src/modules/identity` (catálogo do `/auth/me` e matriz de grupos).

**O que é:** o módulo Contas (spec 325, ADR-0115) guarda aluguel, salário e o pagamento de motorista/agregado, que é
dinheiro da empresa inteira e dado pessoal de quem recebe. As duas permissões são novas e **não herdam** de nenhuma
outra: `trip.financials` (margem da viagem) e `billing.*` (o que a empresa cobra) não levam a folha de carona, então o
`finance` não vê as contas. Só o `company-admin` as recebe por papel (spec 325, dúvida 4); são concedíveis por grupo
(o admin controla os grupos) e nenhuma é de serviço. `companyId` vem só do contexto autenticado.

**Contratos:** `test/authorization.contract.test.ts` (catálogo e matriz exatos, nenhum outro papel),
`test/expenses/permissions.contract.ts`, `test/separator-role.contract.test.ts` (nem separador nem ajudante) e
`test/user-administration-application/role-permissions.contract.ts` (a tela de grupos as oferece). Revisitar quando o
catálogo de papéis mudar ou quando um papel financeiro precisar só da leitura.

**Origem:** spec 325, T1.3. Registrado em 2026-11-13.

### 2026-11-25 — permissão `financial-results.read`: o resultado da empresa é do administrador

**Onde:** `api-transportada`, `identity/domain/authorization.policy.ts` e `trips/presentation/financial-summary.routes.ts`
(`GET /financial-results`); painel em `frontend-transportada` (menu e página Resultados, catálogo do `/auth/me`, matriz
de grupos).

**O que é:** o acumulado de resultados (margem por período, veículo, cliente e agregado, e o que se paga a cada agregado)
usava `trip.financials`, que `finance` e `operator` também têm para ver custo e receita de **uma** viagem. Isso abria o
resultado da empresa inteira a quem não é administrador, tanto no menu quanto na API. A permissão nova **não herda** de
nenhuma outra; só o `company-admin` a recebe por papel, concedível por grupo, e a rota e o menu exigem a mesma.
`trip.financials` segue valendo para o financeiro da viagem, repasses e ressarcimentos.

**Contratos:** `test/authorization.contract.test.ts` (catálogo, matriz e nenhum outro papel),
`test/trip-financial/summary.contract.ts` (política da rota), `test/user-administration-application/role-permissions.contract.ts`
(a tela de grupos a oferece) e, no painel, `test/shared/workspace-access.contract.ts`.

**Origem:** pedido do Anderson em 2026-11-25. Quem precisar ver Resultados fora do administrador recebe a permissão por grupo.

### 2026-12-01 — o `login-hints` deixa de resolver sem prova de trabalho (spec 348 D27, ADR-0076 emenda)

O oráculo de valor do `login-hints` (ADR-0076 § Consequências) passa a exigir a solução de um desafio
nosso (`POST /login-challenges`, formato Altcha, HMAC com chave derivada de
`RATE_LIMIT_SUBJECT_HMAC_KEY`). Sem prova, a rota devolve o texto digitado sem consultar o banco;
prova inválida, vencida ou reusada é `403`; com prova, conta 20 por identificador em 10 min antes de
resolver. **Parcialmente fechado:** a prova encarece a varredura (≈10 mil SHA-256 por tentativa,
somados ao teto de 60 por IP), mas não a impede para quem tem muitos IPs e CPU. Risco aceito: a
mesma solução pode valer duas vezes na virada da janela do "já usado".
