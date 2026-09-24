ALTER TABLE "simulacao" DROP CONSTRAINT "simulacao_valores_check";--> statement-breakpoint
ALTER TABLE "simulacao" ALTER COLUMN "fgts" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "simulacao" ADD CONSTRAINT "simulacao_valores_check" CHECK ("simulacao"."valor_unidade" >= 0 and "simulacao"."renda_considerada" >= 0 and "simulacao"."entrada" >= 0 and "simulacao"."subsidio" >= 0 and "simulacao"."valor_financiado" > 0 and "simulacao"."parcela_estimada" > 0 and "simulacao"."prazo_meses" between 1 and 420);--> statement-breakpoint
ALTER TYPE "public"."tipo_notificacao" ADD VALUE 'SIMULACAO_PRONTA';--> statement-breakpoint
CREATE TABLE "simulacao_proponente" (
	"simulacao_id" uuid NOT NULL,
	"ordem" integer NOT NULL,
	"nascimento" date NOT NULL,
	"renda" numeric(12, 2) NOT NULL,
	"participacao_pct" numeric(5, 2) NOT NULL,
	CONSTRAINT "simulacao_proponente_simulacao_id_ordem_pk" PRIMARY KEY("simulacao_id","ordem"),
	CONSTRAINT "simulacao_proponente_check" CHECK ("simulacao_proponente"."ordem" >= 1 and "simulacao_proponente"."renda" >= 0 and "simulacao_proponente"."participacao_pct" > 0 and "simulacao_proponente"."participacao_pct" <= 100)
);
--> statement-breakpoint
ALTER TABLE "simulacao_proponente" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "valor_avaliacao" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "cota_maxima_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "comprometimento_renda_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "prazo_maximo_meses" integer;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "carencia_meses" integer;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "sistema_amortizacao" text;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "seguradora" text;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "tipo_pagamento" text;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "juros_nominais" text;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "juros_efetivos" text;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "desconto_juros_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "tipo_pessoa" text;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "tipo_financiamento" text;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "cidade" text;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "item_produto" text;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "prazo_construcao_meses" integer;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "data_simulacao" date;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "fgts_tres_anos" boolean;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "subsidio_anterior" boolean;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "relacionamento_caixa" boolean;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "servidor_publico" boolean;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "credito_salario_ou_previdencia" boolean;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "mais_de_um_comprador" boolean;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "lote_alienado" boolean;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "pdf_chave" text;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "pdf_tipo" text;--> statement-breakpoint
ALTER TABLE "simulacao" ADD COLUMN "pdf_tamanho_bytes" integer;--> statement-breakpoint
ALTER TABLE "simulacao_proponente" ADD CONSTRAINT "simulacao_proponente_simulacao_id_simulacao_id_fk" FOREIGN KEY ("simulacao_id") REFERENCES "public"."simulacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "simulacao_pdf_chave_unico" ON "simulacao" USING btree ("pdf_chave") WHERE "simulacao"."pdf_chave" is not null;--> statement-breakpoint
ALTER TABLE "simulacao" ADD CONSTRAINT "simulacao_campos_do_pdf_check" CHECK (("simulacao"."valor_avaliacao" is null or "simulacao"."valor_avaliacao" >= 0)
				and ("simulacao"."cota_maxima_pct" is null or "simulacao"."cota_maxima_pct" between 0 and 100)
				and ("simulacao"."comprometimento_renda_pct" is null or "simulacao"."comprometimento_renda_pct" between 0 and 100)
				and ("simulacao"."desconto_juros_pct" is null or "simulacao"."desconto_juros_pct" between 0 and 100)
				and ("simulacao"."prazo_maximo_meses" is null or "simulacao"."prazo_maximo_meses" between 1 and 420)
				and ("simulacao"."carencia_meses" is null or "simulacao"."carencia_meses" between 0 and 420)
				and ("simulacao"."prazo_construcao_meses" is null or "simulacao"."prazo_construcao_meses" between 0 and 420));--> statement-breakpoint
ALTER TABLE "simulacao" ADD CONSTRAINT "simulacao_textos_check" CHECK (("sistema_amortizacao" is null or (length("sistema_amortizacao") between 1 and 120 and "sistema_amortizacao" = btrim("sistema_amortizacao"))) and ("seguradora" is null or (length("seguradora") between 1 and 120 and "seguradora" = btrim("seguradora"))) and ("tipo_pagamento" is null or (length("tipo_pagamento") between 1 and 120 and "tipo_pagamento" = btrim("tipo_pagamento"))) and ("juros_nominais" is null or (length("juros_nominais") between 1 and 120 and "juros_nominais" = btrim("juros_nominais"))) and ("juros_efetivos" is null or (length("juros_efetivos") between 1 and 120 and "juros_efetivos" = btrim("juros_efetivos"))) and ("tipo_pessoa" is null or (length("tipo_pessoa") between 1 and 120 and "tipo_pessoa" = btrim("tipo_pessoa"))) and ("tipo_financiamento" is null or (length("tipo_financiamento") between 1 and 120 and "tipo_financiamento" = btrim("tipo_financiamento"))) and ("cidade" is null or (length("cidade") between 1 and 120 and "cidade" = btrim("cidade"))) and ("item_produto" is null or (length("item_produto") between 1 and 120 and "item_produto" = btrim("item_produto"))));--> statement-breakpoint
ALTER TABLE "simulacao" ADD CONSTRAINT "simulacao_perguntas_check" CHECK (("fgts_tres_anos" is null and "subsidio_anterior" is null and "relacionamento_caixa" is null and "servidor_publico" is null and "credito_salario_ou_previdencia" is null and "mais_de_um_comprador" is null and "lote_alienado" is null) or ("fgts_tres_anos" is not null and "subsidio_anterior" is not null and "relacionamento_caixa" is not null and "servidor_publico" is not null and "credito_salario_ou_previdencia" is not null and "mais_de_um_comprador" is not null and "lote_alienado" is not null));--> statement-breakpoint
ALTER TABLE "simulacao" ADD CONSTRAINT "simulacao_pdf_check" CHECK (("simulacao"."pdf_chave" is null and "simulacao"."pdf_tipo" is null and "simulacao"."pdf_tamanho_bytes" is null)
				or ("simulacao"."pdf_chave" is not null and "simulacao"."pdf_tipo" is not null and "simulacao"."pdf_tamanho_bytes" is not null
					and "simulacao"."pdf_tipo" = 'application/pdf' and "simulacao"."pdf_tamanho_bytes" > 0));--> statement-breakpoint
ALTER TABLE "simulacao" ADD CONSTRAINT "simulacao_pdf_do_processo" CHECK ("simulacao"."pdf_chave" is null or "simulacao"."pdf_chave" like 'simulacao/' || "simulacao"."processo_id"::text || '/%');