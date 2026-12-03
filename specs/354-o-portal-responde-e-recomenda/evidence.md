# Evidência — 354

Preencher por task: comando, resultado (pass/fail/skip), mutação provada e o vermelho que ela produziu, medidas e
prints. Nada de dado de cliente (nome, documento, cidade real de cliente) — usar "cliente piloto".

## Fase 0 — Decisões

- T0.1:

## Fase 1 — Correções

- T1.1 (03/12/2026): `ContractorNotBound.component.tsx` extraído; Resumo e lista usam o mesmo componente.
  Contrato novo `apps/frontend-client/test/reports/summary-not-bound.contract.ts` (no agregador `deliveries.contract.test.ts`).
  `bun run typecheck` ok · `bun run lint` ok · `bun run test` → 213 pass / 0 fail · `prettier --check` ok.
  Mutação: trocar `<ContractorNotBound title="Resumo" />` por `<p>x</p>` no Resumo → 1 fail ("usam o mesmo componente").
- T1.2 (03/12/2026): alvo `PortalTarget { tab, accessKey? }` em `main.tsx` (estado `target`); Resumo passa a chave do pino;
  `DeliveryList.page.tsx` recebe `initialAccessKey` + `onTargetConsumed` e abre por `openFromMap` (agora `useCallback`) quando a
  lista terminou de carregar; alvo limpo após abrir. `PortalHeader` só ganhou o tipo exportado. Contrato novo
  `test/deliveries/map-navigation.contract.ts`. typecheck ok · lint ok · `bun run test` → 216 pass / 0 fail · prettier ok.
  Mutação: trocar `onTargetConsumed()` por comentário na lista → contrato "a lista abre o alvo..." vermelho.
- T1.3 (03/12/2026): `automaticScopeLegend` (`mapStatus.service.ts`) + `<p className="map-panel__legend">` em
  `DeliveriesMapSection`; texto "Mostrando só as notas a caminho. Escolha uma situação para ver as outras." só no recorte
  automático (com nota a caminho e sem filtro). Contrato `test/deliveries/map-scope-legend.contract.ts` (com e sem nota a caminho).
  typecheck ok · lint ok · `bun run test` → 219 pass / 0 fail · prettier ok.
  Mutação: remover `&& !isFiltered` → contrato "sem nota a caminho, ou com filtro..." vermelho.
- T1.4: (rollback escrito)
- T1.5:
- T1.6: (pico de memória com 500 comprovantes em staging)
- T1.7:
- T1.8:
- T1.9: (login, renovação e logout nos três fronts em staging)
- T1.10: (aprovação do dono: data e forma)
- T1.11: (tabela de medidas do revisor de telas)

## Fase 2 — Relatório

- T2.1:
- T2.2:
- T2.3:
- T2.4:

## Fase 3 — Recomendações

- T3.1:
- T3.2:
- T3.3: (mutações do contrato negativo B2-SEG)
- T3.4:
- T3.5:

## Fase 4 — Assistente

- T4.1: (tabela de frases: N casam, N não casam; mutações)
- T4.2:
- T4.3:
- T4.4:
- T4.5: (caminho de envio é fila persistente? onde)
- T4.6:
- T4.7:
- T4.8:
- T4.9:

## Fase 5 — Publicação

- T5.1: (p95 das rotas novas; prints finais)
- T5.2:
- T5.3:

## Escaladas de modelo

| Task | De → para | Motivo |
| ---- | --------- | ------ |
