ALTER TYPE "public"."tipo_notificacao" ADD VALUE 'CONSULTA_DE_CREDITO';--> statement-breakpoint
CREATE TABLE "consulta_serasa" (
	"id" uuid PRIMARY KEY NOT NULL,
	"cpf" varchar(11) NOT NULL,
	"resultado" varchar(16) NOT NULL,
	"consultada_em" timestamp with time zone NOT NULL,
	"valida_ate" timestamp with time zone NOT NULL,
	"autor_id" uuid,
	"consentimento" boolean,
	"tentativas" integer DEFAULT 1 NOT NULL,
	"erro" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consulta_serasa_resultado" CHECK ("consulta_serasa"."resultado" in ('LIBERADO', 'BLOQUEADO', 'FALHOU')),
	CONSTRAINT "consulta_serasa_tentativas_positivas" CHECK ("consulta_serasa"."tentativas" >= 1),
	CONSTRAINT "consulta_serasa_cpf_so_digitos" CHECK ("consulta_serasa"."cpf" ~ '^[0-9]{11}$'),
	CONSTRAINT "consulta_serasa_janela_nao_negativa" CHECK ("consulta_serasa"."valida_ate" >= "consulta_serasa"."consultada_em"),
	CONSTRAINT "consulta_serasa_erro_so_em_falha" CHECK ("consulta_serasa"."resultado" = 'FALHOU' or "consulta_serasa"."erro" is null),
	CONSTRAINT "consulta_serasa_consentimento_true_ou_nulo" CHECK ("consulta_serasa"."consentimento" is null or "consulta_serasa"."consentimento")
);
--> statement-breakpoint
ALTER TABLE "consulta_serasa" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "consulta_serasa" ADD CONSTRAINT "consulta_serasa_autor_id_usuario_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consulta_serasa_cpf_valida_ate_idx" ON "consulta_serasa" USING btree ("cpf","valida_ate");--> statement-breakpoint
CREATE UNIQUE INDEX "consulta_serasa_uma_pendente_por_cpf" ON "consulta_serasa" USING btree ("cpf") WHERE "consulta_serasa"."resultado" = 'FALHOU';