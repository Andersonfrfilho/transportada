# Feature 349 — O motorista envia o XML da nota ao cliente (rascunho para aprovação)

> Pedido do Anderson em 01/12/2026: o motorista, pelo app, deve poder mandar o XML da nota ao cliente, **pelo WhatsApp pedindo à assistente (bot)** ou **por e-mail/botão de compartilhar no app**; o app encaminha ao sistema, o sistema envia e **responde ao motorista que enviou**. Na **criação da rota** marcar se o cliente precisa receber o XML e para **quais e-mails**.
> Status: rascunho. Lido o que existe em `staging` (cadastro de contatos do cliente 279/281, bot 292/299/300/308, `nfe_documents.xml_object_id`). Nada implementado.

## Estado de hoje

- O XML da NF-e já fica guardado: `nfe_documents.xml_object_id` (objeto no storage, `xml_sha256`). O motorista não tem como pegá-lo nem mandá-lo.
- O cliente de entrega (`delivery_clients`) já tem contatos por **tipo** e **canal** (`delivery_client_contacts`: `purpose` ∈ boleto, invoice, finance, general; `channel` e-mail ou WhatsApp). A 279 já faz "o motorista envia o boleto ao cliente, escolhe os e-mails guardados ou digita um e guarda": é o molde desta feature.
- O bot atende motorista no grupo e no 1:1 (308) com menu numerado e uma mensagem por turno (300). Já existe pedido por texto com número de nota ("pedir boleto de novo 17234", 292 T7).
- A parada da viagem (`trip_stops`) é do cliente (197). Não existe marca "este cliente quer o XML" em lugar nenhum.

## Problema e resultado

Hoje, se o cliente pede o XML na porta, o motorista liga para o escritório. **Resultado:** o motorista pede em dois toques (app) ou numa frase (bot), o sistema manda o XML por e-mail aos destinatários certos, e **responde a quem pediu** que foi enviado (ou por que não foi). Na criação da rota o escritório já deixa marcado quais clientes precisam do XML e para quais e-mails, então o motorista não digita nada.

## Fora do escopo

- Envio por WhatsApp do XML ao cliente (o pedido fala em e-mail; o XML é arquivo e o canal do cliente é outro assunto).
- Envio automático ao **concluir** a entrega (o Anderson decidiu: só botão opcional). O automático é na **criação da viagem** (D12).
- XML de CT-e/MDF-e (só NF-e da parada).
- Mudar a importação de XML (301–307).

## Decisões propostas

- **D1 — Onde mora "quem recebe".** Contato novo do cliente: `purpose = 'nfe_xml'` em `delivery_client_contacts` (mesma tabela, mesmo limite de 10, mesma máscara). **Padrão no cadastro:** `delivery_clients.needs_nfe_xml boolean not null default false`. Nada de tabela paralela de e-mails.
- **D2 — Override por rota (pedido do Anderson).** Na criação da rota, cada parada mostra "Cliente precisa do XML" já preenchido pelo cadastro e os e-mails marcados. Mudar vale **só para aquela parada**: `trip_stops.nfe_xml_required boolean null` (nulo = segue o cadastro) e `trip_stop_nfe_xml_recipients (stop_id, contact_id | address)`. Quem edita pode marcar "guardar no cadastro do cliente" (grava D1). Marcado sem nenhum e-mail disponível: a rota salva, com aviso "sem e-mail para o XML", e o motorista ainda pode informar um na hora (D5).
- **D3 — Um caso de uso, três portas.** `SendNfeXmlToClient` recebe `(nota, parada, destinatários, quem pediu, canal de origem: app | whatsapp | painel, chave de idempotência)`. App, bot e painel só chamam ele. Anexa o XML guardado (nome `NFe<chave>.xml`, sem reescrever o conteúdo), envia pelo mesmo e-mail transacional das outras mensagens ao cliente. **Modelo do e-mail vem do módulo de notificações** (286): `nfe.xml-cliente`, assunto + corpo HTML + variáveis da lista fechada (nota, emitente, motorista, data), publicado em staging por script com simulação primeiro, versão nova, nunca `UPDATE`.
  **Template do e-mail (pedido do Anderson, 01/12; preview em `previews.html`, tela 6):** HTML na família visual dos modelos de ocorrência (272), assunto `NF-e {{nota}} — XML de {{emitente}}`; corpo: saudação neutra, uma frase ("segue em anexo o XML da NF-e {{nota}}, entregue por {{motorista}} em {{data}}"), caixa com nota, emitente, valor e chave de acesso, aviso de que o anexo é o arquivo original sem alteração, assinatura da transportadora e contato do escritório para dúvidas. Texto puro equivalente. Sem CPF/telefone do motorista nem link de rastreio. Variáveis só da lista fechada; modelo igual para envio automático (D12), do app, do bot e do painel.
