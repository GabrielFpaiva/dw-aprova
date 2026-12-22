-- O aviso da gerente que fez algo do corretor ou do correspondente (pedido da Jhulyenne, 21/12). IF NOT EXISTS: o
-- valor de enum não se desfaz, e a migration pode rodar de novo num banco local que já o tem.
ALTER TYPE "public"."tipo_notificacao" ADD VALUE IF NOT EXISTS 'ACAO_DA_GERENTE';--> statement-breakpoint
-- O envio à Caixa que a gerente registra ao avançar por fora (revisões da #441, decisões do Gabriel em 22/12): a data é
-- a de agora, o banco é a Caixa e o protocolo pode faltar (completa-se depois). Só sai a exigência do protocolo no
-- envio; a do banco (`processo_caixa_banco_no_envio_check`) fica, porque o envio por fora sempre o grava. A API velha
-- continua gravando protocolo e banco em todo envio. O protocolo aparado fica com o domínio; recriar o CHECK sem a
-- exigência seria regra nova em tabela que já existe, e reteria o release.
ALTER TABLE "processo_caixa" DROP CONSTRAINT IF EXISTS "processo_caixa_envio_check";