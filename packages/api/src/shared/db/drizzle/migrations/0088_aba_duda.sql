ALTER TYPE "public"."tipo_notificacao" ADD VALUE IF NOT EXISTS 'CONVERSA_PARA_A_EQUIPE';--> statement-breakpoint
CREATE TABLE "chave_da_duda" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"ligada" boolean NOT NULL,
	"atualizada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizada_por" uuid,
	CONSTRAINT "chave_da_duda_linha_unica" CHECK ("chave_da_duda"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "chave_da_duda" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "conversa" ADD COLUMN "chamado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversa" ADD COLUMN "chamado_motivo" varchar(160);--> statement-breakpoint
ALTER TABLE "conversa" ADD COLUMN "perfil_nome" varchar(120);--> statement-breakpoint
ALTER TABLE "conversa" ADD COLUMN "perfil_username" varchar(64);--> statement-breakpoint
ALTER TABLE "chave_da_duda" ADD CONSTRAINT "chave_da_duda_atualizada_por_usuario_id_fk" FOREIGN KEY ("atualizada_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Quem já espera a equipe hoje entra na lista da aba Duda (task 130.5): a passagem que ainda é a última coisa que mexeu na
-- conversa, a mesma régua do reenvio do e-mail (`reenviarPendentes`). A frase da IA não era guardada: o motivo é genérico.
UPDATE "conversa" v SET
	"chamado_em" = v."com_pessoa_desde",
	"chamado_motivo" = CASE p.motivo
		WHEN 'pediu_pessoa' THEN 'Pediu uma pessoa, ou a Duda não soube resolver'
		WHEN 'teto' THEN 'Passou do limite de respostas da Duda'
		ELSE 'A Duda não conseguiu responder'
	END
FROM (
	SELECT DISTINCT ON (entidade_id) entidade_id,
		dados -> 'passagem' ->> 'motivo' AS motivo,
		(dados -> 'passagem' ->> 'desde')::timestamptz AS desde
	FROM "evento_auditoria"
	WHERE entidade = 'conversa' AND acao = 'responder' AND dados ? 'passagem'
	ORDER BY entidade_id, em DESC
) p
WHERE p.entidade_id = v."id" AND v."canal" = 'INSTAGRAM' AND v."estado" = 'COM_PESSOA' AND v."com_pessoa_desde" = p.desde;
