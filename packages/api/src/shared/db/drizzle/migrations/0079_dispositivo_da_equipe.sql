-- Push para a equipe do Hub: o aparelho de quem usa o Hub (`dispositivo_da_equipe`), ao lado do `dispositivo`
-- do cliente. Só adiciona: tabela nova, sem tocar em nenhuma existente.
-- `CREATE TABLE` sem `IF NOT EXISTS` de propósito: o verificador do release só aceita a FK e o índice único
-- sem espera quando a própria migration cria a tabela (`IF NOT EXISTS` não prova que ela é nova). A migration
-- roda numa transação, então uma falha no meio não deixa a tabela pela metade.
-- A FK é conferida pela tabela (`conrelid`), e não só pelo nome, por causa dos vários schemas no mesmo banco.
CREATE TABLE "dispositivo_da_equipe" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"token" text NOT NULL,
	"plataforma" "plataforma_dispositivo" NOT NULL,
	"registrado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"visto_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dispositivo_da_equipe" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dispositivo_da_equipe_usuario_id_usuario_id_fk' AND conrelid = '"dispositivo_da_equipe"'::regclass) THEN
		ALTER TABLE "dispositivo_da_equipe" ADD CONSTRAINT "dispositivo_da_equipe_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE no action ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "dispositivo_da_equipe_token_unico" ON "dispositivo_da_equipe" USING btree ("token");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "dispositivo_da_equipe_usuario_idx" ON "dispositivo_da_equipe" USING btree ("usuario_id");
