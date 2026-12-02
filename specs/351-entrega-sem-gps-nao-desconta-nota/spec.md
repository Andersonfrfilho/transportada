# Spec 351 — Entrega sem GPS não desconta a nota do motorista

> 🤖 Modelo: `sonnet` (regra pura, leitura do repositório, testes) · `haiku` (docs)

## Problema

A nota do motorista é `max(0, 100 − penalidades)` nos últimos 90 dias (spec 159, ADR-0070). Uma foto de entrega conta como
`away` (longe) quando **a foto não tem posição** ou **o evento de entrega não tem posição** (`isAway` em
`delivery-proof-punctuality.policy.ts`; a D4c da spec 234 acrescentou: entrega do app sem posição é longe em todo cliente).

Caso real (02/12/2026): um motorista com 26 fotos nessa situação chegou à nota 0. A foto tinha posição; o que faltava era a
posição do **evento de entrega** (o app não conseguiu o GPS no toque). Sem a referência não existe distância para medir, e o
motorista foi punido por algo que a foto dele não provou nem desmentiu.

## Decisão do dono (02/12/2026)

- **Foto COM posição e evento de entrega SEM posição:** a distância não pode ser comparada, logo **não conta como longe**. A foto
  é julgada só pelo horário (`on_time` ou `late`).
- **Foto SEM posição continua `away`**, como hoje: o motorista não pode desligar o GPS do aparelho para fugir da regra.

## Decisões desta spec

- **D1 — Regra nova (fotos novas).** `isAway`: foto sem posição → longe; evento sem posição → **não** longe; as duas posições →
  distância contra o raio, como antes. Isto **revoga a D4c da spec 234** (entrega sem posição pune) e também a parte da D4b que
  punia o relógio corrigido sem posição. O relógio corrigido sem posição segue **ignorado** na referência de horário
  (referência = recebimento), então ninguém ganha pontualidade por alegar correção sem prova de lugar.
- **D2 — Histórico sem gravar dado.** `trip_delivery_proofs.punctuality` é gravada no envio da foto, então as linhas antigas
  continuam `away`/`late_and_away`. **Nada é regravado nem preenchido em produção.** A leitura da nota
  (`DrizzleDriverScoreRepository`) passa a aplicar `readProofPunctuality`: foto com posição + entrega sem posição → `away` vira
  `on_time` e `late_and_away` vira `late`. Foto sem posição, ou entrega com posição, mantém o valor gravado.
- **D3 — Uma leitura só.** `GET /fleet/drivers/:id/score` (painel), `GET /fleet/drivers` e `GET /me/trips/current` (app) usam
  o mesmo `computeResults`; a correção da D2 vale nos três sem código extra.
- **D4 — Limitação aceita.** Os selos de pontualidade da foto na tela da viagem e na revisão de canhoto leem a coluna gravada e
  seguem mostrando "longe" nas linhas antigas; só a **nota** é corrigida no histórico. Fotos enviadas depois do deploy já nascem
  certas. Não vale uma migration de dados de produção por um selo informativo.
- **D5 — Foto substituída.** A pontualidade gravada é a pior entre as fotos (spec 159 T11); a leitura da D2 olha a posição da
  foto atual. Uma foto antiga sem posição substituída por outra com posição pode ser perdoada na leitura. Aceito: caso raro e a
  favor do motorista.
- **D6 — Limitações aceitas (revisão independente, 02/12/2026).** (M1) O motorista pode negar a localização no toque de
  "entregue" e ainda enviar a foto com posição: a distância nunca é conferida nesse caso. (M2) A posição da foto vem do
  aparelho e, sem posição no evento, não há contra o que compará-la. O dono aceitou a regra em 02/12/2026 sabendo que foto sem
  posição continua penalizando. **Follow-up (não implementado aqui):** sinal de visibilidade sem punição — contagem, por
  motorista, de entregas `driver_app` sem posição, no painel.

## Fora do escopo

- Regravar `trip_delivery_proofs.punctuality` ou qualquer outro dado de produção.
- Mudar pesos, janela de 90 dias ou a regra da foto ausente.
- Remover o campo `isDeliveryRecordedByDriver` da porta de contexto (fica sem efeito; limpeza separada).

## Critérios de aceite

- **CA01** Foto com posição, evento sem posição, no prazo → `on_time`; fora da janela → `late` (qualquer canal, com ou sem relógio corrigido).
- **CA02** Foto sem posição → `away` (ou `late_and_away`), com ou sem posição no evento.
- **CA03** As duas posições longe uma da outra → `away`; no raio → `on_time`.
- **CA04** Linha gravada `away` com foto com posição e evento sem posição não tira pontos na nota; `late_and_away` tira só os pontos de `late`.
- **CA05** Linha `away` com foto sem posição, ou com evento com posição, continua tirando pontos.
- **CA06** As penalidades do painel (`readPenalties`) acompanham a nota.
