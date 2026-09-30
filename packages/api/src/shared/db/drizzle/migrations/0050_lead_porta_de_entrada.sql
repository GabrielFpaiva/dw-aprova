-- Lead como porta de entrada de todo cliente (task 60, decisão 4 da supertask de 29/09): a origem
-- comercial (campanha, anúncio, link, corretor de origem) e o lead da captura, antes do CPF (sem
-- cliente, com nome e telefone). Só colunas anuláveis, um índice e dois CHECKs que toda linha antiga
-- cumpre (todas têm cliente); sem dado para converter.
-- Idempotente (review da #183): vai à mão pelo pooler ANTES de a API do lote subir (sem ela, o
-- IdentificarCliente dá 500 na primeira tela do app), e o migrate do fim do lote a roda de novo sem efeito.
ALTER TABLE "lead" ALTER COLUMN "cliente_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "campanha" varchar(120);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "anuncio" varchar(120);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "link" varchar(2000);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "corretor_origem_id" uuid;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "nome" varchar(120);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "telefone" varchar(20);--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_corretor_origem_id_usuario_id_fk') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_corretor_origem_id_usuario_id_fk" FOREIGN KEY ("corretor_origem_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lead_corretor_origem_id_idx" ON "lead" USING btree ("corretor_origem_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lead_captura_telefone_unq" ON "lead" USING btree ("telefone") WHERE "lead"."cliente_id" is null;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_tem_contato') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_tem_contato" CHECK ("lead"."cliente_id" is not null or ("lead"."nome" is not null and "lead"."telefone" is not null));
  END IF;
END $$;
