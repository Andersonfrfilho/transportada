# Roteiro da T6.1 — prova ponta a ponta em staging (spec 355)

Você executa, em **staging**, com um **grupo de teste** e notas de **homologação**. Cada passo diz o que mandar, o que
deve acontecer e o que anotar. Cole o resultado de cada critério em `specs/355-o-escritorio-emite-pelo-grupo/evidence.md`,
na seção "T6.1", com data. Só você marca a T6.1 como `[x]`.

Notação: `GRUPO` é o grupo de teste; `A` é o seu número (quem pede); `B` é um segundo número de teste que também está no
grupo; `BOT` é o número do chip do Evolution de staging. As consultas SQL são **só de leitura** (`select`), rodadas no
Postgres de staging; não cole telefone, jid ou CNPJ inteiros na evidência (use `****1234`).

## 0. Antes de começar

1. **Staging com o código da spec 355 publicado** e a migration aplicada (o `preDeployCommand` da API roda; ela é aditiva).
   O código entra no `main.ts` desligado por padrão para quem não cadastrou grupo: sem cadastro nada muda.
2. **Evolution de staging conectado** (`docs/runbooks/evolution-staging.md`, "Passos de rotina", passo 3): `GET
/company-settings/whatsapp-evolution/connection` deve dar `open`. Se estiver `close`, peça o QR de novo.
3. **Grupo de teste** no WhatsApp com o `BOT`, `A` e `B`. Nunca um grupo de cliente, motorista ou do escritório real.
4. **Responsável**: um usuário de teste da empresa com `cte.manage`, `cte.submit` e `billing.create`, ativo. Um segundo
   usuário de teste **sem** `cte.submit` (para o passo 9).
5. **Notas de homologação importadas** da empresa de teste, de um emitente só, com números conhecidos. Anote:
   - `1520` a `1525`: seis notas pendentes, perfil de emissão com saída **CT-e**;
   - uma delas já com CT-e autorizado (será o "já emitida" da prévia);
   - `1601`: nota existente em **dois emitentes** (ou duas séries), para a ambiguidade (AC3);
   - uma nota cujo perfil sai como **NFS-e** (para a prova de "NFS-e fora");
   - `9999999`: número que não existe.
6. **Ambiente fiscal da empresa de teste em HOMOLOGAÇÃO.** Confira antes de qualquer `sim`: Configurações → fiscal →
   ambiente = homologação. Se não estiver, **pare**: nada deste roteiro roda contra produção fiscal.
7. Abra três coisas lado a lado: o grupo no celular, o painel de staging (logado como dono) e uma conexão de **leitura**
   ao Postgres de staging.

Consulta-base para acompanhar o pedido (rode sempre que o roteiro disser "veja o pedido"):

```sql
select short_code, status, channel, billing_offer_status, billing_offer_expires_at,
       right(requester_phone, 4) as fim_telefone, created_at
  from whatsapp_command_requests
 where channel = 'evolution_group'
 order by created_at desc
 limit 5;
```

## 1. Cadastrar o grupo (RF1)

1. Painel → Configurações → **Grupo do escritório no WhatsApp**. Confira que o aviso "Atenção: o grupo é a credencial"
   está visível (D1).
2. **Cadastrar grupo** → escolha `GRUPO` na lista → escolha o responsável da etapa 0.4 → salvar.
3. Esperado: o grupo aparece com "Responsável: <nome>" e o interruptor "Ligado" marcado.
4. Tente cadastrar de novo o mesmo grupo: deve recusar com "Este grupo já está cadastrado como grupo do escritório."
5. Tente escolher como responsável o usuário **sem** `cte.submit`: o cadastro deve ser recusado (422).
6. Veja a linha: `select enabled, right(group_jid, 12) as fim_jid from office_whatsapp_groups;` — deve haver uma linha,
   `enabled = true`.

Anotar: print do bloco (vai junto da prova visual final, seção 14) e a saída da consulta.

