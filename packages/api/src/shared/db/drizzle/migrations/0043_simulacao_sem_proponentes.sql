-- Spec 2026-09-28-simulacao-campos-opcionais: os proponentes saem do Hub, com os dados, e cada uma
-- das sete perguntas vira opcional sozinha.
DROP TABLE "simulacao_proponente" CASCADE;--> statement-breakpoint
ALTER TABLE "simulacao" DROP CONSTRAINT "simulacao_perguntas_check";
