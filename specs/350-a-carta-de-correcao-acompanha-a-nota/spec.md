# Spec 350 — A carta de correção acompanha a nota

> 🤖 Modelo: `opus` 🧠 (D1–D4, desenho das rotas e do PDF) · `sonnet` (API, PDF, painel, app, bot) · `haiku` (docs)

## Problema

A carta de correção eletrônica (CC-e, evento `110110`) de uma NF-e já é guardada: os dois trilhos de entrada (distribuição
DF-e e XML enviado por tela, e-mail ou WhatsApp) gravam o XML original no bucket e uma linha em `nfe_events` com
`xml_object_id` e `correction_text` (`writeEventWithStatus`, worker). Mas ninguém consegue **usar** a carta:

- o painel mostra só o texto, perdido no histórico de eventos; não há como baixar o XML nem imprimir;
- o app do motorista não sabe que a nota tem carta;
- o bot do WhatsApp não a entrega.

Caso real (02/12/2026, cliente piloto): a nota saiu com o transportador errado e o emitente fez carta de correção. Na estrada,
o DANFE diz outro transportador; a carta é o papel que explica isso numa fiscalização.

## Decisão do usuário (02/12/2026)

A carta fica junto da nota dela, e quando a nota tiver carta aparece um ícone para **ver e baixar** no **painel** e no
**app do motorista**; o **bot** também envia ao motorista quando ele precisar.

## Decisões desta spec

- **D1 — Qual carta vale.** Pela regra da CC-e, a carta de sequência maior substitui as anteriores (consolida todas as
  correções). A carta da nota é a linha de `nfe_events` com `event_type = '110110'` e **maior `event_sequence`** para
  `(company_id, target_access_key)`. As anteriores seguem no histórico de eventos; ver/baixar/enviar entregam só a vigente.
  A resposta informa `sequence` para quem precisar saber que houve outras.
- **D1b — Carta recusada não vale** (revisão T4.1, 02/12/2026). Entra na D1 só o `110110` com `status_code` nulo ou
  `135`/`136` (evento registrado). Uma carta recebida por envio com retorno de rejeição fica no histórico de eventos, mas
  nunca vira a carta vigente.
- **D2 — O que é "ver".** Um PDF da carta (DACCE) gerado na hora a partir do XML guardado, no mesmo desenho dos documentos
  auxiliares que já existem (`drawFiscalSheet`, como DACTE e DAMDFE): emitente, chave da NF-e, número/série, sequência,
  data do evento, protocolo, texto da correção e as condições de uso. Nenhum PDF é guardado (é derivado; o XML é a fonte).
  "Baixar" entrega o XML original (bytes como chegaram) e o PDF.
- **D3 — Quem vê.** Painel: `invoices.read`, escopo empresa (igual ao download do XML da nota). Motorista: `trip.read` +
  `findDriverReachableDocument` (só nota da própria viagem ativa, não solta; o resto é 404, sem id de viagem na rota,
  igual à 349 e ao MDF-e).
- **D4 — Como o ícone sabe.** A listagem de NF-e do painel e o retrato da viagem do motorista (`/me/trips/current`) ganham
  `correctionLetter: { sequence, occurredAt } | null` por nota (subconsulta pela D1, sem N+1).
- **D5 — Bot.** Item novo no menu do grupo do motorista (`GROUP_DRIVER_MENU`): "Carta de correção". Lista só as notas da
  viagem atual do motorista **que têm carta**; uma nota só pula a escolha. Envia o PDF (e o XML, como segundo arquivo) no
  grupo pelo `createEvolutionDocumentSender`. Nenhuma nota com carta → frase "Nenhuma nota desta viagem tem carta de
  correção." Envio proativo (sem o motorista pedir) fica **fora** desta spec.
- **D6 — Falha no armazenamento.** XML sumido do bucket ou ilegível: rota responde `404 NFE_CORRECTION_LETTER_NOT_FOUND`
  (painel/motorista) e o bot diz que não conseguiu montar a carta; nunca envia arquivo vazio. Log só com ids, nunca o XML.
- **D7 — Reenvio do XML de uma carta já guardada.** A importação por upload cria `stored_objects` com UUID novo e
  `onConflictDoNothing` sem reler o id existente; se o objeto já existir e o evento não, a FK de `nfe_events.xml_object_id`
  quebra. Corrigir igual à distribuição (reler o id no conflito), com teste.

## Fora do escopo

- Emitir carta de correção (é do emitente da NF-e, não da transportadora).
- Aplicar a correção aos campos da nota (texto livre; a nota fica como veio).
- Envio proativo da carta pelo bot e envio ao cliente por e-mail.
- Carta de correção de CT-e.

## Critérios de aceite

- **CA01** Nota com carta: a linha da listagem de NF-e do painel mostra o ícone "Carta de correção"; nota sem carta, não.
- **CA02** No painel, o ícone abre o diálogo com sequência, data, protocolo e texto, e os botões "Ver PDF" e "Baixar XML".
  O XML baixado é byte a byte o guardado (sha256 do `stored_objects`).
- **CA03** Com duas cartas (seq 1 e 2), tudo entrega a seq 2 (D1).
- **CA04** App do motorista: nota da parada com carta mostra o ícone; "Ver" abre o PDF, "Baixar/Compartilhar" entrega o
  PDF; nota de outra viagem → 404.
- **CA05** Bot: "Carta de correção" no menu do grupo, escolha da nota, PDF e XML chegam no grupo; sem carta → frase D5.
- **CA06** XML ausente no bucket → 404 com código, bot com frase de falha, nada enviado (D6).
- **CA07** Reimportar o XML de uma carta cujo objeto já existe não quebra (D7).
- **CA08** Prints claro/escuro, desktop/celular do painel e do app (regra `feature-review.md`).
