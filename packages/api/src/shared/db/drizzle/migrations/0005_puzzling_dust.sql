CREATE TYPE "public"."estado_unidade" AS ENUM('DISPONIVEL', 'EM_NEGOCIACAO', 'RESERVADA', 'VENDIDA', 'BLOQUEADA');--> statement-breakpoint
CREATE TABLE "empreendimento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"nome" varchar(160) NOT NULL,
	"endereco" jsonb NOT NULL,
	"descricao" text NOT NULL,
	"caracteristicas" text[] NOT NULL,
	"galeria" jsonb NOT NULL,
	"publicado" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "empreendimento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "unidade" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empreendimento_id" uuid NOT NULL,
	"bloco" varchar(32) NOT NULL,
	"numero" varchar(32) NOT NULL,
	"andar" integer NOT NULL,
	"planta" varchar(120) NOT NULL,
	"quartos" integer NOT NULL,
	"metragem" numeric(8, 2) NOT NULL,
	"valor" numeric(12, 2) NOT NULL,
	"estado" "estado_unidade" DEFAULT 'DISPONIVEL' NOT NULL,
	"motivo_bloqueio" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "unidade_empreendimento_bloco_numero_unique" UNIQUE("empreendimento_id","bloco","numero")
);
--> statement-breakpoint
ALTER TABLE "unidade" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "unidade_historico" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"unidade_id" uuid NOT NULL,
	"de" "estado_unidade" NOT NULL,
	"para" "estado_unidade" NOT NULL,
	"motivo" text,
	"usuario_id" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "unidade_historico" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "unidade" ADD CONSTRAINT "unidade_empreendimento_id_empreendimento_id_fk" FOREIGN KEY ("empreendimento_id") REFERENCES "public"."empreendimento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unidade_historico" ADD CONSTRAINT "unidade_historico_unidade_id_unidade_id_fk" FOREIGN KEY ("unidade_id") REFERENCES "public"."unidade"("id") ON DELETE no action ON UPDATE no action;