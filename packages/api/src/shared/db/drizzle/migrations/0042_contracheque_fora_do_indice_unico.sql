-- A primeira leva de renda formal pede dois contracheques na mesma negociação (spec
-- 2026-09-28-documentos-em-duas-levas-design.md). O limite de dois é do IniciarAnexo.
DROP INDEX "documento_tipo_vivo_unico";--> statement-breakpoint
CREATE UNIQUE INDEX "documento_tipo_vivo_unico" ON "documento" USING btree ("cliente_id","tipo","negociacao_id") WHERE "documento"."situacao" in ('ENVIANDO', 'AGUARDANDO_REVISAO', 'APROVADO') and "documento"."negociacao_id" is not null and "documento"."tipo" <> 'CONTRACHEQUE';