import { linkDoAparelho } from '@/lib/acessoAoApp'

// a resposta muda com o aparelho: guardada num cache compartilhado, o iPhone receberia a do Android
const SEM_CACHE = { 'cache-control': 'private, no-store', vary: 'User-Agent' }

/** O link da bio do Instagram: cada aparelho cai direto na sua loja, e o computador na versão web. */
export function GET(request: Request): Response {
	const userAgent = request.headers.get('user-agent') ?? ''
	const destino = linkDoAparelho(userAgent)
	const comToque = linkDoAparelho(userAgent, 2)
	if (destino === comToque) {
		return new Response(null, { status: 307, headers: { ...SEM_CACHE, location: destino } })
	}

	// "Macintosh" é Mac ou iPad, e só o navegador sabe: a página vazia lê o toque e segue
	return new Response(
		`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>DW Aprova</title>
<script>location.replace(navigator.maxTouchPoints > 1 ? '${comToque}' : '${destino}')</script>
<noscript><meta http-equiv="refresh" content="0;url=${destino}"></noscript></head></html>`,
		{ headers: { ...SEM_CACHE, 'content-type': 'text/html; charset=utf-8' } },
	)
}
