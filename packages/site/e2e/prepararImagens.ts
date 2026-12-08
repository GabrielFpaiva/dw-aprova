import type { FullConfig } from '@playwright/test'

const PAGINAS = ['/', '/como-funciona', '/colaboradores', '/duvidas', '/contato', '/seu-apartamento']

/**
 * Pede ao otimizador, uma vez e até o fim, toda imagem que as páginas públicas citam.
 *
 * No `next dev` (16.3.4), o pedido cancelado enquanto a imagem é gerada prende aquela imagem até o servidor reiniciar:
 * os pedidos seguintes nunca respondem. Um teste que acaba enquanto a barra aquece as capas (`aquecerCapas`) fazia isso,
 * e os testes seguintes em 390 px estouravam os 30 s no `goto`. A imagem que já está no cache não prende.
 */
export default async function prepararImagens(config: FullConfig) {
	const base = config.projects[0]?.use.baseURL
	if (!base) throw new Error('sem baseURL para preparar as imagens')
	const urls = new Set<string>()
	for (const pagina of PAGINAS) {
		const resposta = await fetch(base + pagina)
		// o /contato só existe com a captura ligada, e o servidor reaproveitado pode estar sem ela
		if (resposta.status === 404) continue
		if (!resposta.ok) throw new Error(`${pagina} respondeu ${resposta.status}`)
		const html = await resposta.text()
		for (const [url] of html.matchAll(/\/_next\/image\?url=[^"\s,\\]+/g))
			urls.add(url.replaceAll('&amp;', '&'))
	}
	if (urls.size === 0) throw new Error('nenhuma imagem do otimizador nas páginas públicas')
	const fila = [...urls]
	const umaPorVez = async () => {
		for (let url = fila.pop(); url; url = fila.pop()) {
			// o cache separa por formato: o mesmo `accept` do Chromium
			const resposta = await fetch(base + url, { headers: { accept: 'image/avif,image/webp,*/*' } })
			await resposta.arrayBuffer()
			if (!resposta.ok) throw new Error(`${url} respondeu ${resposta.status}`)
		}
	}
	await Promise.all([umaPorVez(), umaPorVez(), umaPorVez()])
	return urls.size
}
