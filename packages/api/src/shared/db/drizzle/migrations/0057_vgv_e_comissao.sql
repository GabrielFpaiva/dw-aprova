-- Task 70 · VGV e comissão (decisão 11 da supertask de 29/09). A venda congelada na negociação quando
-- o contrato é assinado, e o percentual da comissão na G05. Idempotente: pode rodar de novo.
ALTER TABLE "negociacao" ADD COLUMN IF NOT EXISTS "contrato_assinado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "negociacao" ADD COLUMN IF NOT EXISTS "vgv" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "negociacao" ADD COLUMN IF NOT EXISTS "comissao_percentual" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "negociacao" ADD COLUMN IF NOT EXISTS "comissao" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "regra_operacional" ADD COLUMN IF NOT EXISTS "comissao_percentual" numeric(5, 2);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "negociacao_contrato_assinado_em_idx" ON "negociacao" USING btree ("contrato_assinado_em");--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'negociacao_venda_inteira') THEN
		ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_venda_inteira" CHECK (("negociacao"."contrato_assinado_em" is null) = ("negociacao"."vgv" is null) and ("negociacao"."comissao_percentual" is null) = ("negociacao"."comissao" is null) and ("negociacao"."comissao_percentual" is null or "negociacao"."vgv" is not null));
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'negociacao_venda_positiva') THEN
		ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_venda_positiva" CHECK ("negociacao"."vgv" > 0 and "negociacao"."comissao_percentual" > 0 and "negociacao"."comissao_percentual" <= 100 and "negociacao"."comissao" >= 0);
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'negociacao_venda_depois_do_contrato') THEN
		ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_venda_depois_do_contrato" CHECK ("negociacao"."vgv" is null or "negociacao"."etapa" in ('CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE', 'CANCELADA'));
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'regra_operacional_comissao_percentual') THEN
		ALTER TABLE "regra_operacional" ADD CONSTRAINT "regra_operacional_comissao_percentual" CHECK ("regra_operacional"."comissao_percentual" > 0 and "regra_operacional"."comissao_percentual" <= 100);
	END IF;
END $$;--> statement-breakpoint
-- Os contratos de antes: a data é a do evento `avancar_etapa` que levou a negociação ao contrato, e o
-- VGV é o valor da unidade hoje (o de antes não foi guardado). Sem percentual na G05 até agora, ficam
-- sem comissão. Sem o evento, a negociação fica sem venda: uma data inventada contaria a venda no mês
-- errado (task 73). A unidade de valor 0 (o cadastro aceitava) também fica sem venda: o `CHECK` do VGV
-- positivo abortaria a migration. Só preenche quem ainda não tem: por isso roda de novo, à mão, depois
-- do deploy da API nova, para os contratos que a API de antes assinou sem VGV no meio (ver
-- docs/migrations-pendentes.md). Mudar este UPDATE muda o procedimento: ele é copiado de lá.
UPDATE "negociacao" n SET "contrato_assinado_em" = c.em, "vgv" = u.valor
FROM (
	SELECT e.entidade_id AS negociacao_id, min(e.em) AS em
	FROM "evento_auditoria" e
	WHERE e.acao = 'avancar_etapa' AND e.entidade = 'negociacao' AND e.dados ->> 'para' = 'CONTRATO_ASSINADO'
	GROUP BY e.entidade_id
) c, "unidade" u
WHERE c.negociacao_id = n.id AND u.id = n.unidade_id AND n.vgv IS NULL AND u.valor > 0
	AND n.etapa IN ('CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE', 'CANCELADA');
