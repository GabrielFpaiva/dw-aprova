-- Envio do lead ao corretor com aceite em 5 minutos (task 63, decisão 6 da supertask de 29/09): a tabela
-- `envio_de_lead` (uma linha por envio; a situação é calculada na leitura, sem rotina), o responsável do
-- lead da captura (`lead.responsavel_id`, só enquanto não há cliente) e o tipo de notificação do envio.
-- Nada a converter: toda linha de `lead` fica com `responsavel_id` nulo e cumpre o CHECK.
-- Idempotente, como a 0050: o `migrate` do fim do lote pode rodá-la de novo sem efeito.
ALTER TYPE "public"."tipo_notificacao" ADD VALUE IF NOT EXISTS 'LEAD_ENVIADO';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "envio_de_lead" (
	"id" uuid PRIMARY KEY NOT NULL,
	"lead_id" uuid NOT NULL,
	"corretor_id" uuid NOT NULL,
	"enviado_por" uuid NOT NULL,
	"enviada_em" timestamp with time zone NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"aceita_em" timestamp with time zone,
	"recusada_em" timestamp with time zone,
	CONSTRAINT "envio_de_lead_uma_resposta" CHECK ("envio_de_lead"."aceita_em" is null or "envio_de_lead"."recusada_em" is null),
	CONSTRAINT "envio_de_lead_prazo" CHECK ("envio_de_lead"."expira_em" > "envio_de_lead"."enviada_em")
);
--> statement-breakpoint
ALTER TABLE "envio_de_lead" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "responsavel_id" uuid;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'envio_de_lead_lead_id_lead_id_fk') THEN
    ALTER TABLE "envio_de_lead" ADD CONSTRAINT "envio_de_lead_lead_id_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."lead"("id") ON DELETE no action ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'envio_de_lead_corretor_id_usuario_id_fk') THEN
    ALTER TABLE "envio_de_lead" ADD CONSTRAINT "envio_de_lead_corretor_id_usuario_id_fk" FOREIGN KEY ("corretor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'envio_de_lead_enviado_por_usuario_id_fk') THEN
    ALTER TABLE "envio_de_lead" ADD CONSTRAINT "envio_de_lead_enviado_por_usuario_id_fk" FOREIGN KEY ("enviado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_responsavel_id_usuario_id_fk') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_responsavel_id_usuario_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_responsavel_so_na_captura') THEN
    ALTER TABLE "lead" ADD CONSTRAINT "lead_responsavel_so_na_captura" CHECK ("lead"."responsavel_id" is null or "lead"."cliente_id" is null);
  END IF;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "envio_de_lead_lead_idx" ON "envio_de_lead" USING btree ("lead_id","enviada_em");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "envio_de_lead_corretor_sem_resposta_idx" ON "envio_de_lead" USING btree ("corretor_id") WHERE "envio_de_lead"."aceita_em" is null and "envio_de_lead"."recusada_em" is null;
