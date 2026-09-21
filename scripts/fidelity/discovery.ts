// scripts/fidelity/discovery.ts — QUAIS stories pediram para ser medidas.
//
// A régua é opt-in: uma story entra declarando `parameters.fidelity = { pen, kind? }`. Achamos
// quem declarou importando cada `*.stories.tsx` com o Bun — story CSF3 é dado puro.
//
// Três armadilhas, resolvidas aqui:
// 1. ASSET NA CADEIA DE IMPORT: sem loader, o Bun tenta transpilar PNG/CSS e devolve
//    `Unexpected �` apontando para a story. O stub abaixo troca todo asset por string vazia.
// 2. PLACAR PARCIAL: story que não importa vai para `skipped`; o runner FALHA por causa dela em vez
//    de escrever um placar com o que sobrou.
// 3. O PROCESSO NÃO TERMINA: importar stories deixa handles vivos. Use `exitAfter`.

import { existsSync } from 'node:fs'
import { join, relative } from 'node:path'
import { plugin } from 'bun'
import { storyId } from './score'

plugin({
	name: 'fidelity-asset-stub',
	setup(build) {
		build.onLoad({ filter: /\.(png|jpe?g|gif|webp|avif|svg|woff2?|ttf|otf|css)$/ }, () => ({
			contents: 'export default ""',
			loader: 'js',
		}))
	},
})

export type FidelityKind = 'components' | 'screens'

/** O que uma story declara em `parameters.fidelity`. */
export interface FidelityParam {
	/** Id do nó do pen que a story reproduz. */
	pen: string
	/** `screens` (default) captura o quadro do tamanho do alvo; `components` recorta o filho. */
	kind?: FidelityKind
	/** Só para componente, ou para tela sem alvo ainda. Tela com alvo usa o tamanho do alvo. */
	viewport?: { width: number; height: number }
}

export interface FidelityItem {
	pen: string
	kind: FidelityKind
	storyId: string
	file: string
	viewport?: { width: number; height: number }
}

export interface DiscoveryResult {
	items: FidelityItem[]
	skipped: { file: string; reason: string }[]
}

export async function discoverFidelityItems(
	roots: readonly string[],
	repoRoot: string,
): Promise<DiscoveryResult> {
	const items: FidelityItem[] = []
	const skipped: DiscoveryResult['skipped'] = []
	const glob = new Bun.Glob('**/*.stories.tsx')
	for (const root of roots) {
		if (!existsSync(root)) continue
		const files = [...glob.scanSync({ cwd: root })].filter(f => !f.includes('node_modules')).sort()
		for (const rel of files) {
			const file = join(root, rel)
			let mod: Record<string, unknown>
			try {
				mod = (await import(file)) as Record<string, unknown>
			} catch (error) {
				const pos = (error as { position?: { file?: string; line?: number } } | null)?.position
				const where = pos?.file ? ` @ ${pos.file}:${pos.line ?? '?'}` : ''
				skipped.push({
					file: relative(repoRoot, file),
					reason: `${error instanceof Error ? error.message : String(error)}${where}`,
				})
				continue
			}
			const meta = mod.default as { title?: string } | undefined
			if (!meta?.title) continue
			for (const [exportName, story] of Object.entries(mod)) {
				if (exportName === 'default') continue
				const param = (story as { parameters?: { fidelity?: FidelityParam } } | undefined)?.parameters
					?.fidelity
				if (!param?.pen) continue
				items.push({
					pen: param.pen,
					kind: param.kind ?? 'screens',
					storyId: storyId(meta.title, exportName),
					file: relative(repoRoot, file),
					...(param.viewport ? { viewport: param.viewport } : {}),
				})
			}
		}
	}
	items.sort((a, b) => a.pen.localeCompare(b.pen))
	return { items, skipped }
}

export async function exitAfter(fn: () => Promise<number>): Promise<never> {
	let code = 1
	try {
		code = await fn()
	} catch (error) {
		console.error(error)
	}
	process.exit(code)
}
