-- Task 59 (spec 2026-09-30-task-59-dono-vira-gerente-design.md): DONO vira GERENTE em usuario,
-- convite e no app_metadata do Auth, no molde da 0036. `papel` é varchar(24) sem CHECK: não há
-- restrição a trocar.
-- evento_auditoria e acesso_negado guardam o papel da época e não se tocam: a A12 lê o DONO antigo
-- como Gerente.
-- Em usuario, o trigger da 0037 (usuario_papel_no_auth) já leva o papel novo ao Auth na mesma
-- transação. O UPDATE em auth.users abaixo cobre a conta no Auth sem linha em usuario, e o banco sem o
-- trigger. Onde não há schema auth (Postgres puro), ele não roda — o mesmo teste da 0037.
-- Convite aceito também troca: ninguém lê o papel dele, e não sobra DONO solto na tabela.
UPDATE usuario SET papel = 'GERENTE' WHERE papel = 'DONO';
--> statement-breakpoint
UPDATE convite SET papel = 'GERENTE' WHERE papel = 'DONO';
--> statement-breakpoint
DO $$
BEGIN
	IF to_regclass('auth.users') IS NOT NULL THEN
		EXECUTE 'UPDATE auth.users
			SET raw_app_meta_data = jsonb_set(raw_app_meta_data, ''{papel}'', ''"GERENTE"'')
			WHERE raw_app_meta_data->>''papel'' = ''DONO''';
	END IF;
END
$$;
