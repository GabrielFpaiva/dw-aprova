CREATE TYPE "public"."estado_email_notificacao" AS ENUM('DESLIGADO', 'PENDENTE', 'AGUARDANDO_RESUMO', 'ENVIADO', 'FALHOU');--> statement-breakpoint
CREATE TYPE "public"."frequencia_email" AS ENUM('NA_HORA', 'RESUMO_DIARIO');--> statement-breakpoint
CREATE TYPE "public"."tipo_notificacao" AS ENUM('DOCUMENTO_PARA_REVISAR', 'PENDENCIA_DO_CORRESPONDENTE', 'INTERESSE_NOVO', 'SOLICITACAO_ADMINISTRATIVA', 'RETORNO_DA_CAIXA', 'PROCESSO_PARADO', 'CLIENTE_SEM_CONTATO');--> statement-breakpoint
CREATE TABLE "notificacao" (
	"id" uuid PRIMARY KEY NOT NULL,
	"destinatario_id" uuid NOT NULL,
	"tipo" "tipo_notificacao" NOT NULL,
	"titulo" text NOT NULL,
	"descricao" text NOT NULL,
	"entidade" text NOT NULL,
	"entidade_id" uuid NOT NULL,
	"cliente_id" uuid,
	"evento_auditoria_id" uuid NOT NULL,
	"lida_em" timestamp with time zone,
	"email" "estado_email_notificacao" NOT NULL,
	"email_tentado_em" timestamp with time zone,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notificacao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "preferencia_notificacao" (
	"usuario_id" uuid PRIMARY KEY NOT NULL,
	"tipos_sem_email" "tipo_notificacao"[] DEFAULT '{}' NOT NULL,
	"frequencia" "frequencia_email" DEFAULT 'NA_HORA' NOT NULL,
	"atualizada_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "preferencia_notificacao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notificacao" ADD CONSTRAINT "notificacao_destinatario_id_usuario_id_fk" FOREIGN KEY ("destinatario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notificacao" ADD CONSTRAINT "notificacao_evento_auditoria_id_evento_auditoria_id_fk" FOREIGN KEY ("evento_auditoria_id") REFERENCES "public"."evento_auditoria"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preferencia_notificacao" ADD CONSTRAINT "preferencia_notificacao_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notificacao_evento_destinatario_unico" ON "notificacao" USING btree ("evento_auditoria_id","destinatario_id");--> statement-breakpoint
CREATE INDEX "notificacao_destinatario_idx" ON "notificacao" USING btree ("destinatario_id","criada_em");--> statement-breakpoint
CREATE INDEX "notificacao_nao_lidas_idx" ON "notificacao" USING btree ("destinatario_id") WHERE "notificacao"."lida_em" is null;--> statement-breakpoint
CREATE INDEX "notificacao_email_a_enviar_idx" ON "notificacao" USING btree ("email") WHERE "notificacao"."email" in ('PENDENTE', 'AGUARDANDO_RESUMO', 'FALHOU');