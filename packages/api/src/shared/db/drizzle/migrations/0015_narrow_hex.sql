CREATE TABLE "acesso_negado" (
	"id" uuid PRIMARY KEY NOT NULL,
	"usuario_id" uuid NOT NULL,
	"papel" varchar(24) NOT NULL,
	"usecase" varchar(120) NOT NULL,
	"negado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "acesso_negado" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "acesso_negado_usuario_idx" ON "acesso_negado" USING btree ("usuario_id");