-- Task 73 · O vendedor congelado no contrato (decisão do Pablo de 30/09: a venda de quem sai fica
-- com ele, e não vai para ninguém). `negociacao.vendedor_id` é o corretor da negociação no instante
-- da assinatura; a transferência de carteira e a desativação mudam só o `corretor_id`. Vem numa
-- migration própria, e não dentro da 0061, porque a 0061 já está na `main` e pode já ter rodado em
-- produção. Idempotente: pode rodar de novo. A conferência de cada constraint olha a tabela
-- (`conrelid`), e não só o nome: no Postgres de teste compartilhado, com um schema por worktree, o
-- nome sozinho acha a constraint de outro schema e pula a criação neste.
ALTER TABLE "negociacao" ADD COLUMN IF NOT EXISTS "vendedor_id" uuid;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'negociacao_vendedor_id_usuario_id_fk' AND conrelid = '"negociacao"'::regclass) THEN
		ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_vendedor_id_usuario_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'negociacao_vendedor_so_com_contrato' AND conrelid = '"negociacao"'::regclass) THEN
		ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_vendedor_so_com_contrato" CHECK ("negociacao"."vendedor_id" is null or "negociacao"."contrato_assinado_em" is not null);
	END IF;
END $$;--> statement-breakpoint
-- O vendedor dos contratos de antes: o último corretor que agiu na negociação até o instante do
-- contrato. Desde a fase 1D quem registra o contrato é o corretor dono da negociação (o escopo não
-- deixa outro), e o evento `avancar_etapa` do contrato é o último; antes dela o administrador
-- registrava, e vale o último evento de um corretor (a criação, a documentação). Sem nenhum corretor
-- na trilha, fica o `corretor_id` de hoje: é o que a leitura contava até aqui. `autor_papel` é texto,
-- e o enum `autor_tipo` vem comparado como texto (nenhum valor de enum deste lote). Só preenche quem
-- ainda não tem: por isso roda de novo, à mão, depois do deploy da API que grava o vendedor (ver
-- docs/migrations-pendentes.md). Mudar este UPDATE muda o procedimento: ele é copiado de lá.
UPDATE "negociacao" n SET "vendedor_id" = coalesce((
	SELECT e.autor_id
	FROM "evento_auditoria" e JOIN "usuario" u ON u.id = e.autor_id
	WHERE e.entidade = 'negociacao' AND e.entidade_id = n.id AND e.autor_tipo::text = 'USUARIO'
		AND e.autor_papel = 'CORRETOR' AND e.em <= n.contrato_assinado_em
	ORDER BY e.em DESC, e.id DESC
	LIMIT 1
), n.corretor_id)
WHERE n.contrato_assinado_em IS NOT NULL AND n.vendedor_id IS NULL;
