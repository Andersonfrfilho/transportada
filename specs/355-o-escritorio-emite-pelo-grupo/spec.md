# Feature 355 — O escritório emite pelo grupo

Rascunho para aprovação do Anderson (11/12/2026). Nada implementado. Alvo: staging primeiro.

## Problema e resultado

O escritório quer emitir o CT-e e faturar mandando os números das notas no grupo de WhatsApp, sem abrir o painel.

A spec 144 já emite CT-e e fatura por conversa, mas **só pelo canal da Meta**, num chat individual e com menu passo a
passo. Os detalhes estão em "O que já existe" abaixo. Hoje nenhum caminho do Evolution chega ao fluxo de emissão:
`main.ts:2698–2703` registra no Evolution só as ações de despesa, e a 281 deixou "comando por menu no Evolution" para
uma spec futura. É também o Evolution que vocês usam e o único que fala em grupo. E o grupo que o bot reconhece hoje é
só o do motorista (`fleet_driver_whatsapp_groups`).

O resultado são duas coisas:

- **Emitir:** num grupo do escritório cadastrado no painel, alguém marca o bot com os números das notas
  (`@bot emitir 1520-1540, 1601`). O bot responde com a prévia: o que vira CT-e, o que fica de fora e por quê.
  Quem pediu confirma, e o bot emite os lotes de CT-e pelos mesmos casos de uso do painel.
- **Faturar:** quando os CT-e saem, o bot posta o resultado e **oferece a fatura**. Quem pediu escolhe o vencimento e
  confirma.

## O que já existe e não se refaz

| peça                                                                  | onde                                                                                                               |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Pedido congelado com digital, TTL de 15 min e dono                    | `whatsapp_command_requests`, `confirm-document-selection.use-case.ts:106,175`                                      |
| Diário de passos por grupo, idempotência derivada do pedido           | `whatsapp_command_documents`, `domain/issuance-idempotency.policy.ts`                                              |
| Volumetria e classificação CT-e × NFS-e × bloqueadas                  | `preview-document-selection.use-case.ts:120–135`, `domain/issuance-volumetry.policy.ts`                            |
| Criar e emitir lote de CT-e (`create` → `issue`, que já faz o submit) | `cte-batch.use-case.ts:56`, `cte-issuance.use-case.ts:354`                                                         |
| Fatura por tomador, por procuração, com a membership revalidada       | `settle-whatsapp-command.use-case.ts:377–470`, `billing.use-case.ts:130`                                           |
| Entrada de grupo pelo Evolution, `@lid` traduzido, resposta no grupo  | `evolution-group-inbound.service.ts`, `evolution-group-identity.service.ts:86`, `evolution-group-reply.gateway.ts` |
| Um grupo tem um dono só, entre todas as tabelas de grupo              | `database/whatsapp-group-identity.support.ts:17` (`lockWhatsappGroupIdentity`)                                     |
| Escolher o grupo numa lista da instância                              | `GET /contractor-occurrence-channels/whatsapp-groups` (`settings.manage`)                                          |

## Decisões

### D1 — Qualquer pessoa do grupo pode pedir (Anderson, 11/12/2026)

A credencial é **o grupo**, não a pessoa: quem estiver no grupo cadastrado pode mandar o comando. O alerta foi feito e
aceito na conversa de 11/12/2026. Quem um administrador do grupo adicionar, mesmo por engano, passa a emitir CT-e.
Um CT-e indevido não some: precisa ser cancelado dentro do prazo.

As três travas abaixo (D2, D3, D4) são o preço dessa decisão e não são opcionais.

### D2 — Trava 1: só funciona o grupo cadastrado no painel, e ele age em nome de um responsável

- O grupo do escritório é cadastrado em Configurações, por quem tem `settings.manage`. Grupo não cadastrado é ignorado
  em silêncio (`unknown_group`, como hoje).
