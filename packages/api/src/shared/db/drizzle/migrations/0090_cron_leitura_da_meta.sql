-- release: hold
--
-- A leitura da conta de anúncios da Meta (task 130.6), de hora em hora (decisão do Gabriel em 27/12/2026). No minuto 5,
-- para não cair junto da rotina das 8 h.
--
-- Sem META_ADS_TOKEN na API, a rota falha, o log diz por quê e nada é gravado: a tela segue com o que tinha.
--
-- cron.schedule com nome substitui o job de mesmo nome, então rodar de novo não duplica. O prazo é o do pg_net esperar a
-- resposta, mais longo que o das outras porque a primeira leitura busca 13 meses.
SELECT cron.schedule(
	'dw-leitura-da-meta',
	'5 * * * *',
	$job$
	SELECT net.http_post(
		url := s.url || '/rotinas/leitura-da-meta',
		headers := jsonb_build_object('content-type', 'application/json', 'x-rotinas-token', s.token),
		body := '{}'::jsonb,
		timeout_milliseconds := 120000
	)
	FROM (
		SELECT
			(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rotinas_url') AS url,
			(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rotinas_token') AS token
	) s
	WHERE s.url IS NOT NULL AND s.token IS NOT NULL
	$job$
);
