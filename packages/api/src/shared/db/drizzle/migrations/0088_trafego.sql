CREATE TABLE "anuncio_da_meta" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"campanha_id" varchar(32) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "anuncio_da_meta" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "campanha_de_anuncio" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"nome" text NOT NULL,
	"no_ar" boolean NOT NULL,
	"imagem" text
);
--> statement-breakpoint
ALTER TABLE "campanha_de_anuncio" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "gasto_diario" (
	"campanha_id" varchar(32) NOT NULL,
	"dia" date NOT NULL,
	"centavos" integer NOT NULL,
	CONSTRAINT "gasto_diario_campanha_id_dia_pk" PRIMARY KEY("campanha_id","dia"),
	CONSTRAINT "gasto_diario_nao_negativo" CHECK ("gasto_diario"."centavos" >= 0)
);
--> statement-breakpoint
ALTER TABLE "gasto_diario" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "leitura_da_meta" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"em" timestamp with time zone NOT NULL,
	CONSTRAINT "leitura_da_meta_linha_unica" CHECK ("leitura_da_meta"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "leitura_da_meta" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "anuncio_da_meta" ADD CONSTRAINT "anuncio_da_meta_campanha_id_campanha_de_anuncio_id_fk" FOREIGN KEY ("campanha_id") REFERENCES "public"."campanha_de_anuncio"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gasto_diario" ADD CONSTRAINT "gasto_diario_campanha_id_campanha_de_anuncio_id_fk" FOREIGN KEY ("campanha_id") REFERENCES "public"."campanha_de_anuncio"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gasto_diario_dia_idx" ON "gasto_diario" USING btree ("dia");