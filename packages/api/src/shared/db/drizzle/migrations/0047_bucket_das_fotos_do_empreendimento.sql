-- Bucket público das fotos do empreendimento (decisão 16 da supertask de 29/09, task 74).
-- Só existe no Supabase; o Postgres puro (testes) não tem o schema storage, como na 0011.
-- Público: a leitura é GET /storage/v1/object/public/empreendimentos/<chave>, sem token. Não se cria
-- policy de select em storage.objects para ele: o bucket nunca é listado, e o nome da foto
-- (fotos/<uuid>.<ext>) é o que protege a do empreendimento ainda não publicado.
-- Limite: o vigente da G05 (regra_operacional.tamanho_maximo_mb, 10 MB sem regra gravada), que o
-- Salvar da G05 passa a levar a este bucket junto com o de documentos. Tipos: os do IniciarEnvioDaGaleria.
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'empreendimentos',
      'empreendimentos',
      true,
      COALESCE((SELECT tamanho_maximo_mb FROM regra_operacional WHERE id = 1), 10)::bigint * 1048576,
      ARRAY['image/png', 'image/jpeg']
    )
    ON CONFLICT (id) DO UPDATE
      SET public = true,
          file_size_limit = EXCLUDED.file_size_limit,
          allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;
END $$;
