CREATE TYPE "public"."origem_cliente" AS ENUM('APP', 'HUB');--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "origem" "origem_cliente" DEFAULT 'APP' NOT NULL;