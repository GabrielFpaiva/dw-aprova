-- A renda declarada vira dado do cliente (spec 2026-09-28-documentos-em-duas-levas-design.md).
-- A coluna da jornada sai na 0041; aqui ela é copiada: CLT -> FORMAL, AUTONOMO -> INFORMAL.
-- Valor desconhecido na coluna antiga (varchar livre) não é copiado: o cliente fica sem renda.
CREATE TYPE "public"."tipo_renda" AS ENUM('FORMAL', 'INFORMAL', 'FORMAL_E_INFORMAL');--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "renda_tipo" "tipo_renda";--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "renda_valor_centavos" integer;--> statement-breakpoint
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_renda_check" CHECK ("cliente"."renda_valor_centavos" is null or ("cliente"."renda_tipo" is not null and "cliente"."renda_valor_centavos" > 0));--> statement-breakpoint
UPDATE "cliente" c SET "renda_tipo" = CASE j."tipo_renda" WHEN 'CLT' THEN 'FORMAL'::"tipo_renda" WHEN 'AUTONOMO' THEN 'INFORMAL'::"tipo_renda" END FROM "jornada" j WHERE j."cliente_id" = c."id" AND c."renda_tipo" IS NULL AND j."tipo_renda" IN ('CLT', 'AUTONOMO');