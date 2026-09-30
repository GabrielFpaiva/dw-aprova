CREATE TYPE "public"."estado_civil" AS ENUM('SOLTEIRO', 'CASADO', 'UNIAO_ESTAVEL', 'DIVORCIADO', 'VIUVO');--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "estado_civil" "estado_civil";