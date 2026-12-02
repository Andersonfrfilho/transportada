# Plano — 353

API (`contractor-portal`): `contractor-delivery-period.policy.ts` (período, zod), `contractor-delivery-cursor.policy.ts`,
`contractor-delivery-stage.support.ts` (situação em SQL, ordem, condição de período), `contractor-delivery.query.ts`
(`listContractorDeliveryPage`, a função antiga fica para o bot), `contractor-delivery-summary.query.ts`,
`countContractorOpenOccurrences`, dois casos de uso e a rota `/client/me/delivery-summary`.

Portal (`frontend-client`): `deliveryPeriod.service.ts`, `PeriodSelector.component.tsx`, `useDeliveryPages`,
`useDeliverySummary`, "Carregar mais", Resumo lê o servidor.

Ordem de publicação (ADR-0081 §9): **API primeiro, portal depois** (o portal novo precisa da rota nova; o antigo
convive com a API nova). Sem migration.
