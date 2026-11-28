# Evidência — spec 345

## T2.4 — rotas do provedor (28/11/2026)

- `GET/PUT /company-settings/nfse-provider` (`settings.manage`, escopo da empresa): corpo `.strict()` com `provider` ∈ `nacional | nota_rp`; resposta por lista branca (`provider`, `certificate{ready,expiresAt}`, `profiles{active,withoutNationalTaxation}`, `fiscalEnvironment`, `updatedAt`).
- Virar para `nacional` sem certificado `cte` ativo e válido: 422 `NFSE_CERTIFICATE_MISSING`, sem gravar nem auditar. Sem perfil fiscal: 409 `COMPANY_FISCAL_PROFILE_MISSING`. Auditoria `company-nfse-provider.changed` só na mudança, na mesma transação.
- Contrato: `test/companies/nfse-provider-settings.contract.ts`. Integração (Postgres 16 real, 6 testes verdes): `test/integration/nfse-provider-settings.integration.ts`.
- A instalação (`NFSE_NACIONAL_ENVIRONMENT`) vive só no worker; a tela mostra o ambiente do perfil fiscal e avisa que a produção real exige as duas travas.

## T4.1 — tela do provedor (28/11/2026)

- Painel "Provedor da NFS-e" no topo de NFS-e → Configuração (`settings.manage`): seletor do provedor, prontidão (certificado A1 e validade, perfis ativos sem o código nacional, ambiente do perfil fiscal), frase fixa de como voltar à Nota RP e confirmação antes de trocar. A tela só muda com a resposta da API (sem otimismo).
- Contratos: `apps/frontend-transportada/test/nfse-invoice/nfse-provider.contract.ts` (cliente, mapeamento 403/409/422, resposta estrita, bloqueios). Suíte do frontend verde (script `test`).
- Prints (claro/escuro, 1440 e 390) por `test/nfse-provider-prints.smoke.spec.ts` (fora da CI): pronto, sem certificado e confirmação.
