-- release: hold
-- D-35: o pedido do titular fica sem titular depois que o lead sem cliente é apagado, só encerrado. Muda um CHECK:
-- espera o Gabriel (docs/release-pipeline.md).
ALTER TABLE "pedido_titular" DROP CONSTRAINT "pedido_titular_um_titular";--> statement-breakpoint
ALTER TABLE "pedido_titular" ADD COLUMN "titular_apagado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pedido_titular" ADD CONSTRAINT "pedido_titular_um_titular" CHECK (("pedido_titular"."titular_apagado_em" is null and ("pedido_titular"."cliente_id" is null) <> ("pedido_titular"."lead_id" is null)) or ("pedido_titular"."titular_apagado_em" is not null and "pedido_titular"."cliente_id" is null and "pedido_titular"."lead_id" is null and "pedido_titular"."estado" in ('RESPONDIDO', 'RECUSADO')));