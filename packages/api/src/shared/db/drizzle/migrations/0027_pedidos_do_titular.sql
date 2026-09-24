CREATE TYPE "public"."canal_pedido_titular" AS ENUM('WHATSAPP', 'EMAIL', 'TELEFONE');--> statement-breakpoint
CREATE TYPE "public"."canal_resposta_titular" AS ENUM('WHATSAPP', 'TELEFONE', 'PRESENCIAL');--> statement-breakpoint
CREATE TYPE "public"."envio_resposta_titular" AS ENUM('PENDENTE', 'ENVIADO', 'FALHOU', 'SEM_EMAIL');--> statement-breakpoint
CREATE TYPE "public"."estado_pedido_titular" AS ENUM('RECEBIDO', 'IDENTIDADE_CONFIRMADA', 'EM_ANALISE', 'AGUARDANDO_TITULAR', 'RESPONDIDO', 'RECUSADO');--> statement-breakpoint
CREATE TYPE "public"."meio_confirmacao_titular" AS ENUM('CONTATO_CADASTRADO', 'DOCUMENTO_CONFERIDO');--> statement-breakpoint
CREATE TYPE "public"."motivo_recusa_titular" AS ENUM('NEGOCIACAO_EM_ANDAMENTO', 'PROCESSO_NA_CAIXA', 'CONTRATO_COM_GUARDA', 'OBRIGACAO_LEGAL', 'IDENTIDADE_NAO_CONFIRMADA');--> statement-breakpoint
CREATE TYPE "public"."tipo_evento_pedido_titular" AS ENUM('RECEBIDO', 'IDENTIDADE_CONFIRMADA', 'ANALISE_INICIADA', 'PAUSADO', 'RETOMADO', 'COMENTARIO', 'DADOS_CORRIGIDOS', 'AVISO_ENVIADO', 'RESPONDIDO', 'RECUSADO', 'RESPOSTA_REENVIADA');--> statement-breakpoint
CREATE TYPE "public"."tipo_pedido_titular" AS ENUM('COPIA', 'CORRECAO', 'ELIMINACAO', 'COMPARTILHAMENTO');--> statement-breakpoint
ALTER TYPE "public"."tipo_notificacao" ADD VALUE 'AVISO_LGPD';--> statement-breakpoint
CREATE TABLE "evento_pedido_titular" (
	"id" uuid PRIMARY KEY NOT NULL,
	"pedido_id" uuid NOT NULL,
	"tipo" "tipo_evento_pedido_titular" NOT NULL,
	"autor_id" uuid NOT NULL,
	"texto" text,
	"dados" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"em" timestamp with time zone DEFAULT now() NOT NULL,
	"ordem" bigint GENERATED ALWAYS AS IDENTITY (sequence name "evento_pedido_titular_ordem_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1)
);
--> statement-breakpoint
ALTER TABLE "evento_pedido_titular" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "pedido_titular" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cliente_id" uuid NOT NULL,
	"tipo" "tipo_pedido_titular" NOT NULL,
	"estado" "estado_pedido_titular" NOT NULL,
	"canal" "canal_pedido_titular" NOT NULL,
	"descricao" text NOT NULL,
	"recebido_em" timestamp with time zone NOT NULL,
	"vence_em" timestamp with time zone NOT NULL,
	"meio_confirmacao" "meio_confirmacao_titular",
	"pausado_em" timestamp with time zone,
	"estado_antes_da_pausa" "estado_pedido_titular",
	"motivo_recusa" "motivo_recusa_titular",
	"resposta_email" "envio_resposta_titular",
	"resposta_canal" "canal_resposta_titular",
	"registrado_por" uuid NOT NULL,
	"encerrado_em" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pedido_titular_pausa_coerente" CHECK (("pedido_titular"."estado" = 'AGUARDANDO_TITULAR') = ("pedido_titular"."pausado_em" is not null and "pedido_titular"."estado_antes_da_pausa" is not null)),
	CONSTRAINT "pedido_titular_pausa_de_estado_aberto" CHECK ("pedido_titular"."estado_antes_da_pausa" is null or "pedido_titular"."estado_antes_da_pausa" in ('RECEBIDO', 'IDENTIDADE_CONFIRMADA', 'EM_ANALISE')),
	CONSTRAINT "pedido_titular_recusa_tem_motivo" CHECK (("pedido_titular"."estado" = 'RECUSADO') = ("pedido_titular"."motivo_recusa" is not null)),
	CONSTRAINT "pedido_titular_encerramento_coerente" CHECK (("pedido_titular"."estado" in ('RESPONDIDO', 'RECUSADO')) = ("pedido_titular"."encerrado_em" is not null and "pedido_titular"."resposta_email" is not null)),
	CONSTRAINT "pedido_titular_canal_sem_email" CHECK (("pedido_titular"."resposta_email" is not distinct from 'SEM_EMAIL') = ("pedido_titular"."resposta_canal" is not null)),
	CONSTRAINT "pedido_titular_identidade_confirmada" CHECK ("pedido_titular"."meio_confirmacao" is not null or "pedido_titular"."estado" = 'RECEBIDO' or ("pedido_titular"."estado" = 'AGUARDANDO_TITULAR' and "pedido_titular"."estado_antes_da_pausa" is not distinct from 'RECEBIDO') or "pedido_titular"."motivo_recusa" is not distinct from 'IDENTIDADE_NAO_CONFIRMADA')
);
--> statement-breakpoint
ALTER TABLE "pedido_titular" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "endereco" varchar(300);--> statement-breakpoint
ALTER TABLE "evento_pedido_titular" ADD CONSTRAINT "evento_pedido_titular_pedido_id_pedido_titular_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "public"."pedido_titular"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento_pedido_titular" ADD CONSTRAINT "evento_pedido_titular_autor_id_usuario_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido_titular" ADD CONSTRAINT "pedido_titular_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido_titular" ADD CONSTRAINT "pedido_titular_registrado_por_usuario_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "evento_pedido_titular_pedido_idx" ON "evento_pedido_titular" USING btree ("pedido_id","em","ordem");--> statement-breakpoint
CREATE INDEX "pedido_titular_fila_idx" ON "pedido_titular" USING btree ("estado","vence_em");--> statement-breakpoint
CREATE INDEX "pedido_titular_cliente_idx" ON "pedido_titular" USING btree ("cliente_id");