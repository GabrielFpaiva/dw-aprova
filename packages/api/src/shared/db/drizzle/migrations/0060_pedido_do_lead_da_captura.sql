-- O pedido do titular do lead da página de captura (task 75): o titular é um cliente ou um lead sem
-- cliente, nunca os dois. `cliente_id` perde o NOT NULL e ganha a companhia de `lead_id`.
-- Nada a converter: todo pedido de hoje tem `cliente_id` e `lead_id` nulo, e cumpre o CHECK.
-- Idempotente, como a 0050: pode ir antes de a API subir e o `migrate` do fim do lote a roda de novo sem efeito.
ALTER TABLE "pedido_titular" ALTER COLUMN "cliente_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "pedido_titular" ADD COLUMN IF NOT EXISTS "lead_id" uuid;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pedido_titular_lead_id_lead_id_fk') THEN
    ALTER TABLE "pedido_titular" ADD CONSTRAINT "pedido_titular_lead_id_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."lead"("id") ON DELETE no action ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pedido_titular_um_titular') THEN
    ALTER TABLE "pedido_titular" ADD CONSTRAINT "pedido_titular_um_titular" CHECK (("pedido_titular"."cliente_id" is null) <> ("pedido_titular"."lead_id" is null));
  END IF;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pedido_titular_lead_idx" ON "pedido_titular" USING btree ("lead_id");
