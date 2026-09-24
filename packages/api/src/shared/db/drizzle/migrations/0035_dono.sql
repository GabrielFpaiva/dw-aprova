-- Hub sem admin, fase 2 (spec 2026-09-23-hub-sem-admin-design.md, "Migração de dados").
-- ADMIN_GERAL vira DONO em usuario, convite e no app_metadata do Auth, na mesma transação.
-- ADMIN_IMOVEIS não vira Dono: o Dono vê todos os clientes, e nem todo mundo com esse papel tem o
-- cargo. A migração recusa se sobrar algum ativo ou convite pendente — o admin decide pessoa a
-- pessoa antes. Também recusa com troca ou cancelamento pendente: o corretor faz isso direto desde
-- a fase 1, e aprovar uma antiga por SQL deixaria unidade presa.
-- acesso_negado e evento_auditoria guardam o papel da época e não se tocam.
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM usuario WHERE papel = 'ADMIN_IMOVEIS' AND ativo) THEN
		RAISE EXCEPTION 'Ainda há usuário ativo ADMIN_IMOVEIS: troque o papel (ADMIN_GERAL vira DONO) ou desative antes da fase 2';
	END IF;
	IF EXISTS (SELECT 1 FROM convite WHERE papel = 'ADMIN_IMOVEIS' AND aceito_em IS NULL AND expira_em > now()) THEN
		RAISE EXCEPTION 'Ainda há convite pendente ADMIN_IMOVEIS: revogue ou reconvide com outro papel';
	END IF;
	IF EXISTS (
		SELECT 1 FROM solicitacao
		WHERE estado = 'PENDENTE' AND tipo IN ('TROCA_DE_UNIDADE', 'CANCELAMENTO')
	) THEN
		RAISE EXCEPTION 'Ainda há solicitação de troca ou cancelamento pendente: decida antes da fase 2';
	END IF;

	UPDATE usuario SET papel = 'DONO' WHERE papel = 'ADMIN_GERAL';
	-- Diferente da guarda de ADMIN_IMOVEIS acima, aqui não filtra por expira_em: um convite
	-- ADMIN_GERAL expirado e não aceito também vira DONO de propósito — é inofensivo (ninguém
	-- aceita convite vencido) e evita sobrar ADMIN_GERAL solto na tabela.
	UPDATE convite SET papel = 'DONO' WHERE papel = 'ADMIN_GERAL' AND aceito_em IS NULL;

	-- Onde há Supabase Auth (a 0003 faz o mesmo teste). O banco decide o papel da requisição; o
	-- claim só precisa ser conhecido, e o verifyToken ainda tolera ADMIN_GERAL até a sessão renovar.
	IF EXISTS (
		SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users'
	) THEN
		-- EditarPermissoes troca o papel só em usuario: quem era admin e foi promovido ou rebaixado
		-- ainda leva o papel antigo no Auth. O claim de admin antigo passa a ser o papel do banco
		-- (já DONO para quem era ADMIN_GERAL). A conta inativa ADMIN_IMOVEIS fica como está.
		UPDATE auth.users a
		SET raw_app_meta_data = jsonb_set(a.raw_app_meta_data, '{papel}', to_jsonb(u.papel::text))
		FROM usuario u
		WHERE u.id = a.id
			AND a.raw_app_meta_data->>'papel' IN ('ADMIN_GERAL', 'ADMIN_IMOVEIS')
			AND u.papel <> a.raw_app_meta_data->>'papel';
		-- Conta no Auth sem linha em usuario: não entra no Hub de qualquer jeito, mas não fica ADMIN_GERAL.
		UPDATE auth.users
		SET raw_app_meta_data = jsonb_set(raw_app_meta_data, '{papel}', '"DONO"')
		WHERE raw_app_meta_data->>'papel' = 'ADMIN_GERAL';
	END IF;
END
$$;
