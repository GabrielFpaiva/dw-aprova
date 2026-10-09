-- Task 89 · Documento personalizado (reunião de 08/10). A vaga fora da lista padrão que o corretor, o
-- correspondente ou o Gerente abre numa negociação, com nome e descrição (`documento_personalizado`), e o
-- arquivo dela, um `documento` de tipo `PERSONALIZADO` que aponta para a vaga e copia o nome e a
-- descrição. Nada a converter: todo documento de hoje fica com as três colunas nulas, o que o CHECK
-- `documento_personalizado_completo` aceita. Idempotente: pode rodar de novo.
--
-- O índice `documento_tipo_vivo_unico` é recriado com `personalizado_id is null`, e não com
-- `tipo <> 'PERSONALIZADO'`: o rótulo nasce aqui e não pode ser usado na mesma transação.
ALTER TYPE "public"."tipo_documento" ADD VALUE IF NOT EXISTS 'PERSONALIZADO';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "documento_personalizado" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cliente_id" uuid NOT NULL,
	"negociacao_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"descricao" text NOT NULL,
	"criado_por" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documento_personalizado_nome_preenchido" CHECK (length(btrim("documento_personalizado"."nome")) between 1 and 120),
	CONSTRAINT "documento_personalizado_descricao_preenchida" CHECK (length(btrim("documento_personalizado"."descricao")) between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "documento_personalizado" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "documento" ADD COLUMN IF NOT EXISTS "personalizado_id" uuid;--> statement-breakpoint
ALTER TABLE "documento" ADD COLUMN IF NOT EXISTS "nome_personalizado" text;--> statement-breakpoint
ALTER TABLE "documento" ADD COLUMN IF NOT EXISTS "descricao_personalizada" text;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documento_personalizado_cliente_id_cliente_id_fk') THEN
		ALTER TABLE "documento_personalizado" ADD CONSTRAINT "documento_personalizado_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documento_personalizado_negociacao_id_negociacao_id_fk') THEN
		ALTER TABLE "documento_personalizado" ADD CONSTRAINT "documento_personalizado_negociacao_id_negociacao_id_fk" FOREIGN KEY ("negociacao_id") REFERENCES "public"."negociacao"("id") ON DELETE no action ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documento_personalizado_criado_por_usuario_id_fk') THEN
		ALTER TABLE "documento_personalizado" ADD CONSTRAINT "documento_personalizado_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documento_personalizado_id_documento_personalizado_id_fk') THEN
		ALTER TABLE "documento" ADD CONSTRAINT "documento_personalizado_id_documento_personalizado_id_fk" FOREIGN KEY ("personalizado_id") REFERENCES "public"."documento_personalizado"("id") ON DELETE no action ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documento_personalizado_completo') THEN
		ALTER TABLE "documento" ADD CONSTRAINT "documento_personalizado_completo" CHECK (("documento"."personalizado_id" is null) = ("documento"."nome_personalizado" is null) and ("documento"."personalizado_id" is null) = ("documento"."descricao_personalizada" is null));
	END IF;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "documento_personalizado_negociacao_idx" ON "documento_personalizado" USING btree ("negociacao_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "documento_personalizado_cliente_idx" ON "documento_personalizado" USING btree ("cliente_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "documento_personalizado_vivo_unico" ON "documento" USING btree ("personalizado_id") WHERE "documento"."situacao" in ('ENVIANDO', 'AGUARDANDO_REVISAO', 'APROVADO') and "documento"."personalizado_id" is not null;--> statement-breakpoint
DROP INDEX IF EXISTS "documento_tipo_vivo_unico";--> statement-breakpoint
CREATE UNIQUE INDEX "documento_tipo_vivo_unico" ON "documento" USING btree ("cliente_id","tipo","negociacao_id") WHERE "documento"."situacao" in ('ENVIANDO', 'AGUARDANDO_REVISAO', 'APROVADO') and "documento"."negociacao_id" is not null and "documento"."tipo" <> 'CONTRACHEQUE' and "documento"."personalizado_id" is null;
