CREATE TABLE "convite" (
	"id" uuid PRIMARY KEY NOT NULL,
	"nome" varchar(120) NOT NULL,
	"email" varchar(160) NOT NULL,
	"papel" varchar(24) NOT NULL,
	"token_hash" char(64) NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"aceito_em" timestamp with time zone,
	"criado_por" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "convite_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "convite" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "redistribuicao" (
	"id" uuid PRIMARY KEY NOT NULL,
	"processo_id" uuid NOT NULL,
	"origem_id" uuid,
	"destino_id" uuid NOT NULL,
	"movido_por" uuid NOT NULL,
	"movido_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "redistribuicao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usuario" ADD COLUMN "disponivel" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "convite" ADD CONSTRAINT "convite_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redistribuicao" ADD CONSTRAINT "redistribuicao_origem_id_usuario_id_fk" FOREIGN KEY ("origem_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redistribuicao" ADD CONSTRAINT "redistribuicao_destino_id_usuario_id_fk" FOREIGN KEY ("destino_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "redistribuicao" ADD CONSTRAINT "redistribuicao_movido_por_usuario_id_fk" FOREIGN KEY ("movido_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "convite_email_pendente_unico" ON "convite" USING btree ("email") WHERE "convite"."aceito_em" is null;--> statement-breakpoint
CREATE INDEX "redistribuicao_processo_idx" ON "redistribuicao" USING btree ("processo_id");