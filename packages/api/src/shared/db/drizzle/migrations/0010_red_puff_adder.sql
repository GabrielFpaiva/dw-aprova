CREATE TYPE "public"."acao_documento" AS ENUM('ABERTURA', 'DOWNLOAD');--> statement-breakpoint
CREATE TYPE "public"."finalidade_download" AS ENUM('ENVIAR_CAIXA', 'ANEXAR_EXIGENCIA', 'OUTRO');--> statement-breakpoint
CREATE TYPE "public"."origem_documento" AS ENUM('APP', 'WHATSAPP');--> statement-breakpoint
CREATE TYPE "public"."situacao_documento" AS ENUM('ENVIANDO', 'AGUARDANDO_REVISAO', 'APROVADO', 'DEVOLVIDO');--> statement-breakpoint
CREATE TYPE "public"."tipo_documento" AS ENUM('RG_CPF', 'COMPROVANTE_RENDA', 'COMPROVANTE_RESIDENCIA', 'CERTIDAO_ESTADO_CIVIL', 'CERTIDAO_NASCIMENTO', 'EXTRATO_BANCARIO', 'CONTRACHEQUE', 'CARTEIRA_TRABALHO', 'IMPOSTO_RENDA', 'FGTS');--> statement-breakpoint
ALTER TYPE "public"."tipo_solicitacao" ADD VALUE 'LIBERACAO_DE_ACESSO';--> statement-breakpoint
CREATE TABLE "acesso_documento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"negociacao_id" uuid NOT NULL,
	"concedido_a" uuid NOT NULL,
	"concedido_por" uuid NOT NULL,
	"motivo" text NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "acesso_documento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "documento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cliente_id" uuid NOT NULL,
	"negociacao_id" uuid,
	"tipo" "tipo_documento" NOT NULL,
	"origem" "origem_documento" NOT NULL,
	"situacao" "situacao_documento" DEFAULT 'ENVIANDO' NOT NULL,
	"nome_arquivo" text NOT NULL,
	"content_type" text NOT NULL,
	"tamanho_bytes" integer NOT NULL,
	"tentativa" integer DEFAULT 1 NOT NULL,
	"anexado_por" uuid,
	"revisado_por" uuid,
	"revisado_em" timestamp with time zone,
	"motivo_devolucao" text,
	"enviado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "documento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "evento_documento" (
	"id" uuid PRIMARY KEY NOT NULL,
	"documento_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"acao" "acao_documento" NOT NULL,
	"finalidade" "finalidade_download",
	"descricao" text,
	"em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evento_documento_finalidade_consistente" CHECK (("evento_documento"."acao" = 'ABERTURA' and "evento_documento"."finalidade" is null and "evento_documento"."descricao" is null) or ("evento_documento"."acao" = 'DOWNLOAD' and "evento_documento"."finalidade" is not null and ("evento_documento"."finalidade" <> 'OUTRO' or "evento_documento"."descricao" is not null)))
);
--> statement-breakpoint
ALTER TABLE "evento_documento" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "acesso_documento" ADD CONSTRAINT "acesso_documento_negociacao_id_negociacao_id_fk" FOREIGN KEY ("negociacao_id") REFERENCES "public"."negociacao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "acesso_documento" ADD CONSTRAINT "acesso_documento_concedido_a_usuario_id_fk" FOREIGN KEY ("concedido_a") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "acesso_documento" ADD CONSTRAINT "acesso_documento_concedido_por_usuario_id_fk" FOREIGN KEY ("concedido_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_negociacao_id_negociacao_id_fk" FOREIGN KEY ("negociacao_id") REFERENCES "public"."negociacao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_anexado_por_usuario_id_fk" FOREIGN KEY ("anexado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documento" ADD CONSTRAINT "documento_revisado_por_usuario_id_fk" FOREIGN KEY ("revisado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento_documento" ADD CONSTRAINT "evento_documento_documento_id_documento_id_fk" FOREIGN KEY ("documento_id") REFERENCES "public"."documento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento_documento" ADD CONSTRAINT "evento_documento_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "acesso_documento_busca_idx" ON "acesso_documento" USING btree ("negociacao_id","concedido_a");--> statement-breakpoint
CREATE UNIQUE INDEX "documento_tipo_vivo_unico" ON "documento" USING btree ("cliente_id","tipo","negociacao_id") WHERE "documento"."situacao" not in ('DEVOLVIDO') and "documento"."negociacao_id" is not null;--> statement-breakpoint
CREATE INDEX "documento_cliente_idx" ON "documento" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "documento_negociacao_idx" ON "documento" USING btree ("negociacao_id");--> statement-breakpoint
CREATE INDEX "documento_situacao_idx" ON "documento" USING btree ("situacao");--> statement-breakpoint
CREATE INDEX "evento_documento_documento_idx" ON "evento_documento" USING btree ("documento_id","em");--> statement-breakpoint
-- Nem posse de tabela nem REVOKE bastam contra a própria role da API: "postgres" é dona de
-- "evento_documento" e "acesso_documento" em todo ambiente (local e produção, ver
-- docs/ambientes-supabase.md), e o dono de uma tabela ignora GRANT/REVOKE sobre ela. Um
-- trigger é a única coisa que barra também o dono. ERRCODE 'DW001' é escolhido à mão — não
-- colide com nenhuma classe padrão do Postgres — para que um teste afirme esta falha
-- específica, e não "algo estourou".
CREATE FUNCTION "public"."bloquear_alteracao_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'tabela "%" é append-only: % não é permitido', TG_TABLE_NAME, TG_OP
		USING ERRCODE = 'DW001';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "evento_documento_append_only"
	BEFORE UPDATE OR DELETE ON "evento_documento"
	FOR EACH ROW EXECUTE FUNCTION "public"."bloquear_alteracao_append_only"();--> statement-breakpoint
CREATE TRIGGER "acesso_documento_append_only"
	BEFORE UPDATE OR DELETE ON "acesso_documento"
	FOR EACH ROW EXECUTE FUNCTION "public"."bloquear_alteracao_append_only"();--> statement-breakpoint
-- Nenhuma role de Data API (anon, authenticated, service_role) tem UPDATE/DELETE nestas duas
-- tabelas por padrão — a ACL default do schema já nega, e nunca concedeu (conferido em
-- negociacao, tabela pré-existente com a mesma ausência). Este REVOKE não muda esse fato;
-- ele é defesa em profundidade contra um GRANT futuro que reabra a ACL default, e documenta
-- a intenção. O que ele NÃO cobre — e nunca cobriria — é "postgres", a role dona das tabelas
-- e a mesma que a API usa para conectar em todo ambiente: dono ignora REVOKE. Quem barra a
-- escrita, dono incluído, é o trigger acima.
REVOKE UPDATE, DELETE ON TABLE "evento_documento" FROM authenticated, anon, service_role;
REVOKE UPDATE, DELETE ON TABLE "acesso_documento" FROM authenticated, anon, service_role;