## 2. AC1 — grupo não cadastrado não gera pedido nem resposta

Use um **segundo grupo** de teste (`GRUPO2`, com o bot, que **não** foi cadastrado).

- Mande em `GRUPO2`: `@bot emitir 1520-1525`.
- Esperado: **silêncio total** do bot. Veja o pedido: nenhuma linha nova. Nos logs da API (Railway, staging, filtro
  `whatsapp_evolution.webhook.received`): `groupIgnored` com `unknown_group` aumentou em 1.
- Anotar: a ausência de resposta (print do grupo) e a consulta sem linha nova.

## 3. AC2 — grupo desligado

1. No painel, desmarque "Ligado" do `GRUPO`. Confira `enabled = false` na consulta do passo 1.6.
2. Em `GRUPO`, de `A`: `@bot emitir 1520-1525`.
3. Esperado: o bot responde "🔒 A emissão por este grupo está desligada." e **não** abre pedido (consulta-base sem linha nova).
4. **Ligue de novo** o interruptor antes de seguir.

## 4. AC3 — a prévia certa, com os "fora" por motivo e os ambíguos à parte

Em `GRUPO`, de `A`: `@bot emitir 1520-1525, 1601, 9999999`.

Esperado, numa única mensagem do bot (padrão da spec 300):

- título "📋 Prévia da emissão" e "Pedido **XXXX**" (anote o código; abaixo é `4F7K`);
- "N CT-e para emitir" com o número certo (as notas pendentes da faixa, menos a já emitida);
- "Fora do pedido": **Já emitidas** (a nota com CT-e autorizado), **Não encontradas** (`9999999`), **Em mais de um
  emitente** (`1601`), e **NFS-e (emita pelo painel)** para a nota com perfil NFS-e, se estiver na faixa;
- a lista de emitentes com índice (`*1* - Nome · final 1234`) e a linha "Números: 1601";
- o fecho "responda `sim XXXX` em até 15 minutos. Só quem pediu confirma."

Conferir com a consulta-base: `status = 'previewed'`, `channel = 'evolution_group'`, `short_code` igual ao da mensagem,
`fim_telefone` = final do número de `A`.

Complementos (mande um por vez, de `A`; cada um substitui a prévia anterior de `A`):

- `@bot emitir 1601 emitente 1`: a 1601 entra na prévia; sem ela estar na lista de ambíguos.
- `@bot emitir 1601 emitente 7`: recusa "Esse emitente não existe", sem pedido novo.
- `@bot emitir 1520-9000`: recusa por faixa grande (acima de 500).
- `@bot emitir`: "Faltaram os números das notas".
- `@bot`: linha de ajuda; nenhum estado muda.

Anotar: print da prévia completa e consulta-base. Terminada a seção, deixe **uma** prévia de `A` aberta
(`@bot emitir 1520-1525, 1601` outra vez) e anote o código.

## 5. AC4 — só quem pediu confirma

1. Em `GRUPO`, de `B`: `sim 4F7K` (o código da prévia aberta de `A`).
2. Esperado: "🔒 Só quem pediu a emissão pode confirmar." O pedido segue `previewed` (consulta-base) e **nada** foi emitido
   (`select count(*) from cte_batches where created_at > now() - interval '5 minutes';` não cresceu).
3. De `B`, mande também `sim` solto (sem código) e `sim ZZZZ` (código que não existe): respostas "Faltou o código do
   pedido" e "Não achei esse código".

## 6. AC5 — prévia vencida não emite

1. Com uma prévia aberta, **espere 15 minutos** sem confirmar (ou, para não esperar, veja a observação abaixo).
2. De `A`: `sim <código>`.
3. Esperado: "⌛ Esse pedido venceu. A prévia vale 15 minutos." Nenhum lote criado. `status = 'expired'` na consulta-base.

Observação: como o relógio de staging é real, o jeito sem editar banco é esperar. **Não** altere linhas para acelerar.

