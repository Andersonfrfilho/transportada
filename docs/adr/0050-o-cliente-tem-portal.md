# ADR-0050 — O portal do contratante é outra app, e o vínculo com o documento é o recorte

- **Status:** aceito
- **Data:** 2026-08-27
- **Contexto:** spec 063. Consome a 060 (agendamento e repasse) e a 057 (execução de campo).
- **Revisada por:** ADR-0075 (spec 189). O padrão de app separada por perfil, usado aqui para o
  portal do contratante, foi estendido ao motorista: o "PWA do motorista" citado no §1 e nas
  Consequências deixou de ser uma superfície do painel (`/minha-viagem`) e passa a ser
  `apps/frontend-driver`, com bundle, domínio e deploy próprios. O consentimento e o expurgo do
  rastro ao vivo do §5 continuam os mesmos — a ADR-0075 §8 só acrescenta a leitura que faltava
  (`GET /me/location-consent`, spec 189 T7.4) ao `PUT` que já existia aqui.

## Contexto

Duas coisas do produto pedem uma superfície que não existe: o cliente agendando a própria entrega e o
contratante aprovando o repasse de taxas. Hoje as duas só têm dois caminhos — ligar para alguém, ou o
WhatsApp — e os dois dependem de uma pessoa da transportadora do outro lado.

Nunca houve, em nenhum repositório do ecossistema, um app com login de **quem não é funcionário**.
Isso é o que torna esta decisão diferente das outras: o risco aqui não é errar uma regra de negócio,
é expor a operação inteira.

## Decisão

### 1. App separado, e a separação é de segurança

`apps/frontend-client` tem build, domínio e bundle próprios. Não é uma rota a mais no painel.

O painel interno carrega frota, financeiro, fiscal e cadastro. Servir o mesmo bundle a um usuário
externo é depender de que **toda** condicional de permissão no cliente esteja certa, para sempre, em
todo deploy — e uma falha ali expõe tudo. Bundles separados transformam isso num erro **impossível**
em vez de num erro improvável.

São três superfícies com três públicos: painel, PWA do motorista, portal do cliente.

### 2. O contratante é usuário, e o que o recorta é o vínculo com o documento

O portal **não** é acesso anônimo por código. O contratante recebe uma conta como qualquer outro
usuário do produto — mesmo Keycloak, mesmo convite, mesma membership —, com o papel `contractor` e
uma permissão só, `deliveries.track`.

O recorte do que ele enxerga **não vem do papel**: vem de `contractor_portal_bindings`, que amarra a
membership dele a uma ou mais linhas de `contractors` — e é `contractors` que carrega o documento,
desde a 060. Daí sai a lista de notas: as notas cujo participante é um dos documentos amarrados à
conta. Um grupo com cinco CNPJs é uma conta com cinco vínculos, não cinco contas.

Três consequências que não são opcionais:

- **o documento nunca chega do cliente.** A conta diz quem é; o servidor resolve os documentos dela.
  Aceitar o CNPJ no corpo da requisição seria a mesma classe de falha que `companyId` no payload;
- **as duas chaves estrangeiras do vínculo levam `company_id` junto.** A FK simples aceitaria amarrar
  a conta de uma empresa ao contratante de outra, porque as duas linhas existem de verdade;
- **`deliveries.track` não é concedida a papel nenhum de dentro.** Quem trabalha na transportadora já
  lê nota por `invoices.read`, que é mais ampla; somar as duas só criaria um segundo caminho de
  leitura para manter alinhado com o primeiro.

Descartado o **código de uso único sem senha**, que era o desenho anterior desta ADR: ele resolvia
um acesso ocasional e sem cadastro, mas o contratante deste produto é uma relação continuada, com
alguém do outro lado que acompanha entrega toda semana. Conta nomeada é o que permite revogar acesso
de uma pessoa que saiu do cliente, e é o que dá trilha de auditoria de quem olhou o quê — as duas
coisas que o código anônimo não dá. Em troca, aceita-se o custo de suporte de senha, que o produto já
paga para todo mundo (ADR-0030).

### 3. A empresa é conhecida antes do login

A instalação é dedicada: um deploy por transportadora (ADR-0021). O portal daquela instalação é o
portal daquela transportadora, e a conta resolve **dentro** dela — o mesmo `tenantContext` do painel,
sem caminho novo.

"Entrada única com escolha de empresa depois de autenticar" só faria sentido num produto multiempresa
hospedado, que este não é.

### 4. O servidor decide o que é do cliente

