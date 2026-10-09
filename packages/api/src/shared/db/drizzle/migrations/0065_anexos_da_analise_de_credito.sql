-- Task 96 (reunião de 08/10): o print e a descrição que o correspondente anexa à análise de crédito,
-- em qualquer resultado e opcionais. Só soma: colunas nulas e CHECKs que todo processo de hoje já cumpre
-- (nenhum tem anexo), então a API anterior segue no ar enquanto a migration é aplicada.
ALTER TABLE "processo_caixa" ADD COLUMN "credito_descricao" text;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "credito_print_chave" text;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD COLUMN "credito_print_tipo" text;--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_credito_anexos_check" CHECK (("processo_caixa"."credito_print_chave" is null) = ("processo_caixa"."credito_print_tipo" is null) and ("processo_caixa"."credito_resultado" is not null or ("processo_caixa"."credito_descricao" is null and "processo_caixa"."credito_print_chave" is null)) and ("processo_caixa"."credito_descricao" is null or ("processo_caixa"."credito_descricao" = trim("processo_caixa"."credito_descricao") and char_length("processo_caixa"."credito_descricao") between 1 and 1000)));--> statement-breakpoint
ALTER TABLE "processo_caixa" ADD CONSTRAINT "processo_caixa_print_do_processo" CHECK ("processo_caixa"."credito_print_chave" is null or "processo_caixa"."credito_print_chave" like 'analise/' || "processo_caixa"."id"::text || '/%');