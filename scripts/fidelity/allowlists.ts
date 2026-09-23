// scripts/fidelity/allowlists.ts — os RATCHETS da régua, separados do motor.
//
// Toda entrada é rara, datada e com `why` — o texto aparece verbatim no placar e no relatório.
// Entra só depois de esgotar as saídas legítimas (corrigir no pen; dar o degrau ao padrão com
// token/variante nomeada) e SAI quando o resíduo some. Nascem vazias: allowlist que nasce povoada
// é dívida que ninguém mediu. A chave é sempre o id do nó do pen.

/** Tiles que divergem por conteúdo legitimamente dinâmico (data, foto sem asset), nunca por estilo. */
export const ITEM_TILE_ALLOWLIST: Record<string, { x: number; y: number; why: string }[]> = {
	/**
	 * 2026-09-23 · G05. Duas divergências declaradas na spec `2026-09-23-regras-operacionais-design.md`,
	 * de produto e não de estilo: o pen desenha tudo editável e os quatro interruptores ligados, e a
	 * tela mostra o que o sistema faz. Sai quando o pen ganhar o estado "fixo" ou a regra destravar.
	 */
	RbIGx: [
		...[1260, 1320, 1380].map(x => ({
			x,
			y: 360,
			why: '"Corretor pode trocar correspondente" desligado: trocar é redistribuição, do administrador — o pen desenha ligado',
		})),
		...[
			[300, 540],
			[300, 660],
			[360, 660],
			[180, 780],
		].map(([x, y]) => ({
			x: x as number,
			y: y as number,
			why: 'legenda "fixo por enquanto" no item que nenhuma regra lê ainda (exigência, acesso de 30 d, 10 MB)',
		})),
	],
}

/** Aceite integral da pista de região — decisão explícita do dono do produto. */
export const ITEM_REGION_LANE_ACCEPTED: Record<string, { why: string }> = {}

/** Limiar rebaixado. Baixar EXIGE why. */
export const ITEM_THRESHOLD_OVERRIDES: Record<string, { threshold: number; why: string }> = {}

/** Congelamento: segue medida, mas passa. Só o dono do produto põe ou tira. */
export const ITEM_PASS: Record<string, { why: string }> = {}
