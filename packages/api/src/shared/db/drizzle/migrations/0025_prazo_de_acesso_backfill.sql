-- Quem já encerrou ganha a data que a regra de antes dava (30 dias depois do fim), para ninguém
-- ganhar nem perder acesso a documento na virada. Vem entre a coluna (0024) e o CHECK (0026): o
-- CHECK exige a data em toda negociação encerrada. Spec 2026-09-23-prazo-de-acesso-editavel-design.md.
UPDATE "negociacao" SET "acesso_corretor_ate" = "encerrada_em" + interval '30 days' WHERE "encerrada_em" IS NOT NULL;
