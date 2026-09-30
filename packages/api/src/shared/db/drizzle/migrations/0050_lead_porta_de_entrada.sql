-- Lead como porta de entrada de todo cliente (task 60, decisão 4 da supertask de 29/09): a origem
-- comercial (campanha, anúncio, link, corretor de origem) e o lead da captura, antes do CPF (sem
-- cliente, com nome e telefone). Só colunas anuláveis, um índice e dois CHECKs que toda linha antiga
-- cumpre (todas têm cliente); sem dado para converter.
ALTER TABLE "lead" ALTER COLUMN "cliente_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "campanha" varchar(120);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "anuncio" varchar(120);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "link" varchar(2000);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "corretor_origem_id" uuid;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "nome" varchar(120);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "telefone" varchar(20);--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_corretor_origem_id_usuario_id_fk" FOREIGN KEY ("corretor_origem_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lead_corretor_origem_id_idx" ON "lead" USING btree ("corretor_origem_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lead_captura_telefone_unq" ON "lead" USING btree ("telefone") WHERE "lead"."cliente_id" is null;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_tem_contato" CHECK ("lead"."cliente_id" is not null or ("lead"."nome" is not null and "lead"."telefone" is not null));
