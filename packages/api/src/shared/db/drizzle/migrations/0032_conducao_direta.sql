ALTER TYPE "public"."etapa_processo_caixa" ADD VALUE 'DESISTENCIA';--> statement-breakpoint
ALTER TYPE "public"."tipo_notificacao" ADD VALUE 'DESISTENCIA_AVISADA' BEFORE 'AVISO_LGPD';--> statement-breakpoint
ALTER TYPE "public"."tipo_notificacao" ADD VALUE 'NEGOCIACAO_CANCELADA' BEFORE 'AVISO_LGPD';--> statement-breakpoint
ALTER TABLE "processo_caixa" DROP CONSTRAINT "processo_caixa_encerramento_check";--> statement-breakpoint
DROP INDEX "processo_caixa_negociacao_vivo_unico";--> statement-breakpoint
CREATE UNIQUE INDEX "processo_caixa_negociacao_vivo_unico" ON "processo_caixa" USING btree ("negociacao_id") WHERE "processo_caixa"."etapa" in ('DOCUMENTOS_RECEBIDOS', 'SIMULACAO', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'PENDENCIA', 'APROVADO', 'CONTRATO_EMITIDO');--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_encerramento_check" CHECK (("processo_caixa"."etapa" in ('DOCUMENTOS_RECEBIDOS', 'SIMULACAO', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'PENDENCIA', 'APROVADO', 'CONTRATO_EMITIDO')) = ("processo_caixa"."encerrado_em" is null));