-- Task 73 · Metas e desempenho dos corretores (decisão 12 da supertask de 29/09). A meta de vendas
-- do corretor no mês, definida pelo Gerente. Tabela nova, nada a converter. Idempotente: pode rodar
-- de novo.
CREATE TABLE IF NOT EXISTS "meta_de_venda" (
	"id" uuid PRIMARY KEY NOT NULL,
	"corretor_id" uuid NOT NULL,
	"mes" char(7) NOT NULL,
	"quantidade" integer NOT NULL,
	"definida_por" uuid NOT NULL,
	"definida_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meta_de_venda_mes" CHECK ("meta_de_venda"."mes" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "meta_de_venda_quantidade" CHECK ("meta_de_venda"."quantidade" between 1 and 999)
);
--> statement-breakpoint
ALTER TABLE "meta_de_venda" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'meta_de_venda_corretor_id_usuario_id_fk') THEN
		ALTER TABLE "meta_de_venda" ADD CONSTRAINT "meta_de_venda_corretor_id_usuario_id_fk" FOREIGN KEY ("corretor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'meta_de_venda_definida_por_usuario_id_fk') THEN
		ALTER TABLE "meta_de_venda" ADD CONSTRAINT "meta_de_venda_definida_por_usuario_id_fk" FOREIGN KEY ("definida_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "meta_de_venda_corretor_mes_unq" ON "meta_de_venda" USING btree ("corretor_id","mes");
