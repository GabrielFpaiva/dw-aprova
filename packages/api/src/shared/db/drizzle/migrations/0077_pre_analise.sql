CREATE TABLE "pre_analise" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"correspondente_id" uuid,
	"aberta_em" timestamp with time zone DEFAULT now() NOT NULL,
	"encerrada_em" timestamp with time zone,
	"reaberturas" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pre_analise" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pre_analise" ADD CONSTRAINT "pre_analise_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pre_analise" ADD CONSTRAINT "pre_analise_correspondente_id_usuario_id_fk" FOREIGN KEY ("correspondente_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pre_analise_cliente_unico" ON "pre_analise" USING btree ("cliente_id");