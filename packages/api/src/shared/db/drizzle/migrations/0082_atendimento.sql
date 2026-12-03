CREATE TABLE "conversa" (
	"id" uuid PRIMARY KEY NOT NULL,
	"canal" varchar(16) NOT NULL,
	"contato" varchar(64) NOT NULL,
	"estado" varchar(16) NOT NULL,
	"renda_centavos" integer,
	"fgts" boolean,
	"carteira_assinada" boolean,
	"restricao_no_nome" boolean,
	"nome" varchar(120),
	"telefone" varchar(11),
	"interesse" varchar(1000),
	"tentativas_sem_resposta" integer DEFAULT 0 NOT NULL,
	"com_pessoa_desde" timestamp with time zone,
	"anuncio_id" varchar(64),
	"anuncio_titulo" varchar(255),
	"lead_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversa_canal_contato_unq" UNIQUE("canal","contato"),
	CONSTRAINT "conversa_canal_valido" CHECK ("conversa"."canal" in ('INSTAGRAM', 'WHATSAPP')),
	CONSTRAINT "conversa_estado_valido" CHECK ("conversa"."estado" in ('QUALIFICANDO', 'ENTREGUE', 'BARRADA', 'COM_PESSOA', 'ENCERRADA'))
);
--> statement-breakpoint
ALTER TABLE "conversa" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mensagem" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ordem" bigint GENERATED ALWAYS AS IDENTITY (sequence name "mensagem_ordem_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"conversa_id" uuid NOT NULL,
	"autor" varchar(16) NOT NULL,
	"texto" text NOT NULL,
	"id_externo" varchar(255),
	"em" timestamp with time zone NOT NULL,
	CONSTRAINT "mensagem_id_externo_unq" UNIQUE("id_externo"),
	CONSTRAINT "mensagem_autor_valido" CHECK ("mensagem"."autor" in ('PESSOA', 'BOT', 'EQUIPE'))
);
--> statement-breakpoint
ALTER TABLE "mensagem" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "conversa" ADD CONSTRAINT "conversa_lead_id_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."lead"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagem" ADD CONSTRAINT "mensagem_conversa_id_conversa_id_fk" FOREIGN KEY ("conversa_id") REFERENCES "public"."conversa"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversa_lead_id_idx" ON "conversa" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "mensagem_conversa_ordem_idx" ON "mensagem" USING btree ("conversa_id","ordem");