- **D4 — Quem pode pedir (Anderson, 01/12).** O motorista da viagem que carrega a nota naquela parada, ou o escritório (painel) com a permissão que já envia mensagem ao cliente (mesma regra da 279). **Vale em qualquer status** da viagem e da nota (rascunho, em rota, entregue, devolvida…): não há trava por status. Única exceção que mantenho, a confirmar: nota **cancelada/denegada na SEFAZ** (149) mostra aviso e pede confirmação em vez de enviar calado. Nenhuma permissão nova.
- **D12 — Envio automático na criação da viagem (Anderson, 01/12).** Se o cliente da parada tem "precisa receber XML" (cadastro ou override da rota, D1/D2) e e-mails, o sistema envia o XML **sozinho quando a viagem é criada** (e, se uma nota entrar depois numa parada marcada, no vínculo dela), pelo mesmo `SendNfeXmlToClient`, ator `automation`, canal `auto`, mesma idempotência e registro (D7/D8). Sem e-mail ou sem XML: não envia, registra "não enviado" com motivo e o painel mostra. Não reenvia sozinho ao salvar de novo a rota. O botão do motorista/escritório continua valendo depois, para reenviar ou mandar a outro e-mail.
- **D13 — E-mail digitado com cadastro existente (Anderson, 01/12).** O motorista pode informar qualquer e-mail. Se o cliente já tem e-mail `nfe_xml`/cadastrado e o digitado é outro, o bot (e a folha do app) **avisa** ("o cliente já tem f**\*@bompreco.com.br cadastrado") e **pergunta se o envio vai também para o cadastrado\*\*: 1 - Cadastrado e o novo, 2 - Só o novo, 3 - Só o cadastrado. Nada é enviado antes da resposta. Tudo registrado (D8).
- **D5 — Destinatários.** Padrão: e-mails `nfe_xml` da parada (D2) → senão os do cadastro (D1) → senão `<dest><email>` da própria nota (se existir) → senão o motorista informa um. O motorista **pode informar um e-mail novo** e guardá-lo no cliente (como na 279). Sem lista aberta: máximo 5 destinatários por envio, formato validado, sem contatos de WhatsApp.
- **D6 — Resposta a quem pediu.** App: aviso na tela ("XML da NF 17234 enviado para 2 e-mails às 14:32") e a linha fica na nota. Bot: mensagem de confirmação ou de falha no mesmo chat de onde veio o pedido, no padrão da 300. Falha nunca é silenciosa e nunca reenvia sozinha.
- **D7 — Idempotência e limite.** Chave `nfe-xml:<nota>:<parada>:<hash dos destinatários>`: o mesmo pedido repetido devolve o resultado anterior ("já enviado às 14:32"). Reenvio ao mesmo conjunto só depois de falha ou com "enviar de novo" explícito, no máximo 3 envios por nota por dia.
- **D8 — Registro.** Tabela `nfe_xml_deliveries` (empresa, nota, parada, quem pediu e como, destinatários, resultado, hora, id do e-mail). Endereço em claro só na tabela e no corpo do POST; log, resposta e evento levam a forma mascarada (`maskEmailAddress`). Aparece na linha do tempo da viagem (158) com frase fixa.
- **D9 — Bot.** Frase livre reconhecida pela política de comandos do motorista (ex.: "enviar xml 17234", "mandar xml da nota 17234 para cliente"). Sem número: se a parada atual tem uma só nota, usa ela; senão pergunta por lista numerada. Sempre **confirma os destinatários** antes de enviar ("Mando o XML da NF 17234 para a**\*@loja.com.br? 1 Sim · 2 Outro e-mail · 3 Cancelar"). No 1:1 e no grupo igual (308 D1). **Grupo confirmado pelo Anderson (01/12):\*\* no grupo de motoristas o bot também envia quando o motorista pedir ou selecionar a opção no menu ("enviar XML" na lista da parada); responde no próprio grupo, só ao motorista que pediu, e o pedido vale só para notas da viagem daquele grupo.
- **D10 — App ("botão de compartilhar"), discreto (Anderson, 01/12: o botão não pode ser clicável por acidente).** Na nota da parada o envio **não** é botão primário: fica como item secundário (texto/contorno, ícone de compartilhar) dentro do menu "Mais ações" da nota, longe dos botões de entrega. Tocar abre a folha com e-mails marcados, "outro e-mail" + "guardar para este cliente"; o envio só acontece no botão **"Enviar para N e-mails"** da folha, que é a confirmação (um segundo passo, sem envio no primeiro toque). Fechar a folha cancela. O envio vai ao **sistema** (POST), não ao app de e-mail do celular. Offline: fila de eventos (226/227), aviso "vai sair quando houver sinal". Após enviado, o item vira "XML enviado às 14:32" (sem botão chamativo para reenviar).
- **D11 — Visual.** Só componentes padrão do design system (rótulo em cima, campo/seletor na altura padrão, Button, Dialog/folha de confirmação), igual às telas existentes. Prints claro/escuro, desktop/celular antes do PR; revisor independente confere antes do merge.

