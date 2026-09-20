CREATE TYPE "public"."estado_lembrete" AS ENUM('PENDENTE', 'CANCELADO');--> statement-breakpoint
CREATE TYPE "public"."estado_visita" AS ENUM('AGENDADA', 'REALIZADA', 'NAO_COMPARECEU', 'CANCELADA');--> statement-breakpoint
CREATE TYPE "public"."tipo_lembrete" AS ENUM('CONFIRMACAO', 'LEMBRETE_24H', 'LEMBRETE_2H', 'AVISO_ALTERACAO', 'AVISO_CANCELAMENTO');--> statement-breakpoint
CREATE TABLE "visita" (
	"id" uuid PRIMARY KEY NOT NULL,
	"interesse_id" uuid NOT NULL,
	"cliente_id" uuid NOT NULL,
	"unidade_id" uuid NOT NULL,
	"corretor_id" uuid,
	"estado" "estado_visita" DEFAULT 'AGENDADA' NOT NULL,
	"inicio_em" timestamp with time zone NOT NULL,
	"fim_em" timestamp with time zone NOT NULL,
	"local" text NOT NULL,
	"observacao" text,
	"encerrada_em" timestamp with time zone,
	"motivo_encerramento" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "visita" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "visita_historico" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visita_id" uuid NOT NULL,
	"inicio_anterior" timestamp with time zone NOT NULL,
	"fim_anterior" timestamp with time zone NOT NULL,
	"inicio_novo" timestamp with time zone NOT NULL,
	"fim_novo" timestamp with time zone NOT NULL,
	"motivo" text,
	"remarcado_por" uuid,
	"remarcado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "visita_historico" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "visita_lembrete" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visita_id" uuid NOT NULL,
	"tipo" "tipo_lembrete" NOT NULL,
	"enviar_em" timestamp with time zone NOT NULL,
	"estado" "estado_lembrete" DEFAULT 'PENDENTE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "visita_lembrete" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "visita" ADD CONSTRAINT "visita_interesse_id_interesse_id_fk" FOREIGN KEY ("interesse_id") REFERENCES "public"."interesse"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visita" ADD CONSTRAINT "visita_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visita" ADD CONSTRAINT "visita_unidade_id_unidade_id_fk" FOREIGN KEY ("unidade_id") REFERENCES "public"."unidade"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visita" ADD CONSTRAINT "visita_corretor_id_usuario_id_fk" FOREIGN KEY ("corretor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visita_historico" ADD CONSTRAINT "visita_historico_visita_id_visita_id_fk" FOREIGN KEY ("visita_id") REFERENCES "public"."visita"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visita_historico" ADD CONSTRAINT "visita_historico_remarcado_por_usuario_id_fk" FOREIGN KEY ("remarcado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visita_lembrete" ADD CONSTRAINT "visita_lembrete_visita_id_visita_id_fk" FOREIGN KEY ("visita_id") REFERENCES "public"."visita"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "visita_interesse_viva_unica" ON "visita" USING btree ("interesse_id") WHERE "visita"."estado" = 'AGENDADA';--> statement-breakpoint
CREATE INDEX "visita_cliente_idx" ON "visita" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "visita_corretor_inicio_idx" ON "visita" USING btree ("corretor_id","inicio_em");--> statement-breakpoint
CREATE INDEX "visita_historico_visita_idx" ON "visita_historico" USING btree ("visita_id");--> statement-breakpoint
CREATE INDEX "visita_lembrete_fila_idx" ON "visita_lembrete" USING btree ("estado","enviar_em");