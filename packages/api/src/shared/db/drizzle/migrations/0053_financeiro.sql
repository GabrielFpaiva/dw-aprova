CREATE TYPE "public"."etapa_financeiro" AS ENUM('AGUARDANDO_PREFEITURA', 'PREFEITURA_PAGOU', 'NOTA_EMITIDA', 'PAGAMENTO_EFETUADO', 'ENCERRADO');--> statement-breakpoint
CREATE TYPE "public"."forma_de_pagamento" AS ENUM('PIX', 'TRANSFERENCIA', 'BOLETO', 'CHEQUE');--> statement-breakpoint
CREATE TABLE "financeiro" (
	"id" uuid PRIMARY KEY NOT NULL,
	"negociacao_id" uuid NOT NULL,
	"processo_id" uuid NOT NULL,
	"etapa" "etapa_financeiro" NOT NULL,
	"prefeitura_pagou_em" date,
	"nota_numero" varchar(60),
	"nota_emitida_em" date,
	"nota_valor" numeric(12, 2),
	"pagamento_em" date,
	"pagamento_valor" numeric(12, 2),
	"pagamento_forma" "forma_de_pagamento",
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"encerrado_em" timestamp with time zone,
	CONSTRAINT "financeiro_prefeitura_check" CHECK (("financeiro"."etapa" in ('PREFEITURA_PAGOU', 'NOTA_EMITIDA', 'PAGAMENTO_EFETUADO', 'ENCERRADO')) = ("financeiro"."prefeitura_pagou_em" is not null)),
	CONSTRAINT "financeiro_nota_check" CHECK (("financeiro"."etapa" in ('NOTA_EMITIDA', 'PAGAMENTO_EFETUADO', 'ENCERRADO')) = ("financeiro"."nota_numero" is not null)
				and ("financeiro"."nota_numero" is null) = ("financeiro"."nota_emitida_em" is null)
				and ("financeiro"."nota_numero" is null) = ("financeiro"."nota_valor" is null)
				and ("financeiro"."nota_numero" is null or ("financeiro"."nota_numero" = btrim("financeiro"."nota_numero") and "financeiro"."nota_numero" <> ''))
				and ("financeiro"."nota_valor" is null or "financeiro"."nota_valor" > 0)),
	CONSTRAINT "financeiro_pagamento_check" CHECK (("financeiro"."etapa" in ('PAGAMENTO_EFETUADO', 'ENCERRADO')) = ("financeiro"."pagamento_em" is not null)
				and ("financeiro"."pagamento_em" is null) = ("financeiro"."pagamento_valor" is null)
				and ("financeiro"."pagamento_em" is null) = ("financeiro"."pagamento_forma" is null)
				and ("financeiro"."pagamento_valor" is null or "financeiro"."pagamento_valor" > 0)),
	CONSTRAINT "financeiro_encerramento_check" CHECK (("financeiro"."etapa" = 'ENCERRADO') = ("financeiro"."encerrado_em" is not null))
);
--> statement-breakpoint
ALTER TABLE "financeiro" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "financeiro" ADD CONSTRAINT "financeiro_negociacao_id_negociacao_id_fk" FOREIGN KEY ("negociacao_id") REFERENCES "public"."negociacao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financeiro" ADD CONSTRAINT "financeiro_processo_id_processo_caixa_id_fk" FOREIGN KEY ("processo_id") REFERENCES "public"."processo_caixa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "financeiro_negociacao_unico" ON "financeiro" USING btree ("negociacao_id");--> statement-breakpoint
-- Task 68: a negociação que já chegou a CONFORME antes desta migration ganha o registro dela, aguardando
-- a prefeitura, datado da conformidade. A cancelada depois da conformidade fica sem (o financeiro dela
-- não anda). Reexecutar não duplica: o índice único da negociação barra, e o ON CONFLICT o ignora.
INSERT INTO "financeiro" ("id", "negociacao_id", "processo_id", "etapa", "criado_em", "atualizado_em")
SELECT DISTINCT ON (p."negociacao_id")
	gen_random_uuid(), p."negociacao_id", p."id", 'AGUARDANDO_PREFEITURA', p."encerrado_em", p."encerrado_em"
FROM "processo_caixa" p
JOIN "negociacao" n ON n."id" = p."negociacao_id"
WHERE p."etapa" = 'CONFORME' AND n."etapa" <> 'CANCELADA'
ORDER BY p."negociacao_id", p."encerrado_em" DESC, p."id" DESC
ON CONFLICT ("negociacao_id") DO NOTHING;
