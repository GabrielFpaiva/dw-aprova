// scripts/fidelity/gate.ts — as decisões puras do portão, isoladas do browser para serem testáveis.

import { existsSync } from 'node:fs'
import { type FidelityConfig, type GroupScreen, targetPathFor } from './config'
import type { FidelityItem } from './discovery'

/** Um item reprova? SEM ALVO É VERMELHO: a story que declarou `fidelity` pediu para ser medida, e
 *  montagem incompleta não é aprovada. Quem não quer ser medido não declara o parâmetro. */
export function isFailing(entry: { passing: boolean | null; status: string }): boolean {
	return entry.passing === false || entry.status === 'error' || entry.status === 'no-target'
}

/** Congelamento só decide `passing`; score, tiles e crus continuam no placar. */
export function resolveItemPass(
	frozen: { why: string } | undefined,
	computed: boolean,
): { passing: boolean; frozen?: true; frozenWhy?: string } {
	if (frozen) return { passing: true, frozen: true, frozenWhy: frozen.why }
	return { passing: computed }
}

/** Recorta para um grupo: tela entra se o nó está no grupo; componente entra sempre (o catálogo é
 *  compartilhado — componente que regride quebra a tela de quem o usa). */
export function selectForGroup<T extends Pick<FidelityItem, 'pen' | 'kind'>>(
	items: readonly T[],
	screens: readonly GroupScreen[],
): T[] {
	const wanted = new Set(screens.map(s => s.node))
	return items.filter(i => i.kind === 'components' || wanted.has(i.pen))
}

/** Telas do grupo que a régua não consegue medir. Isto REPROVA: "tudo verde" sobre um conjunto
 *  vazio é o pior resultado que uma régua pode dar. */
export function groupPendencies(
	screens: readonly GroupScreen[],
	discovered: readonly Pick<FidelityItem, 'pen' | 'kind'>[],
	config: Pick<FidelityConfig, 'targetsDir'>,
): string[] {
	const measured = new Set(discovered.filter(i => i.kind === 'screens').map(i => i.pen))
	const out: string[] = []
	for (const s of screens) {
		if (!measured.has(s.node))
			out.push(`${s.node} (${s.label}) — nenhuma story com parameters.fidelity.pen = '${s.node}'`)
		if (!existsSync(targetPathFor(s.node, config)))
			out.push(`${s.node} (${s.label}) — sem alvo; rode \`bun fidelity:pen export ${s.node}\``)
	}
	return out
}

export interface Args {
	group?: string
	pen?: string
	skipBuild: boolean
}

export function parseArgs(argv: readonly string[]): Args {
	const out: Args = { skipBuild: false }
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]
		if (a === '--group') out.group = argv[++i]
		else if (a === '--pen') out.pen = argv[++i]
		else if (a === '--skip-build') out.skipBuild = true
	}
	return out
}
