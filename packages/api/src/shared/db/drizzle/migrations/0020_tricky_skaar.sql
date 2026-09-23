CREATE TYPE "public"."plataforma_dispositivo" AS ENUM('ANDROID', 'IOS', 'WEB');--> statement-breakpoint
ALTER TYPE "public"."estado_lembrete" ADD VALUE 'ENVIADO';--> statement-breakpoint
CREATE TABLE "dispositivo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"token" text NOT NULL,
	"plataforma" "plataforma_dispositivo" NOT NULL,
	"registrado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"visto_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dispositivo" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "visita_lembrete" ADD COLUMN "enviado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "dispositivo" ADD CONSTRAINT "dispositivo_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dispositivo_token_unico" ON "dispositivo" USING btree ("token");--> statement-breakpoint
CREATE INDEX "dispositivo_cliente_idx" ON "dispositivo" USING btree ("cliente_id");--> statement-breakpoint
ALTER TABLE "visita_lembrete" ADD CONSTRAINT "visita_lembrete_enviado_em" CHECK (("visita_lembrete"."estado"::text = 'ENVIADO') = ("visita_lembrete"."enviado_em" is not null));