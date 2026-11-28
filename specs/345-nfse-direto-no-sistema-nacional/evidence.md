# Evidência — spec 345

## T2.4 — rotas do provedor (28/11/2026)

- `GET/PUT /company-settings/nfse-provider` (`settings.manage`, escopo da empresa): corpo `.strict()` com `provider` ∈ `nacional | nota_rp`; resposta por lista branca (`provider`, `certificate{ready,expiresAt}`, `profiles{active,withoutNationalTaxation}`, `fiscalEnvironment`, `updatedAt`).
- Virar para `nacional` sem certificado `cte` ativo e válido: 422 `NFSE_CERTIFICATE_MISSING`, sem gravar nem auditar. Sem perfil fiscal: 409 `COMPANY_FISCAL_PROFILE_MISSING`. Auditoria `company-nfse-provider.changed` só na mudança, na mesma transação.
- Contrato: `test/companies/nfse-provider-settings.contract.ts`. Integração (Postgres 16 real, 6 testes verdes): `test/integration/nfse-provider-settings.integration.ts`.
- A instalação (`NFSE_NACIONAL_ENVIRONMENT`) vive só no worker; a tela mostra o ambiente do perfil fiscal e avisa que a produção real exige as duas travas.
