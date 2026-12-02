-- Copyright (c) 2026 Ada Technology. MIT License.
--
-- Spec 352 T1.1: o que a nota do motorista GANHA, por empresa — só aditivo. Quatro colunas inteiras com padrão 1 e um CHECK
-- de 0 a 20 em cada. Nenhuma linha existente muda de comportamento além do padrão de fábrica (a nota é lida, nunca gravada).
ALTER TABLE "company_delivery_proof_settings" ADD COLUMN "app_delivery_bonus_points" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "company_delivery_proof_settings" ADD COLUMN "ordered_flow_bonus_points" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "company_delivery_proof_settings" ADD COLUMN "punctual_photo_bonus_points" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "company_delivery_proof_settings" ADD COLUMN "whatsapp_punctual_photo_bonus_points" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "company_delivery_proof_settings" ADD CONSTRAINT "company_delivery_proof_settings_app_bonus_check" CHECK ("app_delivery_bonus_points" between 0 and 20);--> statement-breakpoint
ALTER TABLE "company_delivery_proof_settings" ADD CONSTRAINT "company_delivery_proof_settings_flow_bonus_check" CHECK ("ordered_flow_bonus_points" between 0 and 20);--> statement-breakpoint
ALTER TABLE "company_delivery_proof_settings" ADD CONSTRAINT "company_delivery_proof_settings_photo_bonus_check" CHECK ("punctual_photo_bonus_points" between 0 and 20);--> statement-breakpoint
ALTER TABLE "company_delivery_proof_settings" ADD CONSTRAINT "company_delivery_proof_settings_whatsapp_photo_bonus_check" CHECK ("whatsapp_punctual_photo_bonus_points" between 0 and 20);