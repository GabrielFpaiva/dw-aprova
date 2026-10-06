// scripts/fidelity/allowlists.ts — os RATCHETS da régua, separados do motor.
//
// Toda entrada é rara, datada e com `why` — o texto aparece verbatim no placar e no relatório.
// Entra só depois de esgotar as saídas legítimas (corrigir no pen; dar o degrau ao padrão com
// token/variante nomeada) e SAI quando o resíduo some. Nascem vazias: allowlist que nasce povoada
// é dívida que ninguém mediu. A chave é sempre o id do nó do pen.

/** Tiles que divergem por conteúdo legitimamente dinâmico (data, foto sem asset), nunca por estilo. */
export const ITEM_TILE_ALLOWLIST: Record<string, { x: number; y: number; why: string }[]> = {
	/**
	 * 2026-10-06 · landing L01.2. Só foto (prédio e nuvens), sem texto: o review da task 6 (I4) pediu
	 * para esconder o corte reto da esquerda do recorte, e o `predio.webp` esfuma essa borda; o pen
	 * ainda usa o `predio.png` com o corte duro. Sai quando o pen trocar a camada pelo `predio.webp`.
	 */
	xwuy2: [
		[300, 840],
		[300, 900],
		[360, 900],
	].map(([x, y]) => ({
		x: x as number,
		y: y as number,
		why: 'borda esquerda do prédio esfumada a pedido do review (I4); o pen mantém o corte reto do recorte',
	})),
	/**
	 * 2026-09-23 · G05. Divergência declarada na spec `2026-09-23-regras-operacionais-design.md`, de
	 * produto e não de estilo: o pen desenha tudo editável, e a tela marca "fixo por enquanto" o que
	 * nenhuma regra lê ainda. Sai quando o pen ganhar o estado "fixo" ou a regra destravar. (O
	 * interruptor "trocar correspondente" saiu daqui no mesmo dia: o pen passou a desenhá-lo desligado.)
	 */
	RbIGx: [
		...[
			[300, 540],
			[1260, 360],
		].map(([x, y]) => ({
			x: x as number,
			y: y as number,
			why: 'legenda "fixo por enquanto" no item que nenhuma regra lê ainda (exigência, interruptores de distribuição)',
		})),
	],
	/**
	 * 2026-09-30 · B01. Divergência de produto: o pen escreve "5 entraram este mês", e a tela diz
	 * "nos últimos 30 dias" porque o seletor de período do cabeçalho (task 20) troca a janela, e o Gabriel
	 * decidiu os 30 dias como padrão. Os tiles são os do detalhe do indicador "SEUS CLIENTES" (texto de
	 * x 33 a ~250, y ~284–299), só a linha y=240: a de y=300 é a borda do cartão e o título da fila,
	 * que não divergem. Declarados sem medir: o Chromium da régua (1228) não está na máquina.
	 * Sai quando o pen trocar o texto (spec da task 36).
	 */
	xaHtp: [0, 60, 120, 180, 240].map(x => ({
		x,
		y: 240,
		why: 'detalhe "entraram nos últimos 30 dias" no lugar de "este mês": decisão do Gabriel pelos 30 dias do seletor de período (task 20)',
	})),
	/**
	 * 2026-09-30 · Task 53 (`docs/superpowers/specs/2026-09-30-task-53-leads-do-dono-design.md`,
	 * "Divergência com o pen"). O Gerente ganhou a aba Leads, e o pen ainda desenha o item Leads da
	 * navbar b001Qn (`VbuHa`) com `enabled: false` nas telas do Gerente e na G06: o item a mais empurra
	 * Clientes, Equipe e Imóveis uma casa, e o sublinhado do ativo com eles. Só os tiles do menu que
	 * a aba mudou, medidos contra a mesma tela sem Leads. Sai quando o `VbuHa` for ligado nesses nós
	 * no `dw-hub.pen`, com os alvos reexportados (task 36).
	 */
	...Object.fromEntries(
		(
			[
				[
					'GdHgq',
					[
						[540, 0],
						[600, 0],
					],
				],
				[
					'zJlsH',
					[
						[540, 0],
						[600, 0],
					],
				],
				[
					'Vnnm7',
					[
						[540, 0],
						[600, 0],
					],
				],
				[
					'Hznv4',
					[
						[600, 0],
						[360, 60],
					],
				],
				['xjBPH', [[480, 0]]],
				['MPaej', [[480, 0]]],
				[
					'yr68K',
					[
						[540, 0],
						[600, 0],
						[300, 60],
					],
				],
				[
					'm4HQL',
					[
						[540, 0],
						[600, 0],
						[300, 60],
					],
				],
				[
					'FZBr5',
					[
						[540, 0],
						[600, 0],
						[300, 60],
					],
				],
				[
					'xU4S6',
					[
						[540, 0],
						[600, 0],
						[300, 60],
					],
				],
				[
					'R3Y4K',
					[
						[540, 0],
						[600, 0],
						[300, 60],
					],
				],
				['DzIRS', [[600, 0]]],
				['E5xGb', [[600, 0]]],
				['wJTBY', [[600, 0]]],
			] as [string, [number, number][]][]
		).map(([pen, tiles]) => [
			pen,
			tiles.map(([x, y]) => ({
				x,
				y,
				why: 'aba Leads do Gerente (task 53) que o pen ainda desenha desligada: o menu anda uma casa até a task 36 ligar o VbuHa',
			})),
		]),
	),
}

