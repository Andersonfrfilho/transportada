# Evidência — Spec 351

Contrato antes do código: `test/trip-delivery-proof/punctuality-gps-off.contract.ts` reescrito (foto com posição + evento sem posição
→ `on_time`/`late`; foto sem posição → `away`; duas posições longe → `away`) e `test/integration/driver-score.integration.ts` com três
casos novos (histórico `away` perdoado, controles que continuam pesando, penalidades do painel).

## Gates (apps/api-transportada, Bun local 1.4.5 ≠ 1.3.14 do projeto)

- `bun run typecheck` (raiz, as sete apps) → sem erros.
- `bun run lint` (api) → `--max-warnings=0`, exit 0.
- `bun --env-file=../../.env.test run test` (contrato) → 16296 pass, 26 skip, 8 fail. Os 8 são `toll booth catalog repository`
  (`test/toll-booths/toll-booth-catalog-repository.integration.ts`, timeout de 5 s com a suíte toda em paralelo contra o Postgres local);
  isolado: 9 pass, 0 fail. Nada a ver com esta spec.
- `bun --env-file=../../.env.test test --timeout 120000 ./test/integration/driver-score.integration.ts ./test/integration/delivery-proof-gps-off.integration.ts`
  → 17 pass, 0 fail (CA01, CA04–CA06 contra o Postgres).
- Contratos ajustados à regra nova e verdes: `test/driver-trip/delivery-proof-clock-corrected.contract.ts`,
  `test/trip-delivery-proof/punctuality-clock-corrected.contract.ts`, `test/trip-schema/event-location-readers.contract.ts`
  (o repositório da nota entrou na lista fechada de leitores de posição só para "tem posição?", sem expor o ponto).

## Antes e depois

- Antes: foto com posição + entrega do app sem posição → `away` (D4c da 234), -5 pontos por entrega; 26 fotos levaram um motorista a 0.
- Depois: a mesma foto vale `on_time`/`late` conforme o horário. Linhas antigas gravadas `away`/`late_and_away` são lidas como
  `on_time`/`late` na nota (nada regravado). Foto sem posição continua `away`.

## Limitações aceitas

- Selos de pontualidade da foto nas telas (viagem, revisão de canhoto) leem a coluna gravada e seguem mostrando "longe" nas fotos antigas.
- `isDeliveryRecordedByDriver` continua na porta `findDeliveryContext`, sem efeito (limpeza separada).
- Frontends não foram tocados; seus testes não foram rodados.

## Revisão independente (02/12/2026)

Sem bloqueios. Aplicado: D6 na spec (limitações M1/M2 e follow-up), contrato puro de `readProofPunctuality` em
`punctuality-gps-off.contract.ts`, doc de `seedDelivery` de volta ao lugar, comentários da D4c atualizados, linha do selo no `CLAUDE.md`.

- Revisão: typecheck e lint ok; contratos `trip-delivery-proof` + `driver-trip` 706 pass, 0 fail; integração (driver-score, delivery-proof-gps-off) 17 pass, 0 fail.
