/**
 * Os hosts liberados ao otimizador de imagens do Next (task 106, F-3): uma constante só, lida pelo
 * `next.config.ts` (`images.remotePatterns`) e por `fotoOtimizavel` (`lib/vitrine.ts`). Módulo
 * pequeno e sem import do projeto, porque o `next.config.ts` o carrega antes de tudo.
 *
 * Só o bucket público `empreendimentos` do projeto Supabase do build entra. Sem
 * `NEXT_PUBLIC_SUPABASE_URL` a lista fica vazia e as fotos da vitrine saem cruas, sem erro.
 */

const CAMINHO_DO_BUCKET = '/storage/v1/object/public/empreendimentos/'

export type ImagemLiberada = {
	protocol: 'http' | 'https'
	hostname: string
	port: string
	pathname: string
}

export function imagensLiberadas(supabaseUrl: string | undefined): ImagemLiberada[] {
	if (!supabaseUrl?.trim()) return []
	try {
		const url = new URL(supabaseUrl.trim())
		if (url.protocol !== 'https:' && url.protocol !== 'http:') return []
		return [
			{
				protocol: url.protocol === 'https:' ? 'https' : 'http',
				hostname: url.hostname,
				port: url.port,
				pathname: `${CAMINHO_DO_BUCKET}**`,
			},
		]
	} catch {
		return []
	}
}

/** O que o build libera: a variável é lida uma vez, na carga do módulo (no servidor e no config). */
export const IMAGENS_LIBERADAS = imagensLiberadas(process.env.NEXT_PUBLIC_SUPABASE_URL)

/** A URL absoluta é de um host liberado, protocolo, porta e bucket incluídos. */
export function fotoLiberada(url: string, liberadas: readonly ImagemLiberada[] = IMAGENS_LIBERADAS): boolean {
	let alvo: URL
	try {
		alvo = new URL(url)
	} catch {
		return false
	}
	return liberadas.some(
		l =>
			alvo.protocol === `${l.protocol}:` &&
			alvo.hostname === l.hostname &&
			alvo.port === l.port &&
			// o `URL` já resolveu `..`; o prefixo do glob (sem o `**`) tem de abrir o caminho
			alvo.pathname.startsWith(l.pathname.slice(0, -2)) &&
			alvo.pathname.length > l.pathname.length - 2,
	)
}
