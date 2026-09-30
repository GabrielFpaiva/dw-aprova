-- Envio do lead ao corretor com aceite em 5 minutos (task 63, decisão 6 da supertask de 29/09): a tabela
-- `envio_de_lead` (uma linha por envio; a situação é calculada na leitura, sem rotina), o responsável do
-- lead da captura (`lead.responsavel_id`, só enquanto não há cliente) e o tipo de notificação do envio.
-- Nada a converter: toda linha de `lead` fica com `responsavel_id` nulo e cumpre o CHECK.
-- Idempotente, como a 0050: o `migrate` do fim do lote pode rodá-la de novo sem efeito.
ALTER TYPE "public"."tipo_notificacao" ADD VALUE IF NOT EXISTS 'LEAD_ENVIADO';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "envio_de_lead" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ordem" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "envio_de_lead_ordem_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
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
-- A ordem de nascimento (review do Codex na #189). Em produção a tabela nasce com a coluna, e isto não faz
-- nada. ATENÇÃO: o `drizzle-kit migrate` NÃO roda esta migration de novo num banco que já registrou a
-- primeira versão dela (o `when` é o mesmo); banco de desenvolvimento nessa situação roda este arquivo à mão
-- (é idempotente) ou é recriado do template. Rodado à mão, as linhas que já existiam ganham a `ordem` na
-- ordem física da tabela, não pela `enviada_em` (só importa em banco de teste).
ALTER TABLE "envio_de_lead" ADD COLUMN IF NOT EXISTS "ordem" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "envio_de_lead_ordem_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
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
-- O último envio do lead pela ordem de nascimento; os sem resposta do corretor com o prazo, que corta os
-- expirados (que nunca ganham resposta) da busca da B02 (review do Codex na #189). Os dois índices da primeira
-- versão desta migration saem de quem a rodou.
DROP INDEX IF EXISTS "envio_de_lead_lead_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "envio_de_lead_corretor_sem_resposta_idx";--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "envio_de_lead_lead_ordem_idx" ON "envio_de_lead" USING btree ("lead_id","ordem");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "envio_de_lead_corretor_prazo_sem_resposta_idx" ON "envio_de_lead" USING btree ("corretor_id","expira_em") WHERE "envio_de_lead"."aceita_em" is null and "envio_de_lead"."recusada_em" is null;
--> statement-breakpoint
-- O responsável do lead da captura só em nome de corretor ativo (review da #189), como a carteira da 0038:
-- a saída do corretor e o aceite de um envio podem correr juntos, e o `exigir_corretor_ativo` relê o
-- usuário com `for share` no momento da gravação. Função própria porque a coluna é `responsavel_id`.
CREATE OR REPLACE FUNCTION exigir_responsavel_ativo() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM usuario
		WHERE id = NEW.responsavel_id AND ativo AND papel = 'CORRETOR'
		FOR SHARE
	) THEN
		RAISE EXCEPTION 'lead em nome de corretor inativo ou que não é corretor: %', NEW.responsavel_id
			USING ERRCODE = 'check_violation';
	END IF;
	RETURN NEW;
END
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS lead_responsavel_ativo_ins ON lead;--> statement-breakpoint
CREATE TRIGGER lead_responsavel_ativo_ins BEFORE INSERT ON lead FOR EACH ROW
	WHEN (NEW.responsavel_id IS NOT NULL) EXECUTE FUNCTION exigir_responsavel_ativo();--> statement-breakpoint
DROP TRIGGER IF EXISTS lead_responsavel_ativo_upd ON lead;--> statement-breakpoint
CREATE TRIGGER lead_responsavel_ativo_upd BEFORE UPDATE OF responsavel_id ON lead FOR EACH ROW
	WHEN (NEW.responsavel_id IS NOT NULL AND NEW.responsavel_id IS DISTINCT FROM OLD.responsavel_id)
	EXECUTE FUNCTION exigir_responsavel_ativo();
