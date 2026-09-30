import type { SignedUrl } from './DocumentoStorage'

/** O bucket das fotos do empreendimento, se `SUPABASE_BUCKET_EMPREENDIMENTOS` não disser outro. */
export const BUCKET_DE_FOTOS_PADRAO = 'empreendimentos'

/**
 * A porta das fotos do empreendimento: o bucket **público** `empreendimentos` (decisão 16 da
 * supertask de 29/09, task 74). É o contrário do `DocumentoStorage`: a foto é vitrine, a landing e o
 * app a mostram para quem nem entrou, então a leitura é uma URL pública, fixa, sem assinatura e sem
 * ida ao storage — `urlPublica` só monta o endereço.
 *
 * O que protege a foto de um empreendimento ainda não publicado é o nome: `fotos/<uuid>.<ext>`, com
 * uuid aleatório, e o bucket nunca é listado (nenhuma policy de `select` em `storage.objects` para
 * ele). Só as leituras que filtram o publicado entregam a URL para fora da equipe.
 *
 * O envio continua por URL assinada: quem pode pedir é decisão do usecase (`papeis`), como na porta
 * de documentos.
 */
export abstract class FotoStorage {
	/** URL para o navegador enviar a foto direto ao bucket. O prazo é o do Supabase (duas horas). */
	abstract signedUploadUrl(path: string): Promise<SignedUrl>

	/** O endereço público da foto. Não confere se ela existe: é só a montagem da URL. */
	abstract urlPublica(path: string): string
}
