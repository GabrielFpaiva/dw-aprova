ALTER TYPE "public"."estado_lembrete" ADD VALUE 'ENVIANDO';--> statement-breakpoint
ALTER TABLE "visita_lembrete" ADD COLUMN "reivindicado_em" timestamp with time zone;