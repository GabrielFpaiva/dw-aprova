-- Task 93 (reunião de 08/10): a unidade sai do funil; o cliente escolhe o empreendimento e a preferência de
-- andar. Só acrescenta: nada de unidade é apagado, e o que tinha unidade continua com ela.
-- ⚠️ SQL escrito à mão (backfills, gatilho, a ordem do NOT NULL). No rebase, renumere o arquivo e ajuste o
-- `when` e o snapshot à mão; um `drizzle-kit generate` do zero perderia tudo isto.
CREATE TYPE "public"."preferencia_andar" AS ENUM('TERREO', 'INTERMEDIARIO', 'ULTIMO');--> statement-breakpoint
ALTER TABLE "empreendimento" ADD COLUMN "valor" numeric(12, 2);--> statement-breakpoint
-- O valor do prédio começa no "a partir de": o menor preço das unidades à venda, senão o menor de todas. Sem
-- ele, a venda sem unidade não assina (EMPREENDIMENTO_SEM_VALOR); o Gerente confirma ou corrige no cadastro.
UPDATE "empreendimento" e SET "valor" = x."valor" FROM (SELECT "empreendimento_id", coalesce(min("valor") FILTER (WHERE "estado" = 'DISPONIVEL'), min("valor")) AS "valor" FROM "unidade" GROUP BY "empreendimento_id") x WHERE x."empreendimento_id" = e."id" AND e."valor" IS NULL;--> statement-breakpoint
ALTER TABLE "interesse" ALTER COLUMN "unidade_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "negociacao" ALTER COLUMN "unidade_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "visita" ALTER COLUMN "unidade_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "interesse" ADD COLUMN "empreendimento_id" uuid;--> statement-breakpoint
ALTER TABLE "interesse" ADD COLUMN "preferencia_andar" "preferencia_andar";--> statement-breakpoint
ALTER TABLE "negociacao" ADD COLUMN "empreendimento_id" uuid;--> statement-breakpoint
ALTER TABLE "negociacao" ADD COLUMN "preferencia_andar" "preferencia_andar";--> statement-breakpoint
ALTER TABLE "visita" ADD COLUMN "empreendimento_id" uuid;--> statement-breakpoint
-- O que existe hoje tem unidade: o empreendimento vem dela.
UPDATE "interesse" i SET "empreendimento_id" = u."empreendimento_id" FROM "unidade" u WHERE u."id" = i."unidade_id";--> statement-breakpoint
UPDATE "negociacao" n SET "empreendimento_id" = u."empreendimento_id" FROM "unidade" u WHERE u."id" = n."unidade_id";--> statement-breakpoint
UPDATE "visita" v SET "empreendimento_id" = u."empreendimento_id" FROM "unidade" u WHERE u."id" = v."unidade_id";--> statement-breakpoint
/*
 * Com unidade, o empreendimento é sempre o dela: o gatilho o deriva em toda escrita que traz a unidade. Serve
 * a API de antes, que continua no ar entre esta migration e o deploy gravando só a unidade (sem ele, o NOT
 * NULL abaixo recusaria toda escrita dela), e a troca de unidade, que pode mudar de prédio.
 */
CREATE FUNCTION "public"."empreendimento_pela_unidade"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF NEW."unidade_id" IS NOT NULL THEN
		SELECT u."empreendimento_id" INTO NEW."empreendimento_id" FROM "public"."unidade" u WHERE u."id" = NEW."unidade_id";
	END IF;
	RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "interesse_empreendimento_pela_unidade" BEFORE INSERT OR UPDATE OF "unidade_id" ON "interesse" FOR EACH ROW EXECUTE FUNCTION "public"."empreendimento_pela_unidade"();--> statement-breakpoint
CREATE TRIGGER "negociacao_empreendimento_pela_unidade" BEFORE INSERT OR UPDATE OF "unidade_id" ON "negociacao" FOR EACH ROW EXECUTE FUNCTION "public"."empreendimento_pela_unidade"();--> statement-breakpoint
CREATE TRIGGER "visita_empreendimento_pela_unidade" BEFORE INSERT OR UPDATE OF "unidade_id" ON "visita" FOR EACH ROW EXECUTE FUNCTION "public"."empreendimento_pela_unidade"();--> statement-breakpoint
ALTER TABLE "interesse" ALTER COLUMN "empreendimento_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "negociacao" ALTER COLUMN "empreendimento_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "visita" ALTER COLUMN "empreendimento_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "interesse" ADD CONSTRAINT "interesse_empreendimento_id_empreendimento_id_fk" FOREIGN KEY ("empreendimento_id") REFERENCES "public"."empreendimento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_empreendimento_id_empreendimento_id_fk" FOREIGN KEY ("empreendimento_id") REFERENCES "public"."empreendimento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visita" ADD CONSTRAINT "visita_empreendimento_id_empreendimento_id_fk" FOREIGN KEY ("empreendimento_id") REFERENCES "public"."empreendimento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "interesse_cliente_empreendimento_ativo_unico" ON "interesse" USING btree ("cliente_id","empreendimento_id") WHERE "interesse"."unidade_id" is null and "interesse"."estado" not in ('CONVERTIDO', 'NAO_SELECIONADO');--> statement-breakpoint
CREATE INDEX "interesse_empreendimento_idx" ON "interesse" USING btree ("empreendimento_id");--> statement-breakpoint
CREATE INDEX "negociacao_empreendimento_idx" ON "negociacao" USING btree ("empreendimento_id");
