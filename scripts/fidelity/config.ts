// scripts/fidelity/config.ts — o que muda de um repositório para outro, num arquivo só.
//
// O motor (score, discovery, run, pen) é igual em todo repo que usa a régua. O que varia — onde
// mora o .pen, onde ficam os alvos, onde estão as stories, como se constrói o Storybook e quais
// grupos de telas existem — vive em `fidelity.config.json` na raiz. Quem porta a régua copia
// `scripts/fidelity/` sem tocar e escreve só esse JSON.

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export interface GroupScreen {
	/** Id do nó no .pen. É também o nome do arquivo de alvo: `<targetsDir>/<node>.png`. */
	node: string
	/** Rótulo humano ("A01 · Visão geral"), para a mensagem de erro dizer QUAL tela falta. */
	label: string
}

export interface FidelityConfig {
	/** Raiz do repositório (onde o `fidelity.config.json` foi achado). Absoluto. */
	root: string
	/** O .pen, fonte da verdade visual. */
	pen: string
	/** Onde ficam os PNGs alvo, um por nó. Commitado. */
	targetsDir: string
	/** Placar, capturas e deltas. Gerado, no .gitignore. */
	outDir: string
	/** Pastas varridas atrás de `*.stories.tsx` que declaram `parameters.fidelity`. */
	storyRoots: string[]
	storybook: {
		/** Comando que constrói o Storybook estático em `static`. */
		build: string[]
		static: string
	}
	/** Seletor CSS que marca um controle vindo do catálogo. Interativo fora dele é "cru". `null`
	 *  desliga a auditoria de DOM (repo sem catálogo que marque os seus nós). */
	catalogSelector: string | null
	/** Recortes nomeados: `--group admin` mede só essas telas, e reprova as que não têm story/alvo. */
	groups: Record<string, GroupScreen[]>
}

export const CONFIG_FILE = 'fidelity.config.json'

/** Sobe a partir de `from` até achar `fidelity.config.json`. */
export function findConfigRoot(from: string): string {
	let dir = resolve(from)
	for (;;) {
		if (existsSync(join(dir, CONFIG_FILE))) return dir
		const up = dirname(dir)
		if (up === dir) throw new Error(`${CONFIG_FILE} não encontrado a partir de ${from}`)
		dir = up
	}
}

/** Lê e resolve os caminhos do config para absolutos. Pura sobre o texto, para ser testável. */
export function parseConfig(text: string, root: string): FidelityConfig {
	const raw = JSON.parse(text) as Partial<Omit<FidelityConfig, 'root'>>
	const abs = (p: string | undefined, fallback: string) => resolve(root, p ?? fallback)
	if (!raw.pen) throw new Error(`${CONFIG_FILE}: "pen" é obrigatório`)
	if (!raw.storybook?.build?.length) throw new Error(`${CONFIG_FILE}: "storybook.build" é obrigatório`)
	return {
		root,
		pen: abs(raw.pen, ''),
		targetsDir: abs(raw.targetsDir, 'design/telas'),
		outDir: abs(raw.outDir, 'design/fidelity'),
		storyRoots: (raw.storyRoots ?? ['.']).map(p => abs(p, '.')),
		storybook: {
			build: raw.storybook.build,
			static: abs(raw.storybook.static, 'design/fidelity/storybook-static'),
		},
		catalogSelector: raw.catalogSelector === undefined ? '[data-slot]' : raw.catalogSelector,
		groups: raw.groups ?? {},
	}
}

export function loadConfig(from = process.cwd()): FidelityConfig {
	const root = findConfigRoot(from)
	return parseConfig(readFileSync(join(root, CONFIG_FILE), 'utf8'), root)
}

export function targetPathFor(node: string, config: Pick<FidelityConfig, 'targetsDir'>): string {
	return join(config.targetsDir, `${node}.png`)
}