Mesmo princípio do PWA do motorista, e pela mesma razão — BOLA é o campeão de vulnerabilidade em API
REST. As rotas são `/client/me/*` e **não recebem id de viagem, de nota nem de cliente**: o servidor
resolve pelos documentos vinculados à conta, e mesmo a chave de acesso é conferida contra eles antes
de qualquer leitura.

E o que o cliente vê é **menos** do que o sistema sabe: qual nota, qual status, quando chega, e o
comprovante. Sem placa, sem nome de motorista, sem valor de frete, sem margem. Cada campo a mais no
payload é um campo a mais para vazar — e por isso o payload mínimo é **contrato de teste**, não
disciplina de quem escreve a rota.

### 5. Rastreamento ao vivo existe, com consentimento e com prazo

O portal mostra onde a carga está agora. Isso muda o PWA do motorista, porque a execução de campo
carimbava posição só na entrega, e o mapa exige posição contínua.

Três travas, e elas são a razão de isto poder existir:

- **o motorista consente**, num interruptor desligado por padrão, com data e hora do aceite. Com ele
  desligado o portal mostra o progresso por parada e diz que a posição não está disponível — nunca a
  última posição conhecida de ontem;
- **o ping vive pouco**: ele é apagado quando a viagem fecha. Posição contínua é dado pessoal do
  trabalhador, e guardá-la vira histórico de deslocamento de uma pessoa. O que sobrevive é o carimbo
  da entrega, com o expurgo de 90 dias que já existia;
- **o cliente vê a carga, não o motorista**: um ponto e a distância até a parada dele. Sem placa, sem
  nome, sem velocidade, sem trajeto. A pergunta dele é "chega quando?", e ela se responde sem
  entregar a rotina de trabalho de ninguém.

**O mapa é do produto, nunca de terceiro** (redação de 01/12/2026, spec 348 T1; a redação original
dizia "o mapa é desenho nosso", com a malha do IBGE, e o portal acabou só com uma grade em SVG porque
o payload mínimo não carrega cidade nem UF). O portal passa a desenhar ruas com **o mesmo mapa que o
painel já usa** (ADR-0044 §6): MapLibre lendo o PMTiles do serviço `map-tiles` da própria instalação,
ruas públicas do OpenStreetMap assadas por nós, com a atribuição visível. O que segue valendo:

- **nenhum terceiro renderiza nem recebe a coordenada.** A CSP ganha **só** a origem de
  `VITE_MAP_TILES_URL`, e só em `connect-src` (telha e glifo por `fetch` com faixa de bytes); o worker
  do MapLibre é arquivo nosso (`worker-src 'self'`), `img-src` e `frame-src` não mudam, e
  `EXTERNAL_CONNECT_ORIGIN` continua vazia. Um contrato (`content-security-policy.contract.ts`) cobra
  isso e recusa provedor de tile de terceiro: `VITE_MAP_TILES_URL` apontando para um deles derruba o
  build, e o código do portal não pode nomeá-los;
- **sem a origem declarada, nada entra** e o portal volta à grade desenhada por nós — e é para ela que
  cai também quando o arquivo não carrega (spec 348 D3), nunca tela em branco;
- **o mapa mostra marcadores, não endereço**: posição e destino como antes, sem texto de endereço,
  só para carga a caminho.

Custo que fica registrado: o `map-tiles` vê IP, User-Agent, origem e as telhas pedidas, o que dá a
região que a pessoa olhou. É infraestrutura nossa (Railway), e a retenção do log HTTP da Railway
segue sem conferência (`docs/SECURITY.md`, 02/10/2026) — o mesmo custo que o painel já tinha, agora
também para quem abre o portal.

### 6. Agendar e aprovar são as rotas que já existem

O agendamento do portal escreve em `trip_stop_schedules` pela mesma máquina de estados da 060; a
aprovação do repasse usa o mesmo ciclo, linha a linha. Nenhuma regra mora no portal — se morasse, no
dia em que o WhatsApp também agendar, as duas divergiriam, e divergência de agendamento manda caminhão
para o lugar errado.

O que muda é **quem chama** e **o que é oferecido**: o cliente vê janelas disponíveis, não o
formulário do operador; e a trilha registra que a decisão veio de ator externo, pela membership do
contratante.

## Consequências

- Aparece a quarta app do monorepo, com CSP, PWA e deploy próprios.
- Aparece a terceira superfície anônima do produto (depois do postback da NFS-e e da página de
  repasse) — e é a primeira com **sessão**. É a de maior risco, e é por isso que o payload mínimo e a
  resposta uniforme são teste, não intenção.
