# Tasks — 345

Uma task por vez; contrato vermelho antes do código; evidência em `evidence.md`.

## Fase 0 — Provas na restrita

- [x] **T0.1** Emissão (201) e cancelamento (201) — runbook § 5.52.
- [ ] **T0.2** Consulta `GET /nfse/{chave}`, DANFSe no ADN e eventos (helper `MODE=consulta`).
- [ ] **T0.3** Duplicidade de DPS (mesmo `nDPS`) e o que o provedor devolve.

## Fase 1 — Decisão

- [ ] **T1.1** ADR 0117 (aceito pelo dono) e respostas aos `[NEEDS CLARIFICATION]`.

## Fase 2 — Banco e API

- [ ] **T2.1** Contrato: coluna com default `nacional` (sem backfill), tabela espelhada de provedores API↔worker.
- [ ] **T2.2** Migration + `rollback.sql` (`make migration-test`).
- [ ] **T2.3** API resolve provedor por empresa, credencial = certificado, grava a tentativa.
- [x] **T2.4** Rotas `nfse-provider-settings` + auditoria.

## Fase 3 — Worker

- [ ] **T3.1** Contratos do cliente nacional (201, recusa, duplicidade, timeout, cancelamento).
- [ ] **T3.2** `nfse-nacional.client.ts` + roteamento por tentativa.
- [ ] **T3.3** Status pull e documentos do nacional (após T0.2).

## Fase 4 — Tela

- [x] **T4.1** Configurações → Fiscal → NFS-e; reviewer independente; prints.

## Fase 5 — Prova e virada (aprovação humana)

- [ ] **T5.1** Resolver a dúvida da CBS.
- [ ] **T5.2** Primeira nota real de valor mínimo.
- [ ] **T5.3** Virar a empresa para `nacional` em produção; runbook com o passo de volta.
