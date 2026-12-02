# Plano — Spec 351

Referências levantadas em `origin/staging` (02/12/2026). Specs do mesmo assunto lidas: 159 (nota do motorista), 234 (momento do
evento; D4b/D4c), 205 (registro tardio), 223 (baixa do escritório).

## O que já existe

- `src/trips/domain/delivery-proof-punctuality.policy.ts` — `classifyProofPunctuality`, `isAway`, `isDeliveryWithoutPositionAway` (D4c).
- `src/trips/application/attach-delivery-proof.use-case.ts` — chama a regra e grava `trip_delivery_proofs.punctuality`.
- `src/fleet/domain/driver-score.policy.ts` — `computeDriverScore` (pontos por `late`/`away`/`late_and_away`).
- `src/fleet/infrastructure/drizzle-driver-score.repository.ts` — lê o último `delivered` de cada nota + a foto, monta `DriverScoreDelivery`.
- `trip_stop_events.latitude/longitude` (evento) e `trip_delivery_proofs.latitude/longitude` (foto), ambas nulas juntas.

## Desenho

1. **Regra** (`delivery-proof-punctuality.policy.ts`): `isAway` devolve `false` quando só o evento não tem posição; remove
   `isDeliveryWithoutPositionAway` e o parâmetro `isDeliveryRecordedByDriver` da regra. O caso de uso deixa de passá-lo. O campo da
   porta de contexto (`findDeliveryContext`) permanece, sem efeito.
2. **Leitura do histórico** (mesmo arquivo): `readProofPunctuality({ stored, hasPhotoPosition, hasDeliveryEventPosition })`, pura.
3. **Repositório**: a subconsulta `last_delivery` ganha `has_position` (evento) e o select ganha `hasPhotoPosition` (foto); em
   `groupDeliveriesByDriver` a pontualidade passa por `readProofPunctuality`. Sem coluna nova, sem migration, sem escrita.

## Riscos

- Fraude: quem tira a foto sem posição continua `away`; quem tem foto com posição e GPS do evento falho passa a ser julgado só pelo
  horário. A janela de horário e o piso do relógio (spec 159 T11) seguem valendo.
- Selos antigos continuam "longe" (D4 da spec).
