/**
 * Serve o Storybook estático (`bun run storybook:build`) para o `playwright.celular.config.ts`.
 * O mesmo diretório que a régua de fidelidade lê (`fidelity.config.json`, `storybook.static`).
 *
 * Uso: `bun scripts/servirStorybook.ts [porta]` (padrão 3102).
 */
import { join, normalize } from 'node:path'

const raiz = join(import.meta.dir, '../../../design/fidelity/storybook-static')
const porta = Number(process.argv[2] ?? 3102)

Bun.serve({
	port: porta,
	hostname: 'localhost',
	async fetch(pedido) {
		let caminho = decodeURIComponent(new URL(pedido.url).pathname)
		if (caminho.endsWith('/')) caminho += 'index.html'
		const arquivo = Bun.file(join(raiz, normalize(caminho).replace(/^(\.\.[/\\])+/, '')))
		return (await arquivo.exists()) ? new Response(arquivo) : new Response('não encontrado', { status: 404 })
	},
})

console.log(`storybook estático em http://localhost:${porta}`)
