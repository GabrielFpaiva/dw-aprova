-- Task 88: o PDF do formulário assinado, que o corretor sobe ao registrar o marco 4 (assinado recebido).
-- Só soma: coluna nula e um CHECK que todo processo de hoje já cumpre (nenhum tem o arquivo), então a API
-- anterior segue no ar enquanto a migration é aplicada.
ALTER TABLE "processo_caixa" ADD COLUMN "assinado_chave" text;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_assinado_do_processo" CHECK ("processo_caixa"."assinado_chave" is null or ("processo_caixa"."assinado_em" is not null and "processo_caixa"."assinado_chave" like 'formulario/' || "processo_caixa"."id"::text || '/%' and "processo_caixa"."assinado_chave" is distinct from "processo_caixa"."formulario_chave"));