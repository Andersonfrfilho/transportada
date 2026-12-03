-- Spec 354 RF-B6: a aba Coletas do portal passa a ser decisão de cada contratante. Aditiva: uma coluna ligada por padrão
-- (cadastro novo mostra a aba) e o backfill que desliga quem nunca pediu coleta — quem já usa continua vendo.
ALTER TABLE "contractors" ADD COLUMN "show_pickups_in_portal" boolean DEFAULT true NOT NULL;--> statement-breakpoint
UPDATE "contractors" SET "show_pickups_in_portal" = false
  WHERE NOT EXISTS (SELECT 1 FROM "pickup_requests" WHERE "pickup_requests"."contractor_id" = "contractors"."id");
