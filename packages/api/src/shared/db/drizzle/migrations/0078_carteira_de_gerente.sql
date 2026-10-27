-- A gerente também tem carteira (task 118): `cliente`, `negociacao`, `interesse` e `visita` aceitam como
-- `corretor_id`, e `lead.responsavel_id` como responsável, um usuário ativo CORRETOR ou GERENTE. Inativo e os
-- outros papéis (CORRESPONDENTE) continuam recusados com 23514. Só as duas funções mudam, com o corpo da 0038 e
-- da 0055 e o `papel IN`; os triggers (quando disparam, em que colunas) ficam como estão.
CREATE OR REPLACE FUNCTION exigir_corretor_ativo() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM usuario
		WHERE id = NEW.corretor_id AND ativo AND papel IN ('CORRETOR', 'GERENTE')
		FOR SHARE
	) THEN
		RAISE EXCEPTION 'carteira em nome de usuário inativo ou que não pode ter carteira: %', NEW.corretor_id
			USING ERRCODE = 'check_violation';
	END IF;
	RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION exigir_responsavel_ativo() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM usuario
		WHERE id = NEW.responsavel_id AND ativo AND papel IN ('CORRETOR', 'GERENTE')
		FOR SHARE
	) THEN
		RAISE EXCEPTION 'lead em nome de usuário inativo ou que não pode ter carteira: %', NEW.responsavel_id
			USING ERRCODE = 'check_violation';
	END IF;
	RETURN NEW;
END
$$;
