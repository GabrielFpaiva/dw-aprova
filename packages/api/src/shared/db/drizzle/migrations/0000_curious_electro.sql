CREATE TABLE "jornada" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cliente_id" uuid NOT NULL,
	"estado" varchar(32) NOT NULL,
	"tipo_renda" varchar(16),
	"documentos_enviados" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jornada_cliente_id_unique" UNIQUE("cliente_id")
);
--> statement-breakpoint
CREATE INDEX "jornada_cliente_id_idx" ON "jornada" USING btree ("cliente_id");