-- Task 29, frente 1: o desafio da identificação e a sessão do app.
CREATE TYPE "public"."canal_do_codigo" AS ENUM('EMAIL');--> statement-breakpoint
CREATE TABLE "desafio_de_identificacao" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cpf_hash" varchar(64) NOT NULL,
	"cliente_id" uuid,
	"canal" "canal_do_codigo" NOT NULL,
	"destino" varchar(160),
	"codigo_hash" varchar(64),
	"tentativas" integer DEFAULT 0 NOT NULL,
	"envios" integer DEFAULT 0 NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"verificado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"enviado_em" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "desafio_de_identificacao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sessao_do_app" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cliente_id" uuid NOT NULL,
	"refresh_hash" varchar(64) NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"revogada_em" timestamp with time zone,
	"substituida_por" uuid,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sessao_do_app" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "desafio_de_identificacao" ADD CONSTRAINT "desafio_de_identificacao_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessao_do_app" ADD CONSTRAINT "sessao_do_app_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "desafio_cpf_enviado_idx" ON "desafio_de_identificacao" USING btree ("cpf_hash","enviado_em");--> statement-breakpoint
CREATE UNIQUE INDEX "sessao_refresh_hash_unico" ON "sessao_do_app" USING btree ("refresh_hash");--> statement-breakpoint
CREATE INDEX "sessao_cliente_idx" ON "sessao_do_app" USING btree ("cliente_id");