-- Provedor da NFS-e por empresa (spec 345, ADR 0117). Aditiva. O padrão é `nacional`, inclusive nas empresas
-- existentes (decisão do dono): aplicar esta migration em produção É a virada. O worker já precisa entender
-- `nacional` antes (publicar em etapas, ADR-0081 §9).
ALTER TABLE "company_fiscal_profiles" ADD COLUMN "nfse_provider" text DEFAULT 'nacional' NOT NULL;--> statement-breakpoint
ALTER TABLE "company_fiscal_profiles" ADD CONSTRAINT "company_fiscal_profiles_nfse_provider_check" CHECK ("nfse_provider" in ('nacional', 'nota_rp'));