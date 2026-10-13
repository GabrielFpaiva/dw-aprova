-- Task 98: o aviso da carteira recebida. IF NOT EXISTS: o valor de enum não se desfaz, e a migration pode rodar de novo
-- num banco local que já o tem.
ALTER TYPE "public"."tipo_notificacao" ADD VALUE IF NOT EXISTS 'CARTEIRA_RECEBIDA';