- O cadastro escolhe um **usuário responsável**, e tudo o que o grupo faz é **por procuração em nome dele**. É o molde do
  D6 da 144, com a mesma revalidação: a membership do responsável tem de estar ativa e ter `cte.manage` e `cte.submit` na prévia e na
  confirmação, e `billing.create` na fatura. Responsável suspenso ou sem permissão faz o grupo responder "grupo sem
  responsável ativo, avise o administrador" e não emite nada.
- Motivo: todo o produto registra o autor por `actor_user_id` (`cte_batches.operator_user_id`,
  `billing_invoices.actor_user_id`, `whatsapp_command_requests.actor_user_id`, todos `not null`). Inventar um autor
  "grupo" seria mexer no modelo de autoria de todas essas tabelas. O responsável mantém o modelo e dá a quem cadastra
  um botão de desligar: tirar a permissão dele para o grupo inteiro.
- O cadastro tem **ligado/desligado**. Desligar para o grupo na hora, inclusive pedidos com prévia aberta.
- Um grupo cadastrado como escritório não pode ser também de motorista nem de contratante (`lockWhatsappGroupIdentity`).

### D3 — Trava 2: o número de quem pediu fica gravado em toda emissão e fatura

- O pedido (`whatsapp_command_requests`) ganha o canal (`meta_direct` | `evolution_group`), o `group_jid` e o
  **telefone de quem pediu** (só dígitos, o que a tradução do `@lid` devolveu). O telefone de quem confirmou fica no
  mesmo registro (D4 garante que é o mesmo).
- Cada lote de CT-e e cada fatura do pedido já ficam ligados a ele pelo diário (`whatsapp_command_documents.document_id`).
  O painel mostra, no detalhe do lote e da fatura, "pedido pelo WhatsApp, grupo <nome>, por +55 …". Assim o número
  aparece onde o documento é consultado, sem coluna nova em `cte_batches` nem em `billing_invoices`.
- Mensagem cujo `@lid` não foi traduzido em número é recusada (`identity_unavailable`, como hoje). Sem número não há
  rastro, então não há pedido.
- O telefone é dado pessoal: aparece só para quem já vê o lote ou a fatura e nunca entra em log como texto livre
  (só o id do pedido).

### D4 — Trava 3: só quem pediu confirma, e a prévia vale 15 minutos

- A confirmação só é aceita se o telefone de quem responde for **o mesmo** gravado no pedido. A conferência atual por
  `actorUserId` (`confirm-document-selection.use-case.ts:175–182`) não basta aqui, porque o ator é sempre o responsável.
  O canal de grupo confere também o telefone.
- Outra pessoa que responder "sim" recebe "só quem pediu pode confirmar". O pedido continua aberto para o dono.
- A prévia expira em 15 minutos (`ISSUANCE_PREVIEW_TTL_MINUTES`). Confirmação vencida responde "prévia expirada, mande
  o comando de novo".
- A confirmação cita o código curto do pedido (`sim 4F7K`). Com dois pedidos abertos no grupo, um "sim" solto não pode
  confirmar o pedido errado. Um pedido aberto por pessoa: um comando novo da mesma pessoa substitui a prévia anterior,
  que expira.
- Responder sem marcar o bot é aceito só para quem tem pedido aberto, com a regra `owner_reply` que já existe.

### D5 — O comando é uma mensagem só, com números e faixas

- Forma: `@bot emitir <lista>`. A lista aceita números (`1601`), faixas (`1520-1540`) e separadores (vírgula, espaço,
  quebra de linha). Limite de 500 notas por comando e faixa de no máximo 500 números. Acima disso o bot pede para
  dividir.
- **Número de NF-e sozinho é ambíguo** (o D4 da 144 escolheu emitente + série por isso). Aqui a ambiguidade é resolvida
  depois, não antes: o bot procura os números entre as notas já cadastradas da empresa que ainda não têm CT-e. Achou uma
  nota só para cada número, segue. Se um número casa com notas de mais de um emitente ou série, a prévia lista esses
  números à parte e pede o emitente (`emitir 1520-1540 emitente 2`, com o índice da lista que o bot mostrou). Nenhuma nota
  ambígua entra sem escolha.
