-- Task 33 (decidida pelo Gabriel em 12/10): o banco que analisa o processo, gravado no envio.
-- ⚠️ SQL escrito à mão (o backfill vem antes do CHECK). No rebase, renumere o arquivo e ajuste o `when` e o
-- snapshot à mão; um `drizzle-kit generate` do zero perderia o backfill.
-- release: hold — o backfill afirma que todo processo já enviado foi à Caixa: só o Gabriel confirma isso
-- em produção (pergunta 3 da spec, respondida "sim" em 12/10) e aplica pelo `approve_hold`.
ALTER TABLE "processo_caixa" ADD COLUMN "banco" text;--> statement-breakpoint
-- Até hoje todo processo foi à Caixa por construção (ProcessoCaixa, PDF da Caixa).
UPDATE "processo_caixa" SET "banco" = 'CAIXA' WHERE "enviado_em" IS NOT NULL AND "banco" IS NULL;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_banco_check" CHECK ("processo_caixa"."banco" is null or "processo_caixa"."banco" in ('CAIXA', 'BANCO_DO_BRASIL', 'BRADESCO', 'ITAU', 'SANTANDER'));--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_banco_no_envio_check" CHECK ("processo_caixa"."enviado_em" is null or "processo_caixa"."banco" is not null);