## Requisitos funcionais

- **RF1** Cadastro do cliente: marca "Precisa receber o XML" + lista de e-mails do tipo `nfe_xml` (painel).
- **RF2** Criação/edição da rota (rascunho e viagem ainda não saída): por parada, marca + e-mails + "guardar no cadastro" (D2).
- **RF3** Rota `POST /me/trips/:tripId/stops/:stopId/documents/:documentId/nfe-xml-delivery` (motorista) e a equivalente do painel; corpo estrito (destinatários por `contactId` ou `address`, `saveToClient`); leitura do estado no detalhe da parada (já enviado? para quem? quando? quem pode enviar?).
- **RF4** Envio com anexo, modelo `nfe.xml-cliente`, resultado `enviado | falhou | não enviado (motivo)`.
- **RF5** App: botão e folha (D10); estado "XML enviado em <hora> para <n> e-mails".
- **RF6** Bot: comando, escolha da nota, confirmação, resposta (D9).
- **RF7** Parada marcada como "precisa do XML": o app mostra "XML enviado automaticamente em <hora>" (ou "não enviado: <motivo>") e mantém o botão para reenviar.
- **RF8** Envio automático na criação da viagem (D12) e botão do painel em qualquer status (D4).

## Requisitos não funcionais

- Aditivo: colunas/tabelas novas com rollback que recusa rodar com linha gravada; nada muda no que existe.
- pt-BR e en; sem CNPJ/nome de cliente no código; sem e-mail em claro em log.
- O XML sai exatamente como guardado (hash conferido contra `xml_sha256` antes de anexar).

## Casos extremos e falhas

- Nota sem XML guardado (não deveria existir): "não consegui achar o XML, o escritório foi avisado", evento de alerta.
- E-mail devolvido (bounce): resultado vira `falhou` no registro e o escritório vê; o motorista é avisado se ainda estiver na parada.
- Motorista troca de parada/viagem terminada: pedido recusado (D4).
- Dois toques / dois chats: o segundo recebe "já enviado" (D7).
- Cliente com mais de uma nota na parada: pergunta qual, ou "todas" (envia um e-mail por nota, até 5).
- Bot sem confirmação em 10 minutos: pedido expira, nada é enviado.

## Critérios de aceite

- **CA01** Cliente marcado no cadastro: ao criar a rota, a parada nasce marcada com os e-mails dele.
- **CA02** Override na parada não altera o cadastro, a menos que "guardar" esteja marcado.
- **CA03** App: um toque envia aos e-mails marcados; o aviso e a linha na nota aparecem.
- **CA04** Bot: frase com número → confirmação → e-mail enviado → resposta no chat.
- **CA05** E-mail chega no Mailpit/staging com o anexo idêntico ao XML guardado.
- **CA06** Repetir o pedido não duplica; falha permite repetir.
- **CA07** Motorista de outra viagem e nota cancelada são recusados.
- **CA08** Criar viagem com cliente marcado e e-mail: o XML sai sozinho uma vez; sem e-mail, fica "não enviado" com motivo.
- **CA09** Escritório envia em viagem entregue; motorista em viagem em rota; nenhum bloqueio por status.
- **CA10** Prints no padrão visual, claro/escuro, desktop/celular.

## Dúvidas (preciso do Anderson)

1. ~~Cliente = destinatário?~~ **Respondida (01/12): sim, o cliente de entrega.**
2. **"Botão de compartilhar"**: assumi um botão dentro do app que manda o pedido ao sistema (D10). Se a ideia é o motorista **compartilhar um arquivo de fora do app** (menu Compartilhar do celular para o app), isso é outra tarefa (Share Target do PWA); me diga.
3. ~~Envio automático?~~ **Respondida (01/12): ao concluir não; só botão. Mas na criação da viagem, cliente com a configuração registrada recebe o XML automático (D12).**
4. ~~E-mail novo livre?~~ **Respondida (01/12): sim, pode digitar qualquer e-mail; se o cliente já tem e-mail cadastrado, o bot/app avisa e pergunta se envia também (ou só) ao cadastrado (D13).**
