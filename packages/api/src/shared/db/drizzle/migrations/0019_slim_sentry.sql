ALTER TYPE "public"."situacao_documento" ADD VALUE 'ABANDONADO';--> statement-breakpoint
DROP INDEX "documento_tipo_vivo_unico";--> statement-breakpoint
CREATE UNIQUE INDEX "documento_tipo_vivo_unico" ON "documento" USING btree ("cliente_id","tipo","negociacao_id") WHERE "documento"."situacao" in ('ENVIANDO', 'AGUARDANDO_REVISAO', 'APROVADO') and "documento"."negociacao_id" is not null;