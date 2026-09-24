-- A reconsulta de crédito a cada 30 minutos (spec 2026-09-22-consulta-de-credito-design.md).
--
-- Consulta sem resposta do bureau fica FALHOU, e o cliente fica em CPF_INFORMADO até alguém
-- reconsultar. O intervalo entre tentativas do mesmo CPF (1 h) e o teto (5) estão em
-- credito/regras.ts; o cron só precisa passar com frequência maior que o intervalo.
--
-- cron.schedule com nome substitui o job de mesmo nome, então rodar de novo não duplica.
SELECT cron.schedule(
	'dw-reconsulta-de-credito',
	'*/30 * * * *',
	$job$
	SELECT net.http_post(
		url := s.url || '/rotinas/reconsulta-de-credito',
		headers := jsonb_build_object('content-type', 'application/json', 'x-rotinas-token', s.token),
		body := '{}'::jsonb,
		timeout_milliseconds := 30000
	)
	FROM (
		SELECT
			(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rotinas_url') AS url,
			(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rotinas_token') AS token
	) s
	WHERE s.url IS NOT NULL AND s.token IS NOT NULL
	$job$
);
