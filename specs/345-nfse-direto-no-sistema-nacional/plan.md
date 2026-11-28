# Plano — 345

1. **SDK** (feito): `NfseNacionalProvider`, DPS v1.01, assinatura XMLDSig, evento de cancelamento
   — `@adatechnology/fiscal-provider` 0.5.0.
2. **Banco**: `company_fiscal_profiles.nfse_provider` (aditiva, `rollback.sql`), backfill `nota_rp`
   para linhas existentes, default `nacional`.
3. **API**: resolve o provedor da empresa por emissão; credencial do nacional = certificado `cte`;
   grava `providerApiVersion = 'nacional'`; rota `GET/PUT /nfse-provider-settings` (`settings.manage`).
4. **Worker**: `nfse-nacional.client.ts` atrás de `NfseFiscalGateway` (issue/cancel/status/documents),
   `NfseCredentialAccess` ganha a variante de certificado; roteia pela tentativa.
5. **Frontend**: tela Configurações → Fiscal → NFS-e.
6. **Provas e virada**: staging (sem emissão real, ADR-0035), primeira nota real de valor mínimo sob
   aprovação, virada em produção com aprovação, runbook com o passo de volta.
