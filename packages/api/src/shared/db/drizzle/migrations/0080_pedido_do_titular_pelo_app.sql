ALTER TYPE "public"."canal_pedido_titular" ADD VALUE 'APP';--> statement-breakpoint
ALTER TABLE "evento_pedido_titular" DROP CONSTRAINT "evento_pedido_titular_autor";--> statement-breakpoint
ALTER TABLE "pedido_titular" ALTER COLUMN "registrado_por" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "evento_pedido_titular" ADD CONSTRAINT "evento_pedido_titular_autor" CHECK ("evento_pedido_titular"."autor_id" is not null or "evento_pedido_titular"."tipo"::text in ('COPIA_EXPIRADA', 'RECEBIDO'));--> statement-breakpoint
ALTER TABLE "pedido_titular" ADD CONSTRAINT "pedido_titular_registrado_por" CHECK (("pedido_titular"."registrado_por" is null) = ("pedido_titular"."canal"::text = 'APP'));