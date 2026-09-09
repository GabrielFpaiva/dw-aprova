CREATE TABLE "cliente" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cpf" varchar(11) NOT NULL,
	"nome" varchar(120),
	"email" varchar(160),
	"telefone" varchar(20),
	"corretor_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cliente_cpf_unique" UNIQUE("cpf")
);
--> statement-breakpoint
ALTER TABLE "cliente" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "lead" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cliente_id" uuid NOT NULL,
	"estado" varchar(24) NOT NULL,
	"motivo_liberacao" text,
	"liberado_por" uuid,
	"liberado_em" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_cliente_id_unique" UNIQUE("cliente_id"),
	CONSTRAINT "lead_recuperado_exige_rastro" CHECK ("lead"."estado" <> 'RECUPERADO' or ("lead"."motivo_liberacao" is not null and "lead"."liberado_por" is not null and "lead"."liberado_em" is not null))
);
--> statement-breakpoint
ALTER TABLE "lead" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_corretor_id_usuario_id_fk" FOREIGN KEY ("corretor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_liberado_por_usuario_id_fk" FOREIGN KEY ("liberado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cliente_corretor_id_idx" ON "cliente" USING btree ("corretor_id");--> statement-breakpoint
CREATE INDEX "lead_estado_idx" ON "lead" USING btree ("estado");--> statement-breakpoint
ALTER TABLE "jornada" ADD CONSTRAINT "jornada_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;