- O PWA do motorista ganha um interruptor e um trilho de posição, com expurgo no fechamento da viagem.
- Todo destinatário passa a poder entrar **desde o primeiro dia**, sem ninguém cadastrar nada — porque
  o cadastro dele nasce da nota (ADR-0048 §1). Era a consequência menos óbvia daquela decisão.

## Alternativas descartadas

| Alternativa                                  | Por que não                                                                                     |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Rota a mais no painel interno                | Depender de toda condicional de permissão no cliente estar certa, para sempre, em todo deploy   |
| Código de uso único, sem conta               | Não revoga acesso de quem saiu do cliente e não deixa trilha de quem olhou o quê                |
| Documento vindo no corpo da requisição       | Mesma classe de falha que `companyId` no payload — quem diz quem é, é a conta                   |
| `deliveries.track` também em papel de dentro | Segundo caminho de leitura para manter alinhado com `invoices.read`, sem ganho                  |
| Entrada única com escolha de transportadora  | A tela de escolha revela em quais a pessoa está cadastrada — informação de carteira             |
| Mapa com tiles de terceiro                   | A CSP fecha `frame-src` desde a ADR-0037, e a coordenada do cliente sairia daqui                |
| Rastrear sem consentimento do motorista      | Histórico de deslocamento de pessoa, coletado por padrão, é o que a LGPD trata como sensível    |
| Guardar o rastro depois da viagem            | Vira histórico de rotina de trabalho; o carimbo da entrega já responde o que a operação precisa |
| Regra de agendamento própria do portal       | No dia em que o WhatsApp agendar, as duas divergem — e caminhão vai para o lugar errado         |

## Emenda (30/11/2026) — o portal fala com o Sentry, e só com ele

Pedido do Anderson: ligar o rastreio de erro em todos os fronts, inclusive no portal. O §1 segue valendo
para dado de negócio: **nenhuma carga, nota, endereço ou pessoa sai do portal para terceiro**. O que muda
é uma única origem de ingestão (`https://*.ingest.us.sentry.io`) no `connect-src`, em
`ERROR_TRACKING_CONNECT_ORIGIN` — `EXTERNAL_CONNECT_ORIGIN` continua vazia e o contrato que a cobra segue de pé.

O que o Sentry recebe: pilha do erro, ambiente e caminho da tela. O `beforeSend` apaga usuário e o pedido
inteiro (corpo, cookies, cabeçalhos, query string), redige e-mail e todo número de 11 dígitos ou mais
(CPF, CNPJ, telefone, chave de acesso), e o `beforeBreadcrumb` descarta console, clique e digitação.
Sem replay, sem tracing. O DSN não é compilado: o `server.ts` o entrega em `/runtime-config.js`.

## Emenda (01/12/2026) — o portal adota os componentes e o tema do painel (spec 348 T2c, D12)

A decisão de "CSS próprio curto, campos nativos" cabia a cinco telas sem lista densa. A 348 traz lista com
filtros, seletores, barra de andamento e o chat, e o Anderson reprovou o resultado ("cadê os ícones, filtros,
colunas… esses selects horríveis"). Então o portal **copia por valor** os componentes de
`frontend-transportada/src/components/ui` que usa (botão, ícone, seletor, pílulas de filtro, contador, selo,
barra de progresso, esqueleto) e os tokens dos dois temas, **claro e escuro**, com botão de tema e a escolha
repassada à tela de login do Keycloak. As apps continuam sem compartilhar bundle (§1): a cópia é por valor, e
`test/shared/design-system.contract.ts` compara tokens e componentes com o painel para não divergirem em silêncio.
Tela ou componente novo do portal usa esses componentes; input, select ou botão com estilo próprio é proibido.
Continua sem Playwright na CI: os prints claro/escuro, desktop/celular ficam em `specs/348-*` e passam por revisor.

## Revisão de 03/12/2026 — o admin da transportadora abre o portal

Decisão do dono: o `company-admin` recebe `deliveries.track` e, quando a conta dele **não tem vínculo** com
contratante, o portal mostra as notas de **todos** os contratantes da empresa (o recorte vira a lista de documentos de
todos os contratantes cadastrados). Vale em staging e em produção. Motivo: testar e acompanhar o portal sem criar
conta de contratante; o admin já lê essas notas, mais amplas, em `invoices.read`. Conversa e decisão de ocorrência
continuam exigindo vínculo (`resolveConversationScope`). Os demais papéis da transportadora seguem sem
`deliveries.track`. Contrato: `test/integration/contractor-portal.integration.ts` e a matriz de
`test/authorization.contract.test.ts`.
