-- Análise de crédito como etapa do processo (task 65, decisão 7 da reunião de 29/09).
--
-- A etapa nova `ANALISE_CREDITO` entra entre DOCUMENTOS_RECEBIDOS e SIMULACAO, e a terminal
-- `CREDITO_NAO_APROVADO` recebe o recusado e o condicionado. O resultado mora em quatro colunas do
-- processo, nulas até o registro; o processo de antes da task continua válido sem elas.
--
-- O tipo da etapa é recriado, como na 0039, e não estendido com `ADD VALUE`: o `drizzle-kit migrate`
-- roda tudo numa transação só, e o índice do processo vivo e o CHECK do encerramento citam a etapa
-- nova — valor acrescentado por `ADD VALUE` não pode ser usado na mesma transação.
-- Nenhum dado muda: nenhuma linha está nas etapas novas.
CREATE TYPE "public"."resultado_analise_credito" AS ENUM('APROVADO_30', 'APROVADO_25', 'RECUSADO', 'CONDICIONADO');--> statement-breakpoint
ALTER TABLE "processo_caixa" DROP CONSTRAINT "processo_caixa_encerramento_check";--> statement-breakpoint
DROP INDEX "processo_caixa_negociacao_vivo_unico";--> statement-breakpoint
ALTER TABLE "public"."processo_caixa" ALTER COLUMN "etapa" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."etapa_processo_caixa";--> statement-breakpoint
CREATE TYPE "public"."etapa_processo_caixa" AS ENUM('DOCUMENTOS_RECEBIDOS', 'ANALISE_CREDITO', 'SIMULACAO', 'AGUARDANDO_ASSINATURA', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'INCONFORME', 'CONFORME', 'CANCELADO', 'CREDITO_NAO_APROVADO');--> statement-breakpoint
ALTER TABLE "public"."processo_caixa" ALTER COLUMN "etapa" SET DATA TYPE "public"."etapa_processo_caixa" USING "etapa"::"public"."etapa_processo_caixa";--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "credito_resultado" "resultado_analise_credito";--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "credito_condicao" text;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "credito_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "credito_por" uuid;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_credito_por_usuario_id_fk" FOREIGN KEY ("credito_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "processo_caixa_negociacao_vivo_unico" ON "processo_caixa" USING btree ("negociacao_id") WHERE "processo_caixa"."etapa" in ('DOCUMENTOS_RECEBIDOS', 'ANALISE_CREDITO', 'SIMULACAO', 'AGUARDANDO_ASSINATURA', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'INCONFORME');--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_encerramento_check" CHECK (("processo_caixa"."etapa" in ('DOCUMENTOS_RECEBIDOS', 'ANALISE_CREDITO', 'SIMULACAO', 'AGUARDANDO_ASSINATURA', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'INCONFORME')) = ("processo_caixa"."encerrado_em" is null));--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_credito_check" CHECK (("processo_caixa"."credito_resultado" is null) = ("processo_caixa"."credito_em" is null) and ("processo_caixa"."credito_resultado" is null) = ("processo_caixa"."credito_por" is null) and ("processo_caixa"."credito_condicao" is not null) = coalesce("processo_caixa"."credito_resultado" = 'CONDICIONADO', false) and ("processo_caixa"."credito_condicao" is null or ("processo_caixa"."credito_condicao" = trim("processo_caixa"."credito_condicao") and char_length("processo_caixa"."credito_condicao") between 2 and 500)));--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_credito_etapa_check" CHECK (case "processo_caixa"."etapa" when 'DOCUMENTOS_RECEBIDOS' then "processo_caixa"."credito_resultado" is null when 'ANALISE_CREDITO' then coalesce("processo_caixa"."credito_resultado" in ('APROVADO_30', 'APROVADO_25'), false) when 'CREDITO_NAO_APROVADO' then coalesce("processo_caixa"."credito_resultado" in ('RECUSADO', 'CONDICIONADO'), false) else "processo_caixa"."credito_resultado" is null or "processo_caixa"."credito_resultado" in ('APROVADO_30', 'APROVADO_25') end);