## 7. AC6 e AC7 — emitir, em nome do responsável, e confirmar duas vezes não emite duas vezes

> **Irreversível.** Esta etapa emite CT-e (em homologação). CT-e autorizado só se cancela dentro do prazo legal, e o
> cancelamento é feito pelo painel, não pelo grupo. Confirme de novo que o ambiente é **homologação** (etapa 0.6) antes de
> mandar o `sim`.

1. De `A`: `@bot emitir 1520-1525` e anote o código (`4F7K`).
2. De `A`, **duas vezes seguidas, o mais rápido possível**: `sim 4F7K` e `sim 4F7K`.
3. Esperado:
   - a primeira responde "✅ Enviado. Aviso aqui quando a SEFAZ responder.";
   - a segunda responde "⏳ Esse pedido já está sendo enviado" ou "👍 Esse pedido já foi enviado" (**não** emite de novo);
   - painel: **um** lote de CT-e por emitente, não dois (`select count(*), operator_user_id from cte_batches where
created_at > now() - interval '15 minutes' group by operator_user_id;` — uma linha, o `operator_user_id` é o do
     **responsável** do grupo, não o seu);
   - o pedido: `status` passa por `dispatched`; `fim_telefone` é o de `A`.
4. Diário (leitura): `select document_kind, status, last_error_code from whatsapp_command_documents where request_id =
(select id from whatsapp_command_requests where short_code = '4F7K' order by created_at desc limit 1);` — uma
   linha por lote, sem duplicata.

Anotar: ids dos lotes, o `operator_user_id` e as duas respostas do bot.

## 8. AC8 — o resumo oferece a fatura e `faturar` gera uma por tomador

1. Espere a SEFAZ de homologação responder. A rotina de liquidação roda a cada 5 minutos.
2. Esperado no grupo: "📊 Resumo da emissão": autorizados (✅), rejeitados com motivo (❌) se houver, pendentes (⏳), e
   "💰 Faturar os N CT-e autorizados?" com a instrução `faturar 4F7K 15`. **Nenhuma fatura saiu sozinha**
   (`select count(*) from billing_invoices where created_at > now() - interval '30 minutes';` ainda 0 para este pedido).
3. Consulta-base: `billing_offer_status = 'offered'` e `billing_offer_expires_at` ≈ 24 h à frente.
4. De `B`: `faturar 4F7K 15`. Esperado: recusa "Só quem pediu...". Nada faturado.
5. De `A`: `faturar 4F7K 10`. Esperado: "Vencimento inválido. Escolha 7, 15 ou 30 dias."
6. De `A`: `faturar 4F7K 15`. Esperado: "🧾 Faturado.", uma linha por fatura (`Fatura NNN · tomador · R$ valor · vence em
dd/mm`). Painel: **uma fatura por tomador**, só com os CT-e **autorizados**, vencimento em 15 dias, autor = o responsável
   do grupo. `billing_offer_status = 'accepted'`.
7. De `A`, repita `faturar 4F7K 15`: "👍 Esses CT-e já foram faturados." Nenhuma fatura nova.

> **Irreversível** em parte: fatura criada não some; se estiver errada, é cancelada pelo painel (regra de faturamento).