/** Aceite integral da pista de região — decisão explícita do dono do produto. */
export const ITEM_REGION_LANE_ACCEPTED: Record<string, { why: string }> = {}

/** Limiar rebaixado. Baixar EXIGE why. */
export const ITEM_THRESHOLD_OVERRIDES: Record<string, { threshold: number; why: string }> = {
	/**
	 * 2026-10-06 · landing L01.4 e L02.4. O global cai porque as fotos dos cards são reamostradas
	 * (diferença média por pixel de 1 a 9 mesmo alinhadas ao pixel); texto e layout batem. Limiar =
	 * global medido (0.4341 e 0.7187) arredondado para baixo, menos 0.02. Sai quando o scorer
	 * mascarar fotos.
	 */
	yiW3S: {
		threshold: 0.41,
		why: 'foto reamostrada: Pen e Chromium escalam a foto de jeitos diferentes; texto e layout batem',
	},
	GLhJl: {
		threshold: 0.69,
		why: 'foto reamostrada: Pen e Chromium escalam a foto de jeitos diferentes; texto e layout batem',
	},
	/**
	 * 2026-10-06 · landing L01.3 e L02.3. Mesma foto reamostrada; e o quadro do pen não tem fill, então
	 * o fundo do alvo sai transparente e a pista global (que não mascara o alpha, ao contrário dos
	 * tiles) conta todo o branco da página como diferença. Tiles ✗0. Limiar = global medido (0.4699 e
	 * 0.4920) arredondado para baixo, menos 0.02.
	 */
	QQp3M: {
		threshold: 0.44,
		why: 'foto reamostrada e fundo transparente no alvo (quadro sem fill); texto e layout batem, tiles ✗0',
	},
	c0FL4o: {
		threshold: 0.47,
		why: 'foto reamostrada e fundo transparente no alvo (quadro sem fill); texto e layout batem, tiles ✗0',
	},
	/**
	 * 2026-10-06 · landing L01.5 e L02.5 (Passos). Só texto e traços, sem foto: o quadro do pen não tem
	 * fill, então o fundo do alvo sai transparente e a pista global (que não mascara o alpha, ao
	 * contrário dos tiles) conta todo o branco da página como diferença. Tiles ✗0. Limiar = global
	 * medido (0.0464 e 0.1243) arredondado para baixo, menos 0.02.
	 */
	uR3r7: {
		threshold: 0.02,
		why: 'quadro do pen sem fill: fundo transparente no alvo conta como diferença na pista global; texto e layout batem, tiles ✗0',
	},
	GsJ51: {
		threshold: 0.1,
		why: 'quadro do pen sem fill: fundo transparente no alvo conta como diferença na pista global; texto e layout batem, tiles ✗0',
	},
	/**
	 * 2026-10-06 · landing L01.6 e L02.6 (Quem atende). Foto grande reamostrada e quadro do pen sem fill
	 * (alvo transparente). Tiles ✗0. Limiar = global medido (0.4233 e 0.4551) arredondado para baixo,
	 * menos 0.02.
	 */
	BZ4zD: {
		threshold: 0.4,
		why: 'foto reamostrada e fundo transparente no alvo (quadro sem fill); texto e layout batem, tiles ✗0',
	},
	uIs42: {
		threshold: 0.43,
		why: 'foto reamostrada e fundo transparente no alvo (quadro sem fill); texto e layout batem, tiles ✗0',
	},
}

/** Congelamento: segue medida, mas passa. Só o dono do produto põe ou tira. */
export const ITEM_PASS: Record<string, { why: string }> = {}
