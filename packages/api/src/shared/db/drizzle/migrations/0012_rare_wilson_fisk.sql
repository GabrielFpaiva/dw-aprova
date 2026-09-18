CREATE TYPE "public"."etapa_processo_caixa" AS ENUM('DOCUMENTOS_RECEBIDOS', 'SIMULACAO', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'PENDENCIA', 'APROVADO', 'CONTRATO_EMITIDO', 'CONTRATO_ASSINADO', 'RECUSADO');--> statement-breakpoint
CREATE TYPE "public"."tipo_retorno_caixa" AS ENUM('EXIGENCIA', 'APROVACAO', 'RECUSA', 'CONTRATO_EMITIDO');--> statement-breakpoint
CREATE TABLE "processo_caixa" (
	"id" uuid PRIMARY KEY NOT NULL,
	"negociacao_id" uuid NOT NULL,
	"etapa" "etapa_processo_caixa" NOT NULL,
	"protocolo" text,
	"enviado_em" timestamp with time zone,
	"aberto_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"encerrado_em" timestamp with time zone,
	CONSTRAINT "processo_caixa_encerramento_check" CHECK (("processo_caixa"."etapa" in ('CONTRATO_ASSINADO', 'RECUSADO')) = ("processo_caixa"."encerrado_em" is not null)),
	CONSTRAINT "processo_caixa_envio_check" CHECK (("processo_caixa"."enviado_em" is null or "processo_caixa"."protocolo" is not null) and ("processo_caixa"."protocolo" is null or length(trim("processo_caixa"."protocolo")) > 0))
);
--> statement-breakpoint
ALTER TABLE "processo_caixa" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "retorno_caixa" (
	"id" uuid PRIMARY KEY NOT NULL,
	"processo_id" uuid NOT NULL,
	"tipo" "tipo_retorno_caixa" NOT NULL,
	"descricao" text NOT NULL,
	"recebido_em" timestamp with time zone NOT NULL,
	"registrado_por" uuid NOT NULL,
	"resolvido_em" timestamp with time zone,
	"resolvido_por" uuid,
	CONSTRAINT "retorno_caixa_resolucao_check" CHECK (("retorno_caixa"."resolvido_em" is null and "retorno_caixa"."resolvido_por" is null) or ("retorno_caixa"."tipo" = 'EXIGENCIA' and "retorno_caixa"."resolvido_em" is not null and "retorno_caixa"."resolvido_por" is not null))
);
--> statement-breakpoint
ALTER TABLE "retorno_caixa" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "simulacao" (
	"id" uuid PRIMARY KEY NOT NULL,
	"processo_id" uuid NOT NULL,
	"valor_unidade" numeric(12, 2) NOT NULL,
	"renda_considerada" numeric(12, 2) NOT NULL,
	"entrada" numeric(12, 2) NOT NULL,
	"subsidio" numeric(12, 2) NOT NULL,
	"fgts" numeric(12, 2) NOT NULL,
	"valor_financiado" numeric(12, 2) NOT NULL,
	"prazo_meses" integer NOT NULL,
	"parcela_estimada" numeric(12, 2) NOT NULL,
	"registrada_por" uuid NOT NULL,
	"registrada_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "simulacao_valores_check" CHECK ("simulacao"."valor_unidade" >= 0 and "simulacao"."renda_considerada" >= 0 and "simulacao"."entrada" >= 0 and "simulacao"."subsidio" >= 0 and "simulacao"."fgts" >= 0 and "simulacao"."valor_financiado" > 0 and "simulacao"."parcela_estimada" > 0 and "simulacao"."prazo_meses" between 1 and 420)
);
--> statement-breakpoint
ALTER TABLE "simulacao" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_negociacao_id_negociacao_id_fk" FOREIGN KEY ("negociacao_id") REFERENCES "public"."negociacao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_aberto_por_usuario_id_fk" FOREIGN KEY ("aberto_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retorno_caixa" ADD CONSTRAINT "retorno_caixa_processo_id_processo_caixa_id_fk" FOREIGN KEY ("processo_id") REFERENCES "public"."processo_caixa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retorno_caixa" ADD CONSTRAINT "retorno_caixa_registrado_por_usuario_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retorno_caixa" ADD CONSTRAINT "retorno_caixa_resolvido_por_usuario_id_fk" FOREIGN KEY ("resolvido_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulacao" ADD CONSTRAINT "simulacao_processo_id_processo_caixa_id_fk" FOREIGN KEY ("processo_id") REFERENCES "public"."processo_caixa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulacao" ADD CONSTRAINT "simulacao_registrada_por_usuario_id_fk" FOREIGN KEY ("registrada_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "processo_caixa_negociacao_vivo_unico" ON "processo_caixa" USING btree ("negociacao_id") WHERE "processo_caixa"."etapa" not in ('CONTRATO_ASSINADO', 'RECUSADO');--> statement-breakpoint
CREATE UNIQUE INDEX "processo_caixa_protocolo_unico" ON "processo_caixa" USING btree ("protocolo") WHERE "processo_caixa"."protocolo" is not null;--> statement-breakpoint
CREATE INDEX "retorno_caixa_processo_idx" ON "retorno_caixa" USING btree ("processo_id","recebido_em");--> statement-breakpoint
CREATE INDEX "simulacao_processo_idx" ON "simulacao" USING btree ("processo_id","registrada_em");