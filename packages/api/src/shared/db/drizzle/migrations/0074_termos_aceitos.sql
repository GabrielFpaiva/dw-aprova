ALTER TABLE "cliente" ADD COLUMN "termos_versao" varchar(16);--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "termos_aceitos_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "desafio_de_identificacao" ADD COLUMN "termos_versao" varchar(16);--> statement-breakpoint
ALTER TABLE "desafio_de_identificacao" ADD COLUMN "termos_aceitos_em" timestamp with time zone;