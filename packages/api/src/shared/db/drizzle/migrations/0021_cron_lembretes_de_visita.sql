-- Os avisos de visita a cada 10 minutos.
--
-- Por que não na rotina diária, onde nasceram: ela roda '0 11 * * *', uma vez por dia. Uma
-- confirmação criada às 8h05 esperaria quase 24 h e chegaria depois do corte de seis horas do
-- consumidor — nunca sairia. O lembrete de 2 h antes seria descartado quase sempre, porque a hora
-- dele raramente cai às 8 h. O reenvio de e-mail já roda a cada 15 pelo mesmo motivo.
--
-- cron.schedule com nome substitui o job de mesmo nome, então rodar de novo não duplica. O
-- timeout é menor que o da diária: esta execução é curta por desenho, e travar por um minuto
-- atrasaria a rodada seguinte.
SELECT cron.schedule(
	'dw-lembretes-de-visita',
	'*/10 * * * *',
	$job$
	SELECT net.http_post(
		url := s.url || '/rotinas/lembretes',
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
