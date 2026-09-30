-- Triagem do lead e delegação ao correspondente (task 62, decisão 5 da supertask de 29/09): o resultado
-- da triagem (a lista de `TriagemDoLead`), a descrição (obrigatória no OUTRO), quem triou e quando, e a
-- delegação viva a um correspondente. Só colunas anuláveis, FKs, um índice e CHECKs que toda linha antiga
-- cumpre (todas com as colunas nulas); sem dado para converter.
-- Idempotente, como a 0050: pode ir à mão pelo pooler antes de a API do lote subir, e o migrate do fim do
-- lote a roda de novo sem efeito.
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "triagem" varchar(32);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "triagem_descricao" varchar(500);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "triada_por" uuid;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "triada_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "triagem_delegada_a" uuid;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "triagem_delegada_em" timestamp with time zone;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_triada_por_usuario_id_fk') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_triada_por_usuario_id_fk" FOREIGN KEY ("triada_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_triagem_delegada_a_usuario_id_fk') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_triagem_delegada_a_usuario_id_fk" FOREIGN KEY ("triagem_delegada_a") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lead_triagem_delegada_a_idx" ON "lead" USING btree ("triagem_delegada_a");--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_triagem_valida') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_triagem_valida" CHECK ("lead"."triagem" is null or "lead"."triagem" in ('NOME_LIMPO', 'NOME_SUJO', 'NOME_LIMPAVEL', 'CARTA_COM_OUTRO_CORRESPONDENTE', 'OUTRO'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_triagem_outro_exige_descricao') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_triagem_outro_exige_descricao" CHECK ("lead"."triagem" is distinct from 'OUTRO' or "lead"."triagem_descricao" is not null);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_triagem_tem_rastro') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_triagem_tem_rastro" CHECK ("lead"."triagem" is null or ("lead"."triada_por" is not null and "lead"."triada_em" is not null));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_delegacao_tem_data') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_delegacao_tem_data" CHECK (("lead"."triagem_delegada_a" is null) = ("lead"."triagem_delegada_em" is null));
  END IF;
END $$;
