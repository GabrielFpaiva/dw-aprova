CREATE TABLE "regra_operacional" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"processo_parado_dias" integer DEFAULT 10 NOT NULL,
	"cliente_sem_contato_dias" integer DEFAULT 7 NOT NULL,
	"atualizada_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "regra_operacional_linha_unica" CHECK ("regra_operacional"."id" = 1),
	CONSTRAINT "regra_operacional_prazos_positivos" CHECK ("regra_operacional"."processo_parado_dias" > 0 and "regra_operacional"."cliente_sem_contato_dias" > 0)
);
--> statement-breakpoint
ALTER TABLE "regra_operacional" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notificacao" ADD COLUMN "email_tentativas" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "evento_sinal_unico" ON "evento_auditoria" USING btree ("acao","entidade_id",("dados" ->> 'desde')) WHERE "evento_auditoria"."acao" in ('sinalizar_processo_parado', 'sinalizar_cliente_sem_contato');--> statement-breakpoint
-- Rotinas periódicas (spec 2026-09-22-rotinas-periodicas-design.md): o pg_cron agenda, o pg_net
-- chama a API, e a API executa. Escrito à mão: o drizzle-kit não gera extensão nem job.
CREATE EXTENSION IF NOT EXISTS pg_cron;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_net;--> statement-breakpoint
-- URL e token saem do Vault na hora de rodar, e não daqui: variam por ambiente, e segredo não entra
-- no repositório. Sem os dois no Vault o job roda e não chama nada — o WHERE é o que evita um erro
-- do pg_net a cada 15 minutos em ambiente não configurado. O pg_net desiste em 5 s por padrão; a
-- rotina diária pode levar mais, e se ele desistir a API termina o trabalho mesmo assim.
-- 11:00 UTC = 8 h em João Pessoa (UTC-3, sem horário de verão). cron.schedule com nome substitui o
-- job de mesmo nome, então rodar de novo não duplica.
SELECT cron.schedule(
	'dw-rotina-diaria',
	'0 11 * * *',
	$job$
	SELECT net.http_post(
		url := s.url || '/rotinas/diaria',
		headers := jsonb_build_object('content-type', 'application/json', 'x-rotinas-token', s.token),
		body := '{}'::jsonb,
		timeout_milliseconds := 60000
	)
	FROM (
		SELECT
			(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rotinas_url') AS url,
			(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rotinas_token') AS token
	) s
	WHERE s.url IS NOT NULL AND s.token IS NOT NULL
	$job$
);--> statement-breakpoint
SELECT cron.schedule(
	'dw-reenvio-de-emails',
	'*/15 * * * *',
	$job$
	SELECT net.http_post(
		url := s.url || '/rotinas/reenvio',
		headers := jsonb_build_object('content-type', 'application/json', 'x-rotinas-token', s.token),
		body := '{}'::jsonb,
		timeout_milliseconds := 60000
	)
	FROM (
		SELECT
			(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rotinas_url') AS url,
			(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rotinas_token') AS token
	) s
	WHERE s.url IS NOT NULL AND s.token IS NOT NULL
	$job$
);
