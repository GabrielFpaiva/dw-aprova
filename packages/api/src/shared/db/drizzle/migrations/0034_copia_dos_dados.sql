ALTER TYPE "public"."tipo_evento_pedido_titular" ADD VALUE 'COPIA_GERADA';--> statement-breakpoint
ALTER TYPE "public"."tipo_evento_pedido_titular" ADD VALUE 'LINK_REENVIADO';--> statement-breakpoint
ALTER TYPE "public"."tipo_evento_pedido_titular" ADD VALUE 'LINK_COPIADO';--> statement-breakpoint
ALTER TYPE "public"."tipo_evento_pedido_titular" ADD VALUE 'COPIA_EXPIRADA';--> statement-breakpoint
ALTER TABLE "evento_pedido_titular" ALTER COLUMN "autor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "pedido_titular" ADD COLUMN "copia_chave_pdf" text;--> statement-breakpoint
ALTER TABLE "pedido_titular" ADD COLUMN "copia_chave_zip" text;--> statement-breakpoint
ALTER TABLE "pedido_titular" ADD COLUMN "copia_gerada_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pedido_titular" ADD COLUMN "copia_expira_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "evento_pedido_titular" ADD CONSTRAINT "evento_pedido_titular_autor" CHECK ("evento_pedido_titular"."autor_id" is not null or "evento_pedido_titular"."tipo"::text = 'COPIA_EXPIRADA');--> statement-breakpoint
ALTER TABLE "pedido_titular" ADD CONSTRAINT "pedido_titular_copia_inteira" CHECK (("pedido_titular"."copia_chave_pdf" is null and "pedido_titular"."copia_chave_zip" is null and "pedido_titular"."copia_gerada_em" is null and "pedido_titular"."copia_expira_em" is null) or ("pedido_titular"."copia_chave_pdf" is not null and "pedido_titular"."copia_chave_zip" is not null and "pedido_titular"."copia_gerada_em" is not null and "pedido_titular"."copia_expira_em" is not null));--> statement-breakpoint
ALTER TABLE "pedido_titular" ADD CONSTRAINT "pedido_titular_copia_so_de_copia" CHECK ("pedido_titular"."copia_chave_pdf" is null or "pedido_titular"."tipo" = 'COPIA');