- Opcional na mesma mensagem: `série 1`, `emitente <índice>`.
- Número que não existe, nota que já tem CT-e autorizado, nota cancelada ou com bloqueio da volumetria: aparece em
  "fora" com o motivo, como na 144 (até 10 números por motivo, "e mais K").
- Qualquer outra mensagem que marque o bot sem `emitir` responde com uma linha de ajuda. Texto livre nunca muda estado
  (D8 da 144).

### D6 — Só CT-e; a fatura é oferecida no fim do lote

- **Este canal emite só CT-e.** Nota cujo perfil de emissão sai como NFS-e aparece na prévia em "fora — emitir NFS-e pelo
  painel". A NFS-e tem tomador, período e prefeitura, e o pedido do escritório foi CT-e. Ampliar é spec própria.
- A emissão é assíncrona, como no D6 da 144. O bot responde na hora "enviado, aviso quando a SEFAZ responder" e posta o
  resumo quando todos os CT-e do pedido chegam a estado final ou depois de 2 horas: autorizados, rejeitados com motivo e
  pendentes.
- **A fatura não é automática aqui** (diferença para a 144, decisão do Anderson: "se for emissão de CT-e em lote, já
  oferece fatura no final"). Com pelo menos um CT-e autorizado, o resumo termina oferecendo a fatura: "Faturar os N CT-e
  autorizados? Responda `faturar 4F7K 15` (vencimento 7, 15 ou 30 dias)".
- A oferta segue as mesmas travas: só quem pediu responde, ela vale 24 horas e o responsável é revalidado com
  `billing.create`. Uma fatura por tomador, só com os CT-e autorizados do pedido, chave `…:billing:<takerTaxId>` (já
  existe).
- Sem resposta em 24 horas, a oferta vence e os CT-e ficam para faturar pelo painel, como qualquer CT-e autorizado.
- Depois da fatura, o bot posta o número, o tomador, o valor e o vencimento de cada fatura.

## Fora do escopo

- NFS-e por este canal (D6).
- Grupo pela API oficial da Meta: ela não fala em grupo.
- Autorizar por pessoa (número vinculado em `user_whatsapp_phones`). É a evolução natural do D3, sem refazer nada, e fica
  para quando o Anderson decidir.
- O código do app da spec 147, que ainda não está implementada. Esta spec não depende dela.
- Cancelar ou corrigir CT-e pelo grupo.

## Histórias priorizadas

### P1 — Emitir por números

**Given** o grupo "Escritório" está cadastrado e ligado, com responsável ativo que tem `cte.manage` e `cte.submit`
**When** alguém do grupo manda `@bot emitir 1520-1525, 1601`
**Then** o bot responde no grupo com a prévia (6 notas viram 2 lotes de CT-e, 1 fora "já tem CT-e") e o código do pedido.
**When** a mesma pessoa responde `sim 4F7K` em até 15 minutos
**Then** os lotes são criados e emitidos em nome do responsável, o pedido grava o telefone dela e o bot responde "enviado".

### P1 — Só quem pediu confirma

**Given** um pedido aberto de A **When** B responde `sim 4F7K` **Then** o bot responde "só quem pediu pode confirmar" e
nada é emitido.

### P1 — Grupo não cadastrado ou desligado

**Given** um grupo que não está cadastrado (ou foi desligado) **When** alguém marca o bot com `emitir` **Then** nada
acontece no grupo não cadastrado, e o grupo desligado recebe "emissão por este grupo está desligada".

### P1 — Fatura oferecida no fim

**Given** um pedido com 5 CT-e autorizados e 1 rejeitado **When** o pedido liquida **Then** o resumo mostra os 5, o
rejeitado com motivo e a oferta da fatura.
**When** quem pediu responde `faturar 4F7K 15` **Then** sai uma fatura por tomador com os 5 CT-e, vencimento em 15 dias,
em nome do responsável, e o bot posta as faturas.

### P2 — Número ambíguo

**Given** a nota 1601 existe para dois emitentes **When** alguém pede `emitir 1601` **Then** a prévia lista os emitentes
e não inclui a 1601 até a pessoa mandar o comando com `emitente <índice>`.

### P2 — Rastro no painel

**Given** um lote e uma fatura criados pelo grupo **When** o operador abre o detalhe **Then** vê "pedido pelo WhatsApp,
grupo Escritório, por +55 …".

### P2 — Responsável perde a permissão

**Given** o responsável foi suspenso depois da confirmação **When** a fatura é pedida **Then** nada é faturado e o bot
responde "grupo sem responsável ativo".

## Requisitos funcionais

- RF1 Cadastro do grupo do escritório (listar grupos da instância, escolher, responsável, ligar/desligar, remover),
  `settings.manage`.
- RF2 A entrada de grupo do Evolution reconhece o grupo do escritório e despacha para o fluxo de emissão. O grupo de
  motorista continua igual.
- RF3 Leitor do comando `emitir` (números, faixas, `série`, `emitente`) como policy pura.
- RF4 Resolução de números em notas candidatas, com ambiguidade, inexistentes e já emitidas separadas.
- RF5 Prévia reaproveitando a classificação e a volumetria da 144, filtrada para CT-e.
- RF6 Pedido com canal, grupo, telefone de quem pediu e código curto. Confirmação conferindo o telefone e o TTL.
- RF7 Emissão pelo diário e pela idempotência da 144.
- RF8 Liquidação respondendo no grupo e oferecendo a fatura, sem faturar sozinha.
- RF9 `faturar <código> <dias>` com as mesmas travas.
- RF10 "Pedido pelo WhatsApp" no detalhe do lote e da fatura no painel.

## Requisitos não funcionais

- O envio pelo grupo respeita o intervalo da spec 289. O resumo vai numa mensagem só.
- O telefone não vai para log nem para Sentry, só o id do pedido.
- `companyId` vem do cadastro do grupo, nunca do texto.
- O Evolution fora do ar (spec 346) não perde pedido: o pedido fica no banco, e o painel continua sendo o caminho.

## Casos extremos e falhas

- Duas confirmações iguais (rede ruim, webhook repetido): a idempotência do pedido converge (144 D5).
- Mensagem editada ou apagada depois da prévia: vale o pedido congelado, não a mensagem.
- Comando com 0 notas válidas: a prévia diz que não há o que emitir e não abre pedido.
- O grupo é removido do cadastro com um pedido em `confirming`: a emissão em curso termina, a resposta é registrada e a
  oferta de fatura não é feita (fatura pelo painel).
- O bot é removido do grupo: o envio falha. O resultado fica no pedido e aparece no painel.
- `@lid` não traduzido: recusa, sem pedido (D3).

## Critérios de aceite

1. Grupo não cadastrado não gera pedido nem resposta.
2. Grupo desligado responde que está desligado e não gera pedido.
3. `emitir` com números e faixas gera a prévia certa, com os "fora" por motivo e os ambíguos à parte.
4. Só o telefone que pediu confirma; outro recebe a recusa e o pedido continua aberto.
5. Prévia vencida não emite.
6. Os lotes saem em nome do responsável, com o telefone de quem pediu no pedido.
7. Confirmar duas vezes não emite duas vezes.
8. O resumo oferece a fatura, e `faturar` gera uma por tomador só com os autorizados.
9. Responsável sem permissão bloqueia prévia, emissão e fatura.
10. O detalhe do lote e da fatura mostra a origem com grupo e telefone.

## Dúvidas

Nenhuma bloqueante. Defaults assumidos nesta redação, que o Anderson pode vetar antes da Fase 1:

- NFS-e fora deste canal (D6).
- Oferta de fatura válida por 24 horas (D6).
- Limite de 500 notas por comando (D5).
- Usuário responsável como autor por procuração (D2).
