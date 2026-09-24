-- Carteira nova só em nome de corretor ativo (fase 2B, review da #79).
--
-- A saída do corretor transfere a carteira e o desativa na mesma transação, com a linha dele
-- travada. Um cadastro, uma negociação, um interesse ou uma visita já em andamento, porém, gravaria
-- depois o corretor_id que leu antes — e a linha nova ficaria presa a uma conta inativa. O trigger
-- relê o corretor com `for share` no momento da gravação: espera a saída em andamento terminar e,
-- se ela terminou, recusa. É o banco, e não cada usecase, porque são quatro tabelas e vários
-- caminhos de escrita.
--
-- Só quando o corretor muda (ou nasce): salvar a entidade com o mesmo corretor_id — uma negociação
-- antiga de quem já saiu, por exemplo — não passa por aqui.
CREATE OR REPLACE FUNCTION exigir_corretor_ativo() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM usuario
		WHERE id = NEW.corretor_id AND ativo AND papel = 'CORRETOR'
		FOR SHARE
	) THEN
		RAISE EXCEPTION 'carteira em nome de corretor inativo ou que não é corretor: %', NEW.corretor_id
			USING ERRCODE = 'check_violation';
	END IF;
	RETURN NEW;
END
$$;
--> statement-breakpoint
DO $$
DECLARE
	tabela text;
BEGIN
	FOREACH tabela IN ARRAY ARRAY['cliente', 'negociacao', 'interesse', 'visita'] LOOP
		EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', tabela || '_corretor_ativo_ins', tabela);
		EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', tabela || '_corretor_ativo_upd', tabela);
		EXECUTE format(
			'CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW WHEN (NEW.corretor_id IS NOT NULL) EXECUTE FUNCTION exigir_corretor_ativo()',
			tabela || '_corretor_ativo_ins', tabela);
		EXECUTE format(
			'CREATE TRIGGER %I BEFORE UPDATE OF corretor_id ON %I FOR EACH ROW WHEN (NEW.corretor_id IS NOT NULL AND NEW.corretor_id IS DISTINCT FROM OLD.corretor_id) EXECUTE FUNCTION exigir_corretor_ativo()',
			tabela || '_corretor_ativo_upd', tabela);
	END LOOP;
END
$$;
