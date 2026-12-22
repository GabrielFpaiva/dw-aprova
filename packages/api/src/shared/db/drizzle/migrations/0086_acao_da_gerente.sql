-- O aviso da gerente que fez algo do corretor ou do correspondente (pedido da Jhulyenne, 21/12). IF NOT EXISTS: o
-- valor de enum não se desfaz, e a migration pode rodar de novo num banco local que já o tem.
ALTER TYPE "public"."tipo_notificacao" ADD VALUE IF NOT EXISTS 'ACAO_DA_GERENTE';--> statement-breakpoint
-- O envio à Caixa que a gerente registra ao avançar por fora (revisão da #441, decisão do Gabriel em 22/12): a data é a
-- de agora, e o protocolo e o banco podem faltar (o protocolo se completa depois). Só sai regra, nenhuma entra: a API
-- velha continua gravando protocolo e banco em todo envio. O protocolo aparado fica com o domínio; recriar o CHECK sem
-- a exigência seria regra nova em tabela que já existe, e reteria o release.
ALTER TABLE "processo_caixa" DROP CONSTRAINT IF EXISTS "processo_caixa_envio_check";--> statement-breakpoint
ALTER TABLE "processo_caixa" DROP CONSTRAINT IF EXISTS "processo_caixa_banco_no_envio_check";
