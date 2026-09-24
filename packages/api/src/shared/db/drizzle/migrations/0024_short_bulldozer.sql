ALTER TABLE "regra_operacional" DROP CONSTRAINT "regra_operacional_prazos_positivos";--> statement-breakpoint
ALTER TABLE "negociacao" ADD COLUMN "acesso_corretor_ate" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "regra_operacional" ADD COLUMN "acesso_apos_fim_dias" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
-- Escrito à mão: quem já encerrou ganha a data que a regra de hoje dá (30 dias depois do fim), para
-- ninguém ganhar nem perder acesso na virada. Tem de vir antes do CHECK abaixo.
UPDATE "negociacao" SET "acesso_corretor_ate" = "encerrada_em" + interval '30 days' WHERE "encerrada_em" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_acesso_do_corretor_no_encerramento" CHECK (("negociacao"."encerrada_em" is null) = ("negociacao"."acesso_corretor_ate" is null));--> statement-breakpoint
ALTER TABLE "regra_operacional" ADD CONSTRAINT "regra_operacional_prazos_positivos" CHECK ("regra_operacional"."lead_sem_contato_dias" between 1 and 365 and "regra_operacional"."processo_parado_dias" between 1 and 365 and "regra_operacional"."cliente_sem_contato_dias" between 1 and 365 and "regra_operacional"."acesso_apos_fim_dias" between 1 and 365);