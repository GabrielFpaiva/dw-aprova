CREATE TABLE "envio_do_codigo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"desafio_id" uuid NOT NULL,
	"cpf_hash" varchar(64) NOT NULL,
	"enviado_em" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "envio_do_codigo" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "envio_do_codigo" ADD CONSTRAINT "envio_do_codigo_desafio_id_desafio_de_identificacao_id_fk" FOREIGN KEY ("desafio_id") REFERENCES "public"."desafio_de_identificacao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "envio_do_codigo_cpf_idx" ON "envio_do_codigo" USING btree ("cpf_hash","enviado_em");