CREATE TYPE "public"."estado_interesse" AS ENUM('RECEBIDO', 'CONTATO_REALIZADO', 'VISITA_AGENDADA', 'UNIDADE_ESCOLHIDA', 'CONVERTIDO', 'NAO_SELECIONADO');--> statement-breakpoint
CREATE TYPE "public"."etapa_negociacao" AS ENUM('INICIADA', 'FINANCIAMENTO_EM_ANDAMENTO', 'CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE', 'CANCELADA');--> statement-breakpoint
CREATE TYPE "public"."estado_solicitacao" AS ENUM('PENDENTE', 'APROVADA', 'RECUSADA', 'CANCELADA');--> statement-breakpoint
CREATE TYPE "public"."tipo_solicitacao" AS ENUM('TROCA_DE_UNIDADE', 'CANCELAMENTO');--> statement-breakpoint
CREATE TABLE "interesse" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cliente_id" uuid NOT NULL,
	"unidade_id" uuid NOT NULL,
	"corretor_id" uuid,
	"estado" "estado_interesse" DEFAULT 'RECEBIDO' NOT NULL,
	"observacao" text,
	"encerrado_em" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "interesse" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "negociacao" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cliente_id" uuid NOT NULL,
	"unidade_id" uuid NOT NULL,
	"corretor_id" uuid NOT NULL,
	"interesse_id" uuid NOT NULL,
	"correspondente_id" uuid,
	"etapa" "etapa_negociacao" DEFAULT 'INICIADA' NOT NULL,
	"encerrada_em" timestamp with time zone,
	"motivo_encerramento" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "negociacao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "solicitacao" (
	"id" uuid PRIMARY KEY NOT NULL,
	"negociacao_id" uuid NOT NULL,
	"tipo" "tipo_solicitacao" NOT NULL,
	"solicitante_id" uuid NOT NULL,
	"motivo" text NOT NULL,
	"estado" "estado_solicitacao" DEFAULT 'PENDENTE' NOT NULL,
	"unidade_nova_id" uuid,
	"decisor_id" uuid,
	"motivo_decisao" text,
	"decidida_em" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "solicitacao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "interesse" ADD CONSTRAINT "interesse_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interesse" ADD CONSTRAINT "interesse_unidade_id_unidade_id_fk" FOREIGN KEY ("unidade_id") REFERENCES "public"."unidade"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interesse" ADD CONSTRAINT "interesse_corretor_id_usuario_id_fk" FOREIGN KEY ("corretor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_unidade_id_unidade_id_fk" FOREIGN KEY ("unidade_id") REFERENCES "public"."unidade"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_corretor_id_usuario_id_fk" FOREIGN KEY ("corretor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_interesse_id_interesse_id_fk" FOREIGN KEY ("interesse_id") REFERENCES "public"."interesse"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_correspondente_id_usuario_id_fk" FOREIGN KEY ("correspondente_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitacao" ADD CONSTRAINT "solicitacao_negociacao_id_negociacao_id_fk" FOREIGN KEY ("negociacao_id") REFERENCES "public"."negociacao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitacao" ADD CONSTRAINT "solicitacao_solicitante_id_usuario_id_fk" FOREIGN KEY ("solicitante_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitacao" ADD CONSTRAINT "solicitacao_unidade_nova_id_unidade_id_fk" FOREIGN KEY ("unidade_nova_id") REFERENCES "public"."unidade"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitacao" ADD CONSTRAINT "solicitacao_decisor_id_usuario_id_fk" FOREIGN KEY ("decisor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "interesse_cliente_unidade_ativo_unico" ON "interesse" USING btree ("cliente_id","unidade_id") WHERE "interesse"."estado" not in ('CONVERTIDO', 'NAO_SELECIONADO');--> statement-breakpoint
CREATE INDEX "interesse_unidade_idx" ON "interesse" USING btree ("unidade_id");--> statement-breakpoint
CREATE INDEX "interesse_corretor_idx" ON "interesse" USING btree ("corretor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "negociacao_unidade_ativa_unica" ON "negociacao" USING btree ("unidade_id") WHERE "negociacao"."etapa" not in ('IMOVEL_ENTREGUE', 'CANCELADA');--> statement-breakpoint
CREATE UNIQUE INDEX "negociacao_cliente_ativa_unica" ON "negociacao" USING btree ("cliente_id") WHERE "negociacao"."etapa" not in ('IMOVEL_ENTREGUE', 'CANCELADA');--> statement-breakpoint
CREATE INDEX "negociacao_correspondente_idx" ON "negociacao" USING btree ("correspondente_id");--> statement-breakpoint
CREATE INDEX "negociacao_corretor_idx" ON "negociacao" USING btree ("corretor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "solicitacao_negociacao_pendente_unica" ON "solicitacao" USING btree ("negociacao_id") WHERE "solicitacao"."estado" = 'PENDENTE';--> statement-breakpoint
CREATE UNIQUE INDEX "solicitacao_unidade_nova_pendente_unica" ON "solicitacao" USING btree ("unidade_nova_id") WHERE "solicitacao"."estado" = 'PENDENTE';