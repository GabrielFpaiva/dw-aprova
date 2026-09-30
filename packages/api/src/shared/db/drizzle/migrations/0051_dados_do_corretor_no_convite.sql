ALTER TABLE "convite" ADD COLUMN "creci" varchar(20);--> statement-breakpoint
ALTER TABLE "convite" ADD COLUMN "whatsapp" varchar(11);--> statement-breakpoint
ALTER TABLE "convite" ADD COLUMN "cpf" char(11);--> statement-breakpoint
ALTER TABLE "usuario" ADD COLUMN "creci" varchar(20);--> statement-breakpoint
ALTER TABLE "usuario" ADD COLUMN "whatsapp" varchar(11);--> statement-breakpoint
ALTER TABLE "usuario" ADD COLUMN "cpf" char(11);--> statement-breakpoint
ALTER TABLE "convite" ADD CONSTRAINT "convite_dados_do_corretor_juntos" CHECK (("convite"."creci" is null) = ("convite"."whatsapp" is null) and ("convite"."creci" is null) = ("convite"."cpf" is null));--> statement-breakpoint
ALTER TABLE "convite" ADD CONSTRAINT "convite_whatsapp_so_digitos" CHECK ("convite"."whatsapp" ~ '^[0-9]{10,11}$');--> statement-breakpoint
ALTER TABLE "convite" ADD CONSTRAINT "convite_cpf_so_digitos" CHECK ("convite"."cpf" ~ '^[0-9]{11}$');--> statement-breakpoint
ALTER TABLE "convite" ADD CONSTRAINT "convite_dados_so_do_corretor" CHECK ("convite"."creci" is null or "convite"."papel" = 'CORRETOR');--> statement-breakpoint
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_dados_do_corretor_juntos" CHECK (("usuario"."creci" is null) = ("usuario"."whatsapp" is null) and ("usuario"."creci" is null) = ("usuario"."cpf" is null));--> statement-breakpoint
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_whatsapp_so_digitos" CHECK ("usuario"."whatsapp" ~ '^[0-9]{10,11}$');--> statement-breakpoint
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_cpf_so_digitos" CHECK ("usuario"."cpf" ~ '^[0-9]{11}$');