-- Copyright (c) 2026 Ada Technology. MIT License.
--
-- Spec 345: as empresas que já existem continuam na Nota RP. A migration anterior deu `nacional` de padrão
-- a todas, e isso fazia aplicá-la em produção ser a virada. O dono quer a virada separada: só depois da
-- primeira nota real de valor mínimo, empresa por empresa, pela tela de configurações (ou pelo `update`
-- do runbook § 5.53). Só dado, sem mudança de esquema: o padrão da coluna segue `nacional`, então a
-- empresa que nascer depois desta migration já nasce no Sistema Nacional. Em banco vazio (testes,
-- instalação nova) não toca em nada.
UPDATE "company_fiscal_profiles" SET "nfse_provider" = 'nota_rp';
