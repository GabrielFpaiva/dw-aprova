-- Custom SQL migration file, put your code below! --
-- O histórico do pedido do titular é append-only como evento_documento: quem barra UPDATE e DELETE,
-- dono da tabela incluído, é o trigger. O REVOKE é defesa em profundidade contra a Data API.
CREATE TRIGGER "evento_pedido_titular_append_only"
	BEFORE UPDATE OR DELETE ON "evento_pedido_titular"
	FOR EACH ROW EXECUTE FUNCTION "public"."bloquear_alteracao_append_only"();--> statement-breakpoint
REVOKE UPDATE, DELETE ON TABLE "evento_pedido_titular" FROM authenticated, anon, service_role;
