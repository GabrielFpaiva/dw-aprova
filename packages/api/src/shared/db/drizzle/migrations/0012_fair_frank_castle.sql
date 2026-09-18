CREATE TABLE "acesso_negado" (
	"id" uuid PRIMARY KEY NOT NULL,
	"usuario_id" uuid NOT NULL,
	"papel" varchar(24) NOT NULL,
	"usecase" varchar(120) NOT NULL,
	"negado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "acesso_negado" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "acesso_negado" ADD CONSTRAINT "acesso_negado_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "acesso_negado_usuario_idx" ON "acesso_negado" USING btree ("usuario_id");