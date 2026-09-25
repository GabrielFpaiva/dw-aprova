-- O claim de papel no Auth acompanha o papel em usuario.
--
-- O verifyToken recusa token cujo claim não é um papel conhecido, antes de o banco dizer o papel
-- que vale. EditarPermissoes troca o papel só em usuario, então uma conta antiga ADMIN_IMOVEIS que
-- ganhasse papel atual e fosse reativada continuaria barrada pelo claim velho (review da #76).
-- O trigger copia o papel na mesma transação da troca, sem chamada HTTP ao Auth.
--
-- Onde não há schema auth (Postgres puro), a função não faz nada — o mesmo teste da 0003 e da 0036.
-- SECURITY DEFINER: quem escreve em auth.users é o dono da função (quem roda a migration), não a
-- conexão da aplicação.
CREATE OR REPLACE FUNCTION sincronizar_papel_no_auth() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
	IF to_regclass('auth.users') IS NOT NULL THEN
		EXECUTE 'UPDATE auth.users
			SET raw_app_meta_data = coalesce(raw_app_meta_data, ''{}''::jsonb) || jsonb_build_object(''papel'', $1::text)
			WHERE id = $2'
		USING NEW.papel, NEW.id;
	END IF;
	RETURN NEW;
END
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS usuario_papel_no_auth ON usuario;
--> statement-breakpoint
CREATE TRIGGER usuario_papel_no_auth
	AFTER UPDATE OF papel ON usuario
	FOR EACH ROW
	WHEN (OLD.papel IS DISTINCT FROM NEW.papel)
	EXECUTE FUNCTION sincronizar_papel_no_auth();
