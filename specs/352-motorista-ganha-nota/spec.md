# Spec 352 — O motorista ganha nota, não só perde

> 🤖 Modelo: `sonnet` (regra pura, SQL de leitura, configuração, testes) · `haiku` (docs, locales)
> Empilhada na spec 351 (PR #1057, ainda fora de `staging`): a regra de "foto pontual" aqui já é a corrigida por ela.

## Specs do mesmo assunto (lidas contra o código)

| Spec / ADR     | O que decidiu                                                                                                                                  | Situação aqui                                                                                 |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 159 / ADR-0070 | Nota = `max(0, 100 − penalidades)`, 90 dias, derivada na leitura, só `driver_app`, parâmetros por empresa em `company_delivery_proof_settings` | **Estendida**: nota = `clamp(0, 100, 100 − penalidades + ganhos)`; penalidade segue só do app |
| 234            | O momento do evento é o do toque; pontualidade da foto                                                                                         | Mantida                                                                                       |
| 294 / ADR-0113 | A parada segue saída → chegada → baixa; etapa pulada é marcada junto (`recorded_together`), fora de ordem pede confirmação                     | **Fonte do "fluxo na ordem"** (D3)                                                            |
| 351            | Foto com posição e entrega sem posição não é "longe" na nota                                                                                   | Pré-requisito: "foto pontual" lê `readProofPunctuality`                                       |

## Problema e resultado

A nota só desce: o motorista que usa o app, faz o fluxo certo e manda a foto no prazo e com localização termina igual ao que
nunca errou. O dono quer que **ganhe**: "utilização do app dá maior nota do que utilizar pelo WhatsApp, fazer o fluxo
corretamente, fotos pontuais com geolocalização" (02/12/2026).

Resultado: cada entrega avaliável rende pontos, por regra configurável por empresa; a nota segue de 0 a 100 (o ganho compensa
penalidade, nunca passa de 100) e o escritório vê, na ficha, o que somou e o que tirou.

## Decisões

- **D1 — Escala.** `score = clamp(0, 100, 100 − Σ penalidades + Σ ganhos)`. O teto 100 não muda; ganho serve para compensar.
- **D2 — Os quatro ganhos (por nota, na entrega mais recente da nota; mesmas regras de seleção da nota de hoje: foto
  obrigatória, janela de 90 dias, `score_effective_since`, nota não devolvida).** Padrões, todos por empresa (0 a 20):

  | Ganho (`kind`)            | Configuração                           | Padrão | Quando                                             |
  | ------------------------- | -------------------------------------- | ------ | -------------------------------------------------- |
  | `app_delivery`            | `app_delivery_bonus_points`            | 1      | entrega pelo app (`driver_app`)                    |
  | `ordered_flow`            | `ordered_flow_bonus_points`            | 1      | entrega do app com a parada feita na ordem (D3)    |
  | `punctual_photo`          | `punctual_photo_bonus_points`          | 1      | app: foto `on_time` **e** com posição própria      |
  | `whatsapp_punctual_photo` | `whatsapp_punctual_photo_bonus_points` | 1      | WhatsApp: foto `on_time` **e** com posição própria |

  Máximo por nota: app 3, WhatsApp 1. Ganho com valor 0 não entra no detalhamento.

- **D3 — "Fluxo na ordem" (só app).** A ordem não é gravada como fato à parte (a confirmação de fora de ordem do RF25 da 294 é
  transitória). O que fica gravado é `trip_stop_events.recorded_together` nas etapas puladas, e a confirmação "entreguei mesmo
  assim" também as marca junto (RF1). Logo, **a entrega está na ordem quando, na parada (`stop_id`) da última entrega da nota:
  (a) existe um evento `arrived` com `recorded_together = false` (chegada real), (b) não existe nenhum evento da parada com
  `recorded_together = true`, e (c) a entrega não é "Registrar entrega depois" (`late_registration = false`).** Sem coluna nova.
  Julgamento por **parada**: uma parada com várias notas dá o mesmo veredito a todas. Entrega anterior à 294 (sem chegada
  gravada) não ganha este bônus — sem retroatividade para a ordem, mas as demais regras valem.
- **D4 — Foto pontual com posição.** `punctuality = on_time` depois de `readProofPunctuality` (351) **e** latitude/longitude da
  foto preenchidas. Foto sem posição já é `away` desde a 234; a exigência explícita é do dono.
- **D5 — Escopo de penalidade não muda.** O WhatsApp **não** passa a penalizar; só ganha (D2). O escritório e o `backoffice`
  seguem fora da nota. A nota continua `null` sem nenhuma entrega avaliável **do app** — entrega só pelo WhatsApp não cria nota.
- **D6 — Configuração.** Quatro colunas em `company_delivery_proof_settings` (só configuração geral, como as penalidades),
  `integer NOT NULL DEFAULT 1` com `CHECK between 0 and 20`. Migration aditiva; sem backfill (a nota é lida, nunca gravada).
  Editável na mesma tela das penalidades (Comprovante de entrega → Nota do motorista), `settings.manage`, validada com zod 0–20.
- **D7 — Detalhamento.** `GET /fleet/drivers/:id/score` ganha `gains: [{ kind, documentNumber, tripDocumentId, deliveredAt,
points }]` ao lado de `penalties` (aditivo). Sem coordenada. `GET /fleet/drivers` e `GET /me/trips/current` seguem só com
  o número, já somando ganhos (mesmo `computeResults`).
- **D8 — Compatibilidade e ordem de publicação.** O painel novo aceita a ficha com e sem `gains` e as configurações com e sem os
  quatro campos (usa o padrão); o painel antigo recusa `gains` (chaves estritas). **Painel antes da API.** O app do motorista só
  muda o texto da dica (nenhum contrato novo).

## Limitações aceitas

- **L1** — Hoje a mensagem de localização do WhatsApp não vira posição **da foto**; o `whatsapp_punctual_photo` tende a render
  pouco até o WhatsApp gravar posição na foto. A regra e a configuração ficam prontas.
- **L2** — O ganho `app_delivery` vale também para a entrega cuja foto obrigatória ainda não chegou; a penalidade de ausente
  (10) compensa. Quem quer o bônus só com foto zera o `app_delivery` e usa `punctual_photo`.
- **L3** — A nota do motorista que só tinha penalidades sobe no dia do deploy: o ganho é lido sobre os 90 dias já existentes
  (não há corte de ativação próprio — `score_effective_since` segue o da 159).

## Fora do escopo

- Gravar qualquer dado em produção; backfill.
- Mudar pesos de penalidade, janela de 90 dias ou o teto 100.
- Penalizar o WhatsApp.
- Selos nas telas do motorista por ganho (o app só mostra o número e a dica).

## Critérios de aceite

- **CA01** Entrega do app, na ordem, com foto pontual e com posição → `app_delivery`, `ordered_flow`, `punctual_photo`.
- **CA02** Etapa marcada junto na parada, "Registrar depois", ou parada sem chegada real → sem `ordered_flow`.
- **CA03** Foto pontual sem posição própria, ou `late`/`away` → sem `punctual_photo`.
- **CA04** WhatsApp: só `whatsapp_punctual_photo`; nunca penaliza; só WhatsApp não cria nota.
- **CA05** Nota = `clamp(0, 100, 100 − penalidades + ganhos)`; ganho de 0 não aparece.
- **CA06** Valores vêm da configuração da empresa (0–20, zod; padrão 1); fora da faixa → `400`.
- **CA07** `GET /fleet/drivers/:id/score` traz `gains`; o painel mostra os ganhos por tipo e aceita a API sem eles.
