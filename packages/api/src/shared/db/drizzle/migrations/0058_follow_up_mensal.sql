-- Follow-up mensal (task 71, decisão 13 da supertask de 29/09): o cliente com o crédito recusado ou
-- condicionado (task 65) e o que desistiu pelo valor da parcela voltam ao corretor a cada 30 dias. Uma
-- tabela nova e um tipo de notificação novo; nenhum dado antigo muda, e nenhuma linha nasce aqui (o
-- follow-up nasce do que acontecer depois da API nova no ar).
-- Idempotente, como a 0050 e a 0054: pode ir à mão pelo pooler antes de a API do lote subir, e o migrate
-- do fim do lote a roda de novo sem efeito. O `ADD VALUE` não é usado nesta migration (a restrição do
-- Postgres é usar o valor novo na mesma transação).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'encerramento_follow_up') THEN
    CREATE TYPE "public"."encerramento_follow_up" AS ENUM('SEM_INTERESSE', 'RETOMOU');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_follow_up') THEN
    CREATE TYPE "public"."estado_follow_up" AS ENUM('ATIVO', 'ENCERRADO');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'motivo_follow_up') THEN
    CREATE TYPE "public"."motivo_follow_up" AS ENUM('CREDITO_RECUSADO', 'CREDITO_CONDICIONADO', 'DESISTENCIA_PELA_PARCELA');
  END IF;
END $$;--> statement-breakpoint
ALTER TYPE "public"."tipo_notificacao" ADD VALUE IF NOT EXISTS 'FOLLOW_UP';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "follow_up" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cliente_id" uuid NOT NULL,
	"negociacao_id" uuid NOT NULL,
	"processo_id" uuid,
	"motivo" "motivo_follow_up" NOT NULL,
	"estado" "estado_follow_up" NOT NULL,
	"proximo_contato_em" date NOT NULL,
	"contatos" integer DEFAULT 0 NOT NULL,
	"ultimo_contato_em" timestamp with time zone,
	"avisado_para" date,
	"encerramento" "encerramento_follow_up",
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"encerrado_em" timestamp with time zone,
	CONSTRAINT "follow_up_encerramento_check" CHECK (("follow_up"."estado" = 'ENCERRADO') = ("follow_up"."encerrado_em" is not null)
				and ("follow_up"."estado" = 'ENCERRADO') = ("follow_up"."encerramento" is not null)),
	CONSTRAINT "follow_up_processo_check" CHECK (("follow_up"."motivo" in ('CREDITO_RECUSADO', 'CREDITO_CONDICIONADO')) = ("follow_up"."processo_id" is not null)),
	CONSTRAINT "follow_up_contatos_check" CHECK ("follow_up"."contatos" >= 0 and ("follow_up"."contatos" = 0) = ("follow_up"."ultimo_contato_em" is null))
);
--> statement-breakpoint
ALTER TABLE "follow_up" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'follow_up_cliente_id_cliente_id_fk') THEN
    ALTER TABLE "follow_up" ADD CONSTRAINT "follow_up_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'follow_up_negociacao_id_negociacao_id_fk') THEN
    ALTER TABLE "follow_up" ADD CONSTRAINT "follow_up_negociacao_id_negociacao_id_fk" FOREIGN KEY ("negociacao_id") REFERENCES "public"."negociacao"("id") ON DELETE no action ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'follow_up_processo_id_processo_caixa_id_fk') THEN
    ALTER TABLE "follow_up" ADD CONSTRAINT "follow_up_processo_id_processo_caixa_id_fk" FOREIGN KEY ("processo_id") REFERENCES "public"."processo_caixa"("id") ON DELETE no action ON UPDATE no action;
  END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "follow_up_ativo_do_cliente" ON "follow_up" USING btree ("cliente_id") WHERE "follow_up"."estado" = 'ATIVO';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "follow_up_proximo_idx" ON "follow_up" USING btree ("proximo_contato_em") WHERE "follow_up"."estado" = 'ATIVO';
