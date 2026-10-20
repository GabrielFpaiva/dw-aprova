CREATE TABLE "prova_de_vida" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"sessao_didit" text NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"consentimento_versao" varchar(16) NOT NULL,
	"status" text,
	"resultado" text,
	"scores" jsonb,
	"ultimo_evento_id" text,
	"consultada_em" timestamp with time zone,
	"decidida_em" timestamp with time zone,
	"apagada_na_didit_em" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "prova_de_vida" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "prova_de_vida" ADD CONSTRAINT "prova_de_vida_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "prova_de_vida_sessao_unica" ON "prova_de_vida" USING btree ("sessao_didit");--> statement-breakpoint
CREATE INDEX "prova_de_vida_cliente_idx" ON "prova_de_vida" USING btree ("cliente_id","criada_em");