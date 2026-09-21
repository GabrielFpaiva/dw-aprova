CREATE TYPE "public"."autor_tipo" AS ENUM('USUARIO', 'CLIENTE', 'SISTEMA');--> statement-breakpoint
CREATE TABLE "evento_auditoria" (
	"id" uuid PRIMARY KEY NOT NULL,
	"acao" text NOT NULL,
	"autor_tipo" "autor_tipo" NOT NULL,
	"autor_id" uuid,
	"autor_nome" text,
	"autor_papel" text,
	"entidade" text NOT NULL,
	"entidade_id" uuid NOT NULL,
	"cliente_id" uuid,
	"dados" jsonb NOT NULL,
	"em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "evento_auditoria" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "evento_auditoria_cliente_idx" ON "evento_auditoria" USING btree ("cliente_id","em");--> statement-breakpoint
CREATE INDEX "evento_auditoria_em_idx" ON "evento_auditoria" USING btree ("em");--> statement-breakpoint
-- Append-only, pelo mesmo caminho de "evento_documento" (migration 0010): o trigger reusa
-- "bloquear_alteracao_append_only" e barra UPDATE e DELETE de qualquer role — inclusive
-- "postgres", dona da tabela e a role que a API usa, que ignora REVOKE.
CREATE TRIGGER "evento_auditoria_append_only"
	BEFORE UPDATE OR DELETE ON "evento_auditoria"
	FOR EACH ROW EXECUTE FUNCTION "public"."bloquear_alteracao_append_only"();--> statement-breakpoint
-- Defesa em profundidade contra a Data API; não é o mecanismo. Ver o comentário da 0010.
REVOKE UPDATE, DELETE ON TABLE "evento_auditoria" FROM authenticated, anon, service_role;
