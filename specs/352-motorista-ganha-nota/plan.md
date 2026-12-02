# Plano — Spec 352

Referências levantadas em `origin/staging` + PR #1057 (02/12/2026). Specs lidas: 159, 234, 294, 351.

## O que já existe

- `src/fleet/domain/driver-score.policy.ts` — `computeDriverScore` (só penalidade).
- `src/fleet/infrastructure/drizzle-driver-score.repository.ts` — último `delivered` por nota, só `driver_app`; `readProofPunctuality` (351).
- `src/database/company-delivery-proof-settings.schema.ts` — penalidades por empresa; `trip_stop_events.recorded_together` (294).
- Painel: `TripDeliveryProofSettingsPanel` + `DeliveryProofPunctualityFields` (campos dirigidos por `DELIVERY_PROOF_PUNCTUALITY_FIELDS`);
  `DriverScoreSection` (ficha). App do motorista: só o número e a dica (`profile.scoreHint`).

## Desenho

1. **Regra** (`driver-score.policy.ts`): `DRIVER_GAIN_KIND`, `DriverGain`, `gains` no resultado; `DriverScoreDelivery` ganha
   `channel`, `hasPhotoPosition`, `isFlowInOrder` (opcionais, padrão `driver_app`/falso); `computeDriverScore` filtra as entregas
   avaliáveis, penaliza só as do app, soma os ganhos e fixa `clamp(0, 100)`.
2. **Leitura** (repositório): a consulta passa a aceitar `driver_app` e `whatsapp`; `buildFlowInOrderSql` (`exists` de chegada
   real, `not exists` de etapa junto, `late_registration` falso) por `stop_id` da última entrega.
3. **Configuração**: quatro colunas + CHECKs (nomes curtos: o Postgres corta identificador acima de 63 caracteres), migration
   `20261202210357_driver_score_gains` com rollback que recusa valor customizado; política, repositórios, zod e rota do `PUT`.
4. **API**: `serializeDriverScore` com `gains`.
5. **Painel**: quatro campos no mesmo grupo; validação tolerante (sem os campos = padrão); ficha com "Ganhos vigentes"; locales pt/en.
6. **App**: só `scoreHint` (pt/en).

## Riscos

- Ordem de publicação: painel antes da API (D8).
- A nota de todo motorista sobe no deploy (L3); avisar o dono antes de `main`.
- `recorded_together` por parada (D3): julgamento coletivo das notas da parada.
