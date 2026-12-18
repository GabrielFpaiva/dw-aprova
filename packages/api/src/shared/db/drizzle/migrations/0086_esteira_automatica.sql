ALTER TYPE "public"."tipo_notificacao" ADD VALUE 'LEAD_SEM_CONTATO';--> statement-breakpoint
ALTER TYPE "public"."tipo_notificacao" ADD VALUE 'LEAD_DEVOLVIDO';--> statement-breakpoint
CREATE TABLE "esteira_de_leads" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"ligada" boolean DEFAULT false NOT NULL,
	"ligada_em" timestamp with time zone,
	"prazo_do_aceite_minutos" integer DEFAULT 5 NOT NULL,
	"tentativas" integer DEFAULT 3 NOT NULL,
	"abre_as" integer DEFAULT 8 NOT NULL,
	"fecha_as" integer DEFAULT 20 NOT NULL,
	"cobranca_minutos" integer DEFAULT 60 NOT NULL,
	"aviso_a_gerente_minutos" integer DEFAULT 180 NOT NULL,
	"atualizada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizada_por" uuid,
	CONSTRAINT "esteira_de_leads_linha_unica" CHECK ("esteira_de_leads"."id" = 1),
	CONSTRAINT "esteira_de_leads_ligada_tem_data" CHECK (not "esteira_de_leads"."ligada" or "esteira_de_leads"."ligada_em" is not null),
	CONSTRAINT "esteira_de_leads_numeros" CHECK ("esteira_de_leads"."prazo_do_aceite_minutos" between 1 and 120 and "esteira_de_leads"."tentativas" between 1 and 20 and "esteira_de_leads"."cobranca_minutos" between 1 and 1440 and "esteira_de_leads"."aviso_a_gerente_minutos" > "esteira_de_leads"."cobranca_minutos" and "esteira_de_leads"."aviso_a_gerente_minutos" <= 2880),
	CONSTRAINT "esteira_de_leads_horario" CHECK ("esteira_de_leads"."abre_as" between 0 and 23 and "esteira_de_leads"."fecha_as" between 1 and 24 and "esteira_de_leads"."abre_as" < "esteira_de_leads"."fecha_as")
);
--> statement-breakpoint
ALTER TABLE "esteira_de_leads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "esteira_do_lead" (
	"lead_id" uuid PRIMARY KEY NOT NULL,
	"entrou_em" timestamp with time zone NOT NULL,
	"desfecho" varchar(16),
	"encerrada_em" timestamp with time zone,
	"envio_aceito_id" uuid,
	"cobrado_em" timestamp with time zone,
	"gerente_avisada_em" timestamp with time zone,
	"cobranca_encerrada_em" timestamp with time zone,
	CONSTRAINT "esteira_do_lead_desfecho_valido" CHECK ("esteira_do_lead"."desfecho" is null or "esteira_do_lead"."desfecho" in ('ACEITO', 'DEVOLVIDO', 'MANUAL', 'FORA_DA_FILA')),
	CONSTRAINT "esteira_do_lead_desfecho_tem_data" CHECK (("esteira_do_lead"."desfecho" is null) = ("esteira_do_lead"."encerrada_em" is null))
);
--> statement-breakpoint
ALTER TABLE "esteira_do_lead" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "envio_de_lead" ALTER COLUMN "enviado_por" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "usuario" ADD COLUMN "recebe_leads" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "esteira_de_leads" ADD CONSTRAINT "esteira_de_leads_atualizada_por_usuario_id_fk" FOREIGN KEY ("atualizada_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "esteira_do_lead" ADD CONSTRAINT "esteira_do_lead_lead_id_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."lead"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "esteira_do_lead" ADD CONSTRAINT "esteira_do_lead_envio_aceito_id_envio_de_lead_id_fk" FOREIGN KEY ("envio_aceito_id") REFERENCES "public"."envio_de_lead"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "esteira_do_lead_aberta_idx" ON "esteira_do_lead" USING btree ("entrou_em") WHERE "esteira_do_lead"."desfecho" is null;--> statement-breakpoint
CREATE INDEX "esteira_do_lead_cobranca_idx" ON "esteira_do_lead" USING btree ("encerrada_em") WHERE "esteira_do_lead"."desfecho" = 'ACEITO' and "esteira_do_lead"."cobranca_encerrada_em" is null and "esteira_do_lead"."gerente_avisada_em" is null;--> statement-breakpoint
-- release: hold
--
-- A esteira automática dos leads (08/12/2026), a cada minuto: o prazo de cada corretor é de minutos, e a rotina de
-- 15 em 15 (a menor que havia) deixaria o lead parado até 15 minutos depois de cada expiração.
--
-- Só chama a API com a esteira ligada: a esteira nasce desligada (sem linha em esteira_de_leads, ou ligada = false),
-- e enquanto estiver desligada o job não faz requisição nenhuma. O horário (8 h às 20 h) é da API, que lê as regras:
-- de noite a rotina ainda põe os leads novos na esteira, para saírem às 8 h.
--
-- cron.schedule com nome substitui o job de mesmo nome, então rodar de novo não duplica. Timeout curto: a passada é
-- rápida por desenho, e travar atrasaria a do minuto seguinte (que de qualquer forma não duplica envio: trava o lead).
SELECT cron.schedule(
	'dw-esteira-de-leads',
	'* * * * *',
	$job$
	SELECT net.http_post(
		url := s.url || '/rotinas/esteira',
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
		AND EXISTS (SELECT 1 FROM public.esteira_de_leads e WHERE e.ligada)
	$job$
);
