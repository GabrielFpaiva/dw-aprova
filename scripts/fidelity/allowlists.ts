// scripts/fidelity/allowlists.ts — os RATCHETS da régua, separados do motor.
//
// Toda entrada é rara, datada e com `why` — o texto aparece verbatim no placar e no relatório.
// Entra só depois de esgotar as saídas legítimas (corrigir no pen; dar o degrau ao padrão com
// token/variante nomeada) e SAI quando o resíduo some. Nascem vazias: allowlist que nasce povoada
// é dívida que ninguém mediu. A chave é sempre o id do nó do pen.

/**
 * Task 119 A1: a caixa da logo da 01 · Abertura está medida no pen (96x96, 16 px abaixo da barra), mas a ARTE do pen
 * continua a antiga (`logo-dw-claro.png`); o código usa o lockup `logo-aprova.png` desde a 5d5e55e3 (23/10), e o Gabriel
 * decidiu em 21/10 não redesenhá-la. Só os tiles dentro da caixa (x 147-243, y 78-174 na vHulV) entram.
 */
const LOGO_DA_ABERTURA = [
	[180, 60],
	[240, 60],
	[120, 120],
	[180, 120],
	[240, 120],
]
const PORQUE_DA_LOGO = '27/10: caixa da logo medida no pen; a arte é o lockup (5d5e55e3) só no código, o Gabriel decidiu não redesenhar'

/** Tiles que divergem por conteúdo legitimamente dinâmico (data, foto sem asset), nunca por estilo. */
export const ITEM_TILE_ALLOWLIST: Record<string, { x: number; y: number; why: string }[]> = {
	/**
	 * 2026-10-20 · task 31-D, ruling do coordenador. A linha do tempo da 20 (Minha compra, negociação ativa) tem texto
	 * com entrelinha 1.45, e o Pen desenha esse texto 2–3px abaixo do Chrome. Medido no DOM: as linhas têm 37,64 e
	 * 61,39px, como no nó, e os marcadores ficam a ±1px do pen. O deslocamento põe 3px a mais do "Imóvel entregue"
	 * dentro deste bloco, e a cor média passa do limite (ΔE 12,9 > 12). Vale só para este bloco. Sai quando a métrica
	 * da fonte do app passar a imitar a do Pen.
	 */
	bN0jI: [
		{
			x: 120,
			y: 660,
			why: '20/10: entrelinha 1.45, o Pen desenha o texto 2–3px abaixo do Chrome; estrutura conferida no DOM, marcadores a ±1px',
		},
	],
	/**
	 * 2026-10-20 · task 29-G, ruling do coordenador. O y2F4k nasceu de uma cópia da RAxNU, e o texto "sem telefone
	 * cadastrado" (o nó "Contato indisponível") virou "espera a pré-aprovação": o contato com o cliente sumiu do cabeçalho.
	 * A tela mantém o WhatsApp do corretor (task 92: à mão em todas as abas), porque é na revisão da pré-aprovação que ele
	 * mais fala com o cliente, e põe o "espera a pré-aprovação" ao lado. Sai quando o pen desenhar os dois.
	 */
	y2F4k: [840, 900, 960].map(x => ({
		x,
		y: 120,
		why: '20/10: o pen perdeu o WhatsApp por cópia da RAxNU; task 92 manda mostrar',
	})),
	/**
	 * 2026-10-21 · decisão do Gabriel. A #310 trocou a logo da 01 · Abertura no código (o monograma em cores) e o Gabriel
	 * decidiu não redesenhá-la no pen: o tile da logo diverge por isso, e só ele. Na variante com o aviso da sessão
	 * (`qBToN`) a logo desce e ocupa as linhas de y=120 e y=180. Sai se a logo nova entrar no pen.
	 */
	vHulV: LOGO_DA_ABERTURA.map(([x, y]) => ({ x, y, why: PORQUE_DA_LOGO })),
	qBToN: [
		...[
			[120, 120],
			[180, 120],
			[120, 180],
			[180, 180],
			[240, 180],
			[120, 240],
			[180, 240],
		].map(([x, y]) => ({ x, y, why: PORQUE_DA_LOGO })),
		{
			x: 120,
			y: 840,
			why: '27/10: o pen desenha o botão e o link 2 px abaixo do código com o conteúdo estourando a tela (a faixa do aviso); o link é cortado na borda (task 119 A1)',
		},
	],
	/**
	 * 2026-10-21 · task 106 (tela 05.1 · Conta desativada), decisão do consultor, registrada pela orquestradora. A lateral
	 * das telas de acesso no pen (componente `a6ICm`) está atrás do AuthLayout desde 20/10 (selo e mascotes, 8f2a0d4b e
	 * 5fc0ad89; ver be1f0839). Se a lateral do uhLJl batesse com o pen, a mudança de produto sairia. Por isso só os tiles
	 * da lateral (x < 560) são aceitos; o resto do uhLJl continua na régua. Sai quando o `a6ICm` ganhar a lateral nova.
	 */
	uhLJl: [
		...[
			[60, 60],
			[60, 300],
			[120, 300],
			[180, 300],
			[240, 300],
			[300, 300],
			[360, 300],
			[60, 420],
			[120, 420],
			[180, 420],
			[240, 420],
			[300, 420],
			[360, 420],
			[420, 420],
			[480, 420],
			[0, 480],
			[60, 480],
			[120, 480],
			[180, 480],
			[240, 480],
			[300, 480],
			[360, 480],
			[420, 480],
			[480, 480],
			[0, 540],
			[60, 540],
			[120, 540],
			[180, 540],
			[240, 540],
			[300, 540],
			[360, 540],
			[420, 540],
			[480, 540],
			[60, 600],
			[120, 600],
			[240, 600],
			[360, 600],
			[420, 600],
		].map(([x, y]) => ({
			x: x as number,
			y: y as number,
			why: '21/10: lateral do pen (a6ICm) anterior ao AuthLayout de 20/10 (8f2a0d4b, 5fc0ad89); sai quando o a6ICm ganhar a lateral nova — decisão da task 106',
		})),
	],
	/** Task 113: as páginas 2 e 3 do carrossel da 01 são cópias da `vHulV`, com a mesma logo antiga no pen. */
	pRSFT: LOGO_DA_ABERTURA.map(([x, y]) => ({ x, y, why: PORQUE_DA_LOGO })),
	w6Bdw: LOGO_DA_ABERTURA.map(([x, y]) => ({ x, y, why: PORQUE_DA_LOGO })),
}

/** Aceite integral da pista de região — decisão explícita do dono do produto. */
export const ITEM_REGION_LANE_ACCEPTED: Record<string, { why: string }> = {}

/** Limiar rebaixado. Baixar EXIGE why. */
export const ITEM_THRESHOLD_OVERRIDES: Record<string, { threshold: number; why: string }> = {}

/** Congelamento: segue medida, mas passa. Só o dono do produto põe ou tira. */
export const ITEM_PASS: Record<string, { why: string }> = {}
