-- Task 03: os quatro marcos da etapa AGUARDANDO_ASSINATURA (aceite, formulário liberado, entrevista
-- da renda informal, assinado recebido), cada um com quando e quem, e o aviso ao corretor quando o
-- formulário é liberado. Só soma: colunas nulas e CHECKs que todo processo de hoje já cumpre (nenhum
-- tem marco), então a API anterior segue no ar enquanto a migration é aplicada.
ALTER TYPE "public"."tipo_notificacao" ADD VALUE IF NOT EXISTS 'FORMULARIO_LIBERADO';--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "aceite_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "aceite_por" uuid;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "formulario_chave" text;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "formulario_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "formulario_por" uuid;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "entrevista_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "entrevista_por" uuid;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "assinado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "assinado_por" uuid;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_aceite_por_usuario_id_fk" FOREIGN KEY ("aceite_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_formulario_por_usuario_id_fk" FOREIGN KEY ("formulario_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_entrevista_por_usuario_id_fk" FOREIGN KEY ("entrevista_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_assinado_por_usuario_id_fk" FOREIGN KEY ("assinado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_marcos_check" CHECK (("processo_caixa"."aceite_em" is null) = ("processo_caixa"."aceite_por" is null) and ("processo_caixa"."entrevista_em" is null) = ("processo_caixa"."entrevista_por" is null) and ("processo_caixa"."assinado_em" is null) = ("processo_caixa"."assinado_por" is null) and ("processo_caixa"."formulario_chave" is null) = ("processo_caixa"."formulario_em" is null) and ("processo_caixa"."formulario_chave" is null) = ("processo_caixa"."formulario_por" is null));--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_marcos_etapa_check" CHECK (("processo_caixa"."aceite_em" is null and "processo_caixa"."formulario_em" is null and "processo_caixa"."entrevista_em" is null and "processo_caixa"."assinado_em" is null or "processo_caixa"."etapa" in ('AGUARDANDO_ASSINATURA', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'INCONFORME', 'CONFORME', 'CANCELADO')) and ("processo_caixa"."assinado_em" is null or "processo_caixa"."formulario_em" is not null));--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_formulario_do_processo" CHECK ("processo_caixa"."formulario_chave" is null or "processo_caixa"."formulario_chave" like 'formulario/' || "processo_caixa"."id"::text || '/%');