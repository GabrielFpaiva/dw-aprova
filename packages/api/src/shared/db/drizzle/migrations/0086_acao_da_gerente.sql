-- O aviso da gerente que fez algo do corretor ou do correspondente (pedido da Jhulyenne, 21/12). IF NOT EXISTS: o
-- valor de enum não se desfaz, e a migration pode rodar de novo num banco local que já o tem.
ALTER TYPE "public"."tipo_notificacao" ADD VALUE IF NOT EXISTS 'ACAO_DA_GERENTE';
