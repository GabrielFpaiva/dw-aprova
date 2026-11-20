ALTER TYPE "public"."canal_pedido_titular" ADD VALUE 'APP';--> statement-breakpoint
CREATE TABLE "pedido_eliminacao_do_app" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cliente_id" uuid NOT NULL,
	"recebido_em" timestamp with time zone NOT NULL,
	"pedido_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pedido_eliminacao_do_app" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pedido_eliminacao_do_app" ADD CONSTRAINT "pedido_eliminacao_do_app_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido_eliminacao_do_app" ADD CONSTRAINT "pedido_eliminacao_do_app_pedido_id_pedido_titular_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "public"."pedido_titular"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pedido_eliminacao_do_app_cliente_idx" ON "pedido_eliminacao_do_app" USING btree ("cliente_id","recebido_em");--> statement-breakpoint
CREATE UNIQUE INDEX "pedido_eliminacao_do_app_pedido_unico" ON "pedido_eliminacao_do_app" USING btree ("pedido_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pedido_eliminacao_do_app_um_aberto" ON "pedido_eliminacao_do_app" USING btree ("cliente_id") WHERE "pedido_eliminacao_do_app"."pedido_id" is null;