Oferta vencida, sem esperar 24 h: a spec e o runbook permitem expirar a oferta à mão (ver o runbook, seção "Grupo do
escritório"), porém isso é **escrita** no banco de staging; faça só num pedido de teste e registre que foi feito. Depois
de expirada, `faturar` deve responder "⌛ A oferta de fatura venceu. Fature pelo painel."

## 9. AC9 — responsável sem permissão bloqueia prévia, emissão e fatura

Faça uma vez cada, em pedidos de teste separados, trocando o estado do responsável no painel (Configurações → usuários):

| Estado do responsável             | O que mandar                                                                   | Esperado                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| suspenso antes da prévia          | `@bot emitir 1520`                                                             | "🔒 Este grupo está sem responsável ativo." Nenhum pedido novo.                             |
| suspenso entre a prévia e o `sim` | abra a prévia, suspenda o responsável, `sim <código>`                          | recusa por responsável; nada emitido. Pedido não passa a `dispatched`.                      |
| sem `billing.create` na oferta    | com oferta aberta, tire `billing.create` do responsável, `faturar <código> 15` | "🔒 O responsável do grupo não tem permissão para faturar." Nada faturado.                  |
| trocado entre a prévia e o `sim`  | abra a prévia, troque o responsável (remover e cadastrar de novo), `sim`       | "⚠️ O responsável do grupo mudou desde a prévia. Nada foi emitido." (ou recusa equivalente) |

Devolva as permissões e reative o responsável ao terminar. Anotar uma linha por caso.

## 10. AC10 — o rastro no detalhe do lote e da fatura

1. Painel → detalhe do lote criado na etapa 7 → deve haver a linha "Pedido pelo WhatsApp, grupo <nome do grupo>, por +55 …"
   com o telefone de `A`.
2. Painel → detalhe de uma fatura da etapa 8 → mesma linha.
3. Um lote ou fatura **criado pelo painel** (sem pedido do grupo) não mostra a linha.
4. Pela rota (leitura, token de quem vê o lote): `GET /whatsapp-command-origins?kind=cte_batch&id=<uuid>` devolve
   `{ channel, groupName, requesterPhone, requestedAt }`; com `kind=billing_invoice&id=<uuid da fatura>` idem; id de outra
   empresa ou sem pedido devolve 404.
5. Nos logs da API e do worker (Railway, staging) durante todo o roteiro: **nenhum** telefone inteiro, jid, texto de
   mensagem. Busque por pelo menos 6 dígitos do número de `A` e de `B`: deve dar zero ocorrência.

Anotar: print do rastro no lote e na fatura (um por tela, ver seção 14) e o resultado da busca nos logs.

## 11. A única parte não confirmada em payload real: mensagem editada ou apagada

O desenho (D4 e "Casos extremos") diz que **vale o pedido congelado, não a mensagem**. O que nunca foi visto é o payload
real do Evolution para edição e apagamento de mensagem de grupo. Teste e registre o resultado como **observado**, não
presumido.

1. **Edição do comando.** De `A`: `@bot emitir 1520`. O bot responde com a prévia (código `X1`). Agora **edite** a mensagem
   de `A` (mude para `@bot emitir 1521`). Esperado: o bot **não** responde de novo e não abre pedido novo
   (consulta-base: continua uma linha para `X1`). Anote: houve resposta? houve linha nova? Se o Evolution entregar a
   edição como mensagem nova e o bot gerar prévia nova, **anote como defeito** (a prévia anterior de `A` fica `superseded`,
   o que ainda não emite nada, mas o comportamento tem que ser conhecido).
2. **Edição da confirmação.** Abra uma prévia, mande `sim <código>` com o código errado, **edite** para o código certo.
   Esperado: não confirma (a edição é ignorada). Anote.
3. **Apagar o comando depois da prévia.** Apague (para todos) a mensagem `@bot emitir ...` de `A`, depois mande
   `sim <código>`. Esperado: a confirmação **vale** (o pedido está congelado no banco) e emite. Anote.
4. **Apagar o `sim`** depois de enviado e antes da resposta do bot: o pedido já foi aceito; não deve reemitir nem cancelar.
   Anote o estado final.
5. Para cada item registre: o que foi feito, o que o bot respondeu, a linha do pedido e a contagem de lotes.

Se qualquer um dos itens reemitir ou duplicar lote, **pare e avise**: é bug de segurança da spec.

## 12. Custo extra de consulta por mensagem de grupo (`findOfficeGroup`)

Toda mensagem de grupo que chega ao Evolution agora consulta `office_whatsapp_groups` antes de olhar o grupo de motorista.
Meça o custo antes de promover.

1. Se o Postgres de staging tem `pg_stat_statements`: antes, `select calls, mean_exec_time, left(query, 90) from
pg_stat_statements where query ilike '%office_whatsapp_groups%' order by calls desc limit 5;` e anote `calls`.
2. Mande **20 mensagens** em `GRUPO2` (não cadastrado, sem marcar o bot). Elas são ignoradas, mas a consulta roda.
3. Repita a consulta: a diferença de `calls` deve ser **20** (uma consulta por mensagem, não várias) e `mean_exec_time`
   na casa de décimos de milissegundo (a tabela é pequena e tem índice `(company_id, group_jid)`).
4. Sem `pg_stat_statements`: use o tempo de resposta do webhook nos logs da API antes e depois (ou anote "não medido" e
   o porquê). Registre o número, não a sensação.

## 13. Queda do Evolution (spec 346)

1. Com um pedido de `A` em `previewed`, desconecte o aparelho do bot (aparelhos vinculados do celular do chip de teste) ou
   reinicie o serviço Evolution de staging (runbook, passo 4).
2. Esperado: o pedido **não se perde** (consulta-base mantém a linha), o painel continua funcionando, e o envio de
   resposta do bot falha sem derrubar a API (log `whatsapp_evolution…` com erro, sem texto de mensagem).
3. Reconecte (QR ou restart, runbook passos 3 e 4). Depois de conectado, mande `@bot emitir 1521` e confira que volta a
   responder. Mensagens enviadas ao grupo **durante a queda não se recuperam** (medido na 346): anote o que ficou sem
   resposta e confirme que o pedido que estava aberto antes da queda ainda confirma (se dentro dos 15 minutos).
4. Anotar: hora da queda, hora da volta, o que sobrou aberto.

## 14. Prova visual final (uma imagem por tela, só no fim)

Só quando todos os passos acima passaram. Para cada uma das duas telas novas, **uma imagem** (não uma bateria):

| Tela                                                            | Captura                                                                                                                   |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Configurações → Grupo do escritório no WhatsApp (aviso e lista) | uma imagem; escolha entre claro/escuro e desktop/celular a variação que mais pode quebrar (aviso longo em celular escuro) |
| "Pedido pelo WhatsApp…" no detalhe do lote (e da fatura)        | uma imagem; idem                                                                                                          |

Antes de capturar, confira por texto (sem imagem) as outras três combinações: sem texto cortado, sem rolagem horizontal
a 375 px, contraste legível no escuro. Anote o que viu em uma linha cada; capture só a variação que mais pode quebrar.
Nenhum telefone ou nome de pessoa real aparece na imagem: use o número de teste, mascarado.

## 15. Fechar

- Remova o grupo de teste do cadastro (Remover) e confirme na consulta do passo 1.6 que não sobrou linha.
- Devolva o responsável de teste ao estado normal e apague o grupo de teste do WhatsApp se não for mais usado.
- Marque o resultado de cada critério (AC1 a AC10), mais os passos 11, 12 e 13, em `evidence.md`.
- Só então marque T6.1 como `[x]` no `tasks.md`.

## O que NÃO fazer

- **Nenhuma emissão em produção.** Nada deste roteiro roda em produção: nem cadastro de grupo, nem `sim`, nem `faturar`.
- **Nenhum grupo real de cliente, de motorista ou do escritório.** Só os grupos de teste criados para isto.
- Nenhum ambiente fiscal de produção: se o painel não mostrar **homologação**, pare.
- Não acelerar prazo (15 minutos, 24 horas) editando linhas do banco, a não ser a expiração manual da oferta descrita na
  seção 8, em pedido de teste, registrada na evidência.
- Não colar telefone, jid de grupo, CNPJ, chave do Evolution ou o texto das mensagens em chat, log, PR ou evidência.
- Não confirmar pedido de outra pessoa nem repetir `sim` em pedido que não é seu fora dos passos 5 e 7.
- Não cancelar CT-e autorizado pelo grupo: não existe esse comando (fora do escopo); cancele pelo painel, dentro do prazo.
