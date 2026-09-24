import { z } from 'zod'

/**
 * O teto técnico do tamanho de um documento: o limite global de upload do Storage no Supabase de
 * produção, que é config do projeto (Project Settings → Storage) e não sai pela API do bucket.
 * A G05 edita o limite de verdade entre 1 MB e este teto; acima dele o storage recusaria o que a
 * API aceitou. **A confirmar com a produção** — spec `2026-09-24-limite-de-arquivo-editavel-design.md`,
 * "Em aberto". Mudar aqui pede mudar junto o `CHECK` `regra_operacional_tamanho_de_arquivo`.
 */
export const TETO_DE_ARQUIVO_MB = 50
export const BYTES_POR_MB = 1024 * 1024
export const TETO_DE_ARQUIVO_BYTES = TETO_DE_ARQUIVO_MB * BYTES_POR_MB

export const CONTENT_TYPES_DOCUMENTO = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'] as const

/**
 * O formato de um arquivo de documento. O tamanho para no **teto**, não no limite da G05: o Zod não
 * lê banco. Quem inicia um anexo confere o limite vigente (`ARQUIVO_ACIMA_DO_LIMITE`); a confirmação
 * e o download ficam no teto, para o arquivo que entrou dentro do limite não ser reprovado nem ficar
 * ilegível se o limite baixar depois.
 */
export const ArquivoDocumentoSchema = z.object({
	nomeArquivo: z.string().min(1),
	contentType: z.enum(CONTENT_TYPES_DOCUMENTO),
	tamanhoBytes: z.number().int().positive().max(TETO_DE_ARQUIVO_BYTES),
})
