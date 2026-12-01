-- Autorização de conversa e ocorrência pelo portal (spec 348 T4b, D21). Aditiva: duas colunas com padrão
-- desligado, sem backfill — ninguém ganha conversa sem o escritório ligar o cliente e a conta.
ALTER TABLE "contractors" ADD COLUMN "portal_conversation_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "contractor_portal_bindings" ADD COLUMN "conversation_enabled" boolean DEFAULT false NOT NULL;