ALTER TABLE "lead" ADD COLUMN "origem" varchar(16);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "observacao" varchar(500);--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_origem_valida" CHECK ("lead"."origem" is null or "lead"."origem" in ('INDICACAO', 'PLANTAO_LOJA', 'INSTAGRAM', 'FACEBOOK', 'WHATSAPP', 'SITE', 'OUTRO'));