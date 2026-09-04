-- Amarra o perfil à conta de autenticação.
--
-- Sem isso, apagar a conta no Supabase Auth deixa a linha de `usuario` para trás: a tela da
-- equipe passa a listar alguém que não consegue entrar, e o unique de e-mail impede
-- reconvidar o mesmo endereço.
--
-- A constraint é criada só onde existe o que referenciar. O ambiente local ainda roda um
-- Postgres puro, sem o schema `auth`; quando ele virar Supabase CLI, esta migration passa a
-- valer nos dois lugares. Onde não há Auth também não há como criar órfão.
DO $$
BEGIN
	IF EXISTS (
		SELECT 1 FROM information_schema.tables
		WHERE table_schema = 'auth' AND table_name = 'users'
	) THEN
		ALTER TABLE "usuario"
			ADD CONSTRAINT "usuario_id_auth_users_fk"
			FOREIGN KEY ("id") REFERENCES auth.users(id) ON DELETE CASCADE;
	END IF;
END
$$;
