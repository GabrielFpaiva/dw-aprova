-- Conformidade e inconformidade (entrevista de 23/09, spec 2026-09-17-financiamento-caixa-design.md).
-- A Caixa devolve dois retornos, e conformidade encerra o processo bancário.
--
-- Dado antigo, convertido no lugar:
--   etapa APROVADO, CONTRATO_EMITIDO, CONTRATO_ASSINADO → CONFORME (encerrado)
--   etapa PENDENCIA                                      → INCONFORME
--   etapa RECUSADO, DESISTENCIA                          → CANCELADO (encerrado)
--   retorno EXIGENCIA           → INCONFORMIDADE com pendência (era o que ela fazia)
--   retorno RECUSA              → INCONFORMIDADE sem pendência
--   retorno APROVACAO, CONTRATO_EMITIDO → CONFORMIDADE
ALTER TABLE "processo_caixa" DROP CONSTRAINT "processo_caixa_encerramento_check";--> statement-breakpoint
ALTER TABLE "retorno_caixa" DROP CONSTRAINT "retorno_caixa_resolucao_check";--> statement-breakpoint
DROP INDEX "processo_caixa_negociacao_vivo_unico";--> statement-breakpoint
ALTER TABLE "retorno_caixa" ADD COLUMN "abre_pendencia" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "public"."processo_caixa" ALTER COLUMN "etapa" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "public"."retorno_caixa" ALTER COLUMN "tipo" SET DATA TYPE text;--> statement-breakpoint
UPDATE "processo_caixa" SET "etapa" = 'CONFORME', "encerrado_em" = coalesce("encerrado_em", "atualizado_em") WHERE "etapa" in ('APROVADO', 'CONTRATO_EMITIDO', 'CONTRATO_ASSINADO');--> statement-breakpoint
UPDATE "processo_caixa" SET "etapa" = 'INCONFORME' WHERE "etapa" = 'PENDENCIA';--> statement-breakpoint
UPDATE "processo_caixa" SET "etapa" = 'CANCELADO', "encerrado_em" = coalesce("encerrado_em", "atualizado_em") WHERE "etapa" in ('RECUSADO', 'DESISTENCIA');--> statement-breakpoint
UPDATE "retorno_caixa" SET "tipo" = 'INCONFORMIDADE', "abre_pendencia" = true WHERE "tipo" = 'EXIGENCIA';--> statement-breakpoint
UPDATE "retorno_caixa" SET "tipo" = 'INCONFORMIDADE', "abre_pendencia" = false WHERE "tipo" = 'RECUSA';--> statement-breakpoint
UPDATE "retorno_caixa" SET "tipo" = 'CONFORMIDADE', "abre_pendencia" = false WHERE "tipo" in ('APROVACAO', 'CONTRATO_EMITIDO');--> statement-breakpoint
DROP TYPE "public"."etapa_processo_caixa";--> statement-breakpoint
CREATE TYPE "public"."etapa_processo_caixa" AS ENUM('DOCUMENTOS_RECEBIDOS', 'SIMULACAO', 'AGUARDANDO_ASSINATURA', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'INCONFORME', 'CONFORME', 'CANCELADO');--> statement-breakpoint
ALTER TABLE "public"."processo_caixa" ALTER COLUMN "etapa" SET DATA TYPE "public"."etapa_processo_caixa" USING "etapa"::"public"."etapa_processo_caixa";--> statement-breakpoint
DROP TYPE "public"."tipo_retorno_caixa";--> statement-breakpoint
CREATE TYPE "public"."tipo_retorno_caixa" AS ENUM('CONFORMIDADE', 'INCONFORMIDADE');--> statement-breakpoint
ALTER TABLE "public"."retorno_caixa" ALTER COLUMN "tipo" SET DATA TYPE "public"."tipo_retorno_caixa" USING "tipo"::"public"."tipo_retorno_caixa";--> statement-breakpoint
CREATE UNIQUE INDEX "processo_caixa_negociacao_vivo_unico" ON "processo_caixa" USING btree ("negociacao_id") WHERE "processo_caixa"."etapa" in ('DOCUMENTOS_RECEBIDOS', 'SIMULACAO', 'AGUARDANDO_ASSINATURA', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'INCONFORME');--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_encerramento_check" CHECK (("processo_caixa"."etapa" in ('DOCUMENTOS_RECEBIDOS', 'SIMULACAO', 'AGUARDANDO_ASSINATURA', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'INCONFORME')) = ("processo_caixa"."encerrado_em" is null));--> statement-breakpoint
ALTER TABLE "retorno_caixa" ADD CONSTRAINT "retorno_caixa_pendencia_check" CHECK (not ("retorno_caixa"."tipo" = 'CONFORMIDADE' and "retorno_caixa"."abre_pendencia"));--> statement-breakpoint
ALTER TABLE "retorno_caixa" ADD CONSTRAINT "retorno_caixa_resolucao_check" CHECK (("retorno_caixa"."resolvido_em" is null and "retorno_caixa"."resolvido_por" is null) or ("retorno_caixa"."abre_pendencia" and "retorno_caixa"."resolvido_em" is not null and "retorno_caixa"."resolvido_por" is not null));
