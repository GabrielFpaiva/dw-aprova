-- Etapas personalizadas (task 67, decisão 9 da supertask de 29/09): anotações de texto curto na linha
-- do tempo da negociação. Tabela nova, sem dado antigo para converter.
CREATE TABLE "anotacao_da_negociacao" (
	"id" uuid PRIMARY KEY NOT NULL,
	"negociacao_id" uuid NOT NULL,
	"texto" varchar(140) NOT NULL,
	"autor_id" uuid NOT NULL,
	"autor_papel" varchar(24) NOT NULL,
	"em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "anotacao_da_negociacao_texto" CHECK (char_length("anotacao_da_negociacao"."texto") between 2 and 140 and "anotacao_da_negociacao"."texto" = btrim("anotacao_da_negociacao"."texto")),
	CONSTRAINT "anotacao_da_negociacao_papel" CHECK ("anotacao_da_negociacao"."autor_papel" in ('CORRETOR', 'CORRESPONDENTE'))
);
--> statement-breakpoint
ALTER TABLE "anotacao_da_negociacao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "anotacao_da_negociacao" ADD CONSTRAINT "anotacao_da_negociacao_negociacao_id_negociacao_id_fk" FOREIGN KEY ("negociacao_id") REFERENCES "public"."negociacao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anotacao_da_negociacao" ADD CONSTRAINT "anotacao_da_negociacao_autor_id_usuario_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "anotacao_da_negociacao_negociacao_idx" ON "anotacao_da_negociacao" USING btree ("negociacao_id","em");