// scripts/fidelity/score.ts — a MEDIDA. Puro: recebe caminhos de PNG, devolve números.
//
// Sem browser, sem Storybook, sem placar. É isso que permite testar a régua com PNGs sintéticos de
// 2×2 em milissegundos. Constantes (tile 60px, piso 0.6, ΔE 12, sub-bloco 12px/0.75, tolerância de
// 1px) foram CALIBRADAS contra casos que o olho marcou como certo/errado — mexer numa delas sem
// refazer a calibração troca um número aferido por um palpite. Os testes em
// `tests/fidelity/score.test.ts` são o registro executável dessa calibração.
//
// Origem: motor do codm (packages/app/react/scripts/fidelity.ts), extraído para módulo próprio.

import { readFileSync, writeFileSync } from 'node:fs'
import pixelmatch from 'pixelmatch'
import { PNG } from 'pngjs'

// ─── Identidade de story (espelha o `toId` do Storybook) ─────────────────────────────────────────

/** Cópia literal do `sanitize` do Storybook 10 (`storybook/dist/csf`). Ele troca por hífen só
 *  pontuação e espaço, e MANTÉM letra acentuada: "Visão" vira `visão`, não `vis-o`. Medido: a
 *  versão antiga (`[^a-z0-9]`) gerava um id que não existia no index.json. */
function sanitize(part: string): string {
	return part
		.toLowerCase()
		.replace(/[ ’–—―′¿'`~!@#$%^&*()_|+\-=?;:'",.<>{}[\]\\/]/gi, '-')
		.replace(/-+/g, '-')
		.replace(/^-+/, '')
		.replace(/-+$/, '')
}

/**
 * Splits an export name at camelCase and letter↔digit boundaries — the same word-boundary logic
 * Storybook's real `storyNameFromExport` (`startCase`) applies to an export name before it becomes
 * part of a story id.
 *
 * TRAP (F3, 2026-08-24 — third iteration of this bug): the previous `storyId` sanitized the RAW
 * export name with no word-splitting at all, so `OnboardingBoasVindas` produced
 * `...--onboardingboasvindas` while Storybook's real id (confirmed against `storybook-static/
 * index.json`) is `...--onboarding-boas-vindas`. The mismatch only showed up on MULTI-WORD
 * exports — single-word exports (`Default`, `Loading`) have no boundary to split, so 19/35 stories
 * masked the defect while the other 16/35 (every multi-word export) 404'd: Playwright's
 * `page.goto(iframe.html?id=...)` navigated to a story id that doesn't exist, threw
 * `NoStoryMatchError`, and the screenshot silently came back as an empty root instead of a named
 * failure. `@storybook/csf` is NOT importable here (Storybook 10 embeds it) — this is a from-scratch
 * reimplementation of just the word-splitting `startCase` does, not a dependency.
 */
export function splitWordBoundaries(exportName: string): string {
	return exportName
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
		.replace(/([a-zA-Z])(\d)/g, '$1 $2')
		.replace(/(\d)([a-zA-Z])/g, '$1 $2')
}

export function storyId(title: string, exportName: string): string {
	return `${sanitize(title)}--${sanitize(splitWordBoundaries(exportName))}`
}

// ─── Discovery ───────────────────────────────────────────────────────────────────────────────────

// ─── Scoring (pure — no filesystem access beyond the 3 paths it's given, no browser) ───────────────

export interface TileFail {
	/** Tile origin in px (top-left of the tile inside the compared crop). */
	x: number
	y: number
	/** 1 − diffPixels/tileArea for this tile. */
	score: number
	/** Perceptual mean-color distance (redmean) between target and current for this tile. */
	colorDelta: number
	/** Deslocamento vertical (px) que EXPLICA o tile, quando a lane de shift o identificou: o
	 *  conteúdo é o mesmo, só está noutra altura. Ausente quando não é caso de deslocamento. */
	shiftY?: number
	/** Which lane(s) failed the tile. */
	reason: 'diff' | 'color' | 'diff+color'
}

export interface TileReport {
	size: number
	cols: number
	rows: number
	worstScore: number
	worstColorDelta: number
	failing: TileFail[]
}

export interface ScoreResult {
	score: number
	diffPixels: number
	totalPixels: number
	width: number
	height: number
	/** Region-level lane (UI-FIDELITY "calibração por região", 2026-08-21): the GLOBAL score is an
	 *  average, and averages forgive what a human eye flags instantly — a wrong-color badge is
	 *  ~0.1% of a 1440×900 canvas (global 0.999) but 40%+ of its own tile. The worst REGION rules.
	 *  Color is its own lane: a subtly-wrong background tone sits BELOW pixelmatch's per-pixel
	 *  threshold (never counted as diff at all) yet shifts the tile's mean color — redmean distance
	 *  catches what the diff count structurally cannot. */
	tiles: TileReport
	/** Presente SÓ quando a comparação parou na checagem de dimensão. Sem isto, `score 0` com `0 tiles`
	 *  tem a mesma cara de "não mediu" e de "mediu e zerou" — e é a falha mais comum na estreia de
	 *  uma tela. */
	dimensionMismatch?: {
		target: { width: number; height: number }
		current: { width: number; height: number }
	}
}

/** Off-by-one dimension tolerance, in px per axis. MEASURED need (W1a, 2026-08-20): `badge`'s
 *  computed height is exactly the target's 21px, but its `top` lands on a half-pixel boundary
 *  (16.5 — inherent to the spec's own geometry: a 6px dot centered in a 13px line) and Playwright
 *  rounds floor/ceil independently, capturing 22px; `gradienticon`'s SPEC says 22×22 while the
 *  Pencil exporter delivered a 21×21 PNG. Both are rasterization/export rounding, not size errors —
 *  score them over the overlapping area. Anything past 1px per axis stays a hard 0: a real
 *  dimension bug (wrong padding, wrong content) is never within one pixel. */
const DIMENSION_TOLERANCE_PX = 1

/** Crops `png` to `width`×`height` at the given top-left offset. */
function cropAt(png: PNG, offsetX: number, offsetY: number, width: number, height: number): PNG {
	const out = new PNG({ width, height })
	PNG.bitblt(png, out, offsetX, offsetY, width, height, 0, 0)
	return out
}

/** Tile geometry for the region lane. 60px ≈ the scale of the smallest semantic unit the eye
 *  flagged (a badge, an icon container, an input's corner) — big enough that font AA noise
 *  averages out, small enough that a wrong badge dominates its tile. */
export const TILE_SIZE = 60

/** Calibrated floors — see fidelity.test.ts's calibration cases and UI-FIDELITY.md. A tile fails
 *  by STRUCTURE (too many diff pixels) or by COLOR (mean tone shifted), whichever fires. */
export const TILE_SCORE_FLOOR = 0.6
export const TILE_COLOR_DELTA_MAX = 12
/** Diff-cluster sub-lane: sub-block edge and the contiguous-diff fraction that fails it. */
export const SUBBLOCK_SIZE = 12
export const SUBBLOCK_DIFF_FLOOR = 0.75

/** Perceptual distance between two RGB means (redmean approximation — cheap, good enough to
 *  separate "same hue, AA noise" from "different tone"). */
export function redmeanDistance(
	r1: number,
	g1: number,
	b1: number,
	r2: number,
	g2: number,
	b2: number,
): number {
	const rMean = (r1 + r2) / 2
	const dr = r1 - r2
	const dg = g1 - g2
	const db = b1 - b2
	return Math.sqrt((2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db)
}

/**
 * Region lane: walks the pixelmatch diff output (pure red [255,0,0] = counted diff pixel; yellow
 * AA and grayscale bg are not) alongside both source crops, and reports every tile that fails by
 * structure (score < TILE_SCORE_FLOOR) or by color (mean redmean > TILE_COLOR_DELTA_MAX).
 * Alpha-composites both sources over white before averaging so transparent regions compare by
 * what the viewer actually sees.
 */
/**
 * ANOTAÇÃO de deslocamento (2026-08-22): para um tile que JÁ falhou, procura um deslocamento
 * vertical que explique a divergência. Não cria tile novo e não muda o gate — enriquece o que já é
 * débito com a causa provável (altura de um ancestral), que é a diferença entre "algo errado aqui"
 * e uma pista acionável.
 *
 * A versão anterior era uma LANE própria e foi cortada no mesmo dia: acendia 105 tiles de 3-8px em
 * 18 telas, e 4px numa tela de 1040 é 0,4% — imperceptível. Fica o registro porque a tentação de
 * medir tudo que é mensurável é real, e o critério é outro: a régua existe para o que o olho vê.
 * Busca dirigida de geometria continua sendo `bun probe`, sob demanda.
 */
const SHIFT_MIN_PX = 3
const SHIFT_MAX_PX = 20
/** A divergência precisa cair para menos disto ao deslocar para o tile contar como "só deslocado". */
const SHIFT_EXPLAINS_RATIO = 0.34
/** Abaixo desta divergência na base não há nada que um deslocamento explique (ruído de AA). */
const SHIFT_MIN_BASE_FRACTION = 0.03

export function computeTiles(
	target: PNG,
	current: PNG,
	diff: PNG,
	width: number,
	height: number,
): TileReport {
	const cols = Math.ceil(width / TILE_SIZE)
	const rows = Math.ceil(height / TILE_SIZE)
	const failing: TileFail[] = []
	let worstScore = 1
	let worstColorDelta = 0

	for (let ty = 0; ty < rows; ty++) {
		for (let tx = 0; tx < cols; tx++) {
			const x0 = tx * TILE_SIZE
			const y0 = ty * TILE_SIZE
			const x1 = Math.min(x0 + TILE_SIZE, width)
			const y1 = Math.min(y0 + TILE_SIZE, height)
			// Pixels where the TARGET is (near-)transparent are OUTSIDE the design (Pencil exports
			// the artboard's rounded corners with alpha 0, while a page screenshot is always
			// opaque) — comparing them manufactures white-vs-dark ΔE ~600 (measured, ext-02
			// corners). They are masked out of BOTH lanes; a tile that is mostly mask has no
			// design content to judge and is skipped.
			let area = 0
			let diffCount = 0
			let tr = 0
			let tg = 0
			let tb = 0
			let cr = 0
			let cg = 0
			let cb = 0
			for (let y = y0; y < y1; y++) {
				for (let x = x0; x < x1; x++) {
					const i = (y * width + x) * 4
					const ta = (target.data[i + 3] as number) / 255
					if (ta < 0.06) continue
					area++
					if (diff.data[i] === 255 && diff.data[i + 1] === 0 && diff.data[i + 2] === 0) diffCount++
					tr += (target.data[i] as number) * ta + 255 * (1 - ta)
					tg += (target.data[i + 1] as number) * ta + 255 * (1 - ta)
					tb += (target.data[i + 2] as number) * ta + 255 * (1 - ta)
					const ca = (current.data[i + 3] as number) / 255
					cr += (current.data[i] as number) * ca + 255 * (1 - ca)
					cg += (current.data[i + 1] as number) * ca + 255 * (1 - ca)
					cb += (current.data[i + 2] as number) * ca + 255 * (1 - ca)
				}
			}
			const tileArea = (x1 - x0) * (y1 - y0)
			if (area < tileArea * 0.25) continue
			const score = 1 - diffCount / area
			// FLATNESS gate for the color lane (calibração W3a, 2026-08-21): the color lane exists
			// for FLAT-ish regions (backgrounds, badge fills, surfaces) — in a text-heavy tile the
			// mean color is a function of glyph coverage, which legitimately differs between
			// rasterizers (Chromium vs Pencil render the same font at different weights/AA), so a
			// mean-shift there is noise the diff lane already bounds at 40%. Flatness = luma std of
			// the TARGET tile; text/edge tiles have high std and skip the color check.
			let lumaSum = 0
			let lumaSqSum = 0
			for (let y = y0; y < y1; y++) {
				for (let x = x0; x < x1; x++) {
					const i = (y * width + x) * 4
					const ta = (target.data[i + 3] as number) / 255
					if (ta < 0.06) continue
					const luma =
						0.299 * ((target.data[i] as number) * ta + 255 * (1 - ta)) +
						0.587 * ((target.data[i + 1] as number) * ta + 255 * (1 - ta)) +
						0.114 * ((target.data[i + 2] as number) * ta + 255 * (1 - ta))
					lumaSum += luma
					lumaSqSum += luma * luma
				}
			}
			const lumaMean = lumaSum / area
			const lumaStd = Math.sqrt(Math.max(0, lumaSqSum / area - lumaMean * lumaMean))
			const isFlat = lumaStd < 24
			const colorDelta = redmeanDistance(tr / area, tg / area, tb / area, cr / area, cg / area, cb / area)
			if (score < worstScore) worstScore = score
			if (colorDelta > worstColorDelta) worstColorDelta = colorDelta
			// DIFF-CLUSTER sub-lane (calibração final W3a): a fração de diff do tile inteiro (40%)
			// tolera AA de texto porque AA é DISPERSO pelas bordas dos glifos; uma badge/ícone de
			// matiz errada é um BLOCO CONTÍGUO de diff — num sub-bloco de 12px ela satura. Fração
			// ≥ SUBBLOCK_DIFF_FLOOR em qualquer sub-bloco = falha estrutural, mesmo com o tile na
			// média verde e a lane de cor bloqueada pela não-planura (tile misto badge+fundo).
			let maxSubBlockFraction = 0
			for (let sy = y0; sy < y1; sy += SUBBLOCK_SIZE) {
				for (let sx = x0; sx < x1; sx += SUBBLOCK_SIZE) {
					const ex = Math.min(sx + SUBBLOCK_SIZE, x1)
					const ey = Math.min(sy + SUBBLOCK_SIZE, y1)
					let subDiff = 0
					let subArea = 0
					for (let y = sy; y < ey; y++) {
						for (let x = sx; x < ex; x++) {
							const i = (y * width + x) * 4
							if ((target.data[i + 3] as number) < 15) continue
							subArea++
							if (diff.data[i] === 255 && diff.data[i + 1] === 0 && diff.data[i + 2] === 0) subDiff++
						}
					}
					if (subArea >= SUBBLOCK_SIZE * SUBBLOCK_SIZE * 0.5) {
						const fraction = subDiff / subArea
						if (fraction > maxSubBlockFraction) maxSubBlockFraction = fraction
					}
				}
			}
			let badScore = score < TILE_SCORE_FLOOR || maxSubBlockFraction >= SUBBLOCK_DIFF_FLOOR
			// SHIFT-TOLERANCE local (v3 real, pós-refutação do blur): um deslocamento de 1px de
			// baseline de texto é imperceptível a olho mas pinta a linha inteira de diff. Para um
			// tile que falhou por estrutura, re-compara com o CURRENT deslocado ±1px (comparador
			// próprio, redmean>35 ≈ threshold do pixelmatch); se ALGUM offset explica o tile
			// (fração e sub-blocos abaixo dos floors), a falha era deslocamento sub-perceptual —
			// tile passa. Drift real (>1px) e cor errada não têm offset que os explique.
			if (badScore) {
				// Offset POR SUB-BLOCO (±2px): a divergência de renderização de fonte é drift
				// PROGRESSIVO por palavra (nenhum offset único de tile explica — medido: shift
				// único removeu ~0 tiles). Cada sub-bloco de 12px pode encontrar seu próprio
				// alinhamento dentro de ±2px — o modelo mecânico de "cada palavra está onde
				// deveria, a menos de um deslocamento imperceptível". Tamanho/peso/cor errados e
				// drift real (>2px) continuam sem offset que os explique.
				let sArea = 0
				let sDiff = 0
				let sMaxSub = 0
				for (let sy = y0; sy < y1; sy += SUBBLOCK_SIZE) {
					for (let sx = x0; sx < x1; sx += SUBBLOCK_SIZE) {
						const ex = Math.min(sx + SUBBLOCK_SIZE, x1)
						const ey = Math.min(sy + SUBBLOCK_SIZE, y1)
						let bestFraction = 1
						let bestArea = 0
						let bestDiff = 0
						for (let dy = -2; dy <= 2; dy++) {
							for (let dx = -2; dx <= 2; dx++) {
								let bArea = 0
								let bDiff = 0
								for (let y = sy; y < ey; y++) {
									const cy = y + dy
									if (cy < 0 || cy >= height) continue
									for (let x = sx; x < ex; x++) {
										const cx = x + dx
										if (cx < 0 || cx >= width) continue
										const ti = (y * width + x) * 4
										const ta = (target.data[ti + 3] as number) / 255
										if (ta < 0.06) continue
										const ci = (cy * width + cx) * 4
										const ca = (current.data[ci + 3] as number) / 255
										const dist = redmeanDistance(
											(target.data[ti] as number) * ta + 255 * (1 - ta),
											(target.data[ti + 1] as number) * ta + 255 * (1 - ta),
											(target.data[ti + 2] as number) * ta + 255 * (1 - ta),
											(current.data[ci] as number) * ca + 255 * (1 - ca),
											(current.data[ci + 1] as number) * ca + 255 * (1 - ca),
											(current.data[ci + 2] as number) * ca + 255 * (1 - ca),
										)
										bArea++
										if (dist > 35) bDiff++
									}
								}
								if (bArea > 0) {
									const f = bDiff / bArea
									// bestArea===0: primeiro offset válido SEMPRE entra — um bloco 100%
									// diferente tem f=1.0, que nunca é < 1.0 inicial e sumiria da
									// agregação (bug medido: o badge do teste de calibração escapava).
									if (bestArea === 0 || f < bestFraction) {
										bestFraction = f
										bestArea = bArea
										bestDiff = bDiff
									}
								}
							}
						}
						sArea += bestArea
						sDiff += bestDiff
						if (bestArea >= SUBBLOCK_SIZE * SUBBLOCK_SIZE * 0.5 && bestFraction > sMaxSub)
							sMaxSub = bestFraction
					}
				}
				if (sArea > 0 && 1 - sDiff / sArea >= TILE_SCORE_FLOOR && sMaxSub < SUBBLOCK_DIFF_FLOOR) {
					badScore = false
				}
			}
			const badColor = isFlat && colorDelta > TILE_COLOR_DELTA_MAX

			// Lane de DESLOCAMENTO — ver o docblock das constantes acima.
			let shiftY = 0
			// Tile com MÁSCARA (alpha do alvo) fica fora: o canto arredondado do artboard casa
			// espuriamente com ele mesmo deslocado (shift fantasma de 10px no tile (0,0) de metade
			// das telas da extensão — medido, 2026-08-22).
			const masked = area < tileArea
			// Só ANOTA tiles que JÁ falham. A primeira versão criava tiles próprios e acendeu 105
			// "débitos" de 3-8px em 18 telas — e o founder cortou na hora, com razão: 4px em 1040 é
			// 0,4%, imperceptível, e uma lista que ninguém vai pagar é burocracia com cara de rigor.
			// O valor do deslocamento é DIAGNÓSTICO: quando um tile já está vermelho, saber que o
			// conteúdo bate 8px acima aponta a causa (altura de um ancestral) em vez de mandar
			// alguém procurar. Custo zero de ruído, e a busca dirigida continua sendo `bun probe`.
			if ((badScore || badColor) && !isFlat && !masked) {
				const fractionAt = (dy: number): number => {
					let a = 0
					let d = 0
					for (let y = y0; y < y1; y++) {
						const cy = y + dy
						if (cy < 0 || cy >= height) continue
						for (let x = x0; x < x1; x++) {
							const ti = (y * width + x) * 4
							const ta = (target.data[ti + 3] as number) / 255
							if (ta < 0.06) continue
							const ci = (cy * width + x) * 4
							const ca = (current.data[ci + 3] as number) / 255
							a++
							const dist = redmeanDistance(
								(target.data[ti] as number) * ta + 255 * (1 - ta),
								(target.data[ti + 1] as number) * ta + 255 * (1 - ta),
								(target.data[ti + 2] as number) * ta + 255 * (1 - ta),
								(current.data[ci] as number) * ca + 255 * (1 - ca),
								(current.data[ci + 1] as number) * ca + 255 * (1 - ca),
								(current.data[ci + 2] as number) * ca + 255 * (1 - ca),
							)
							if (dist > 35) d++
						}
					}
					return a > 0 ? d / a : 0
				}
				const base = fractionAt(0)
				if (base >= SHIFT_MIN_BASE_FRACTION) {
					let bestFraction = base
					let bestDy = 0
					for (let dy = SHIFT_MIN_PX; dy <= SHIFT_MAX_PX; dy++) {
						for (const signed of [dy, -dy]) {
							const f = fractionAt(signed)
							if (f < bestFraction) {
								bestFraction = f
								bestDy = signed
							}
						}
					}
					if (bestDy !== 0 && bestFraction <= base * SHIFT_EXPLAINS_RATIO) shiftY = bestDy
				}
			}

			if (badScore || badColor) {
				failing.push({
					x: x0,
					y: y0,
					score: Number(score.toFixed(4)),
					colorDelta: Number(colorDelta.toFixed(2)),
					...(shiftY !== 0 ? { shiftY } : {}),
					reason: badScore && badColor ? 'diff+color' : badScore ? 'diff' : 'color',
				})
			}
		}
	}
	return {
		size: TILE_SIZE,
		cols,
		rows,
		worstScore: Number(worstScore.toFixed(4)),
		worstColorDelta: Number(worstColorDelta.toFixed(2)),
		failing,
	}
}

/**
 * Pixel-diffs `targetPath` against `currentPath` (pixelmatch), optionally writing the diff PNG to
 * `deltaPath`. A dimension mismatch is NOT a crash — within `DIMENSION_TOLERANCE_PX` per axis it
 * is scored over the overlapping crop (rounding noise, see above); past it, it IS a fidelity
 * failure (score 0, the whole canvas counted as diff) rather than a tooling error pixelmatch
 * would throw on.
 *
 * Within tolerance, the overlap crop is BEST-ALIGNED, not fixed top-left. MEASURED (W1a,
 * 2026-08-20, `gradienticon`): the spec's 22×22 render vs the Pencil exporter's 21×21 target are
 * the SAME artwork scaled from the same origin at two adjacent pixel sizes — every stroke lands
 * ~1px further from the origin in the larger render, so a fixed top-left crop compares
 * systematically misaligned content (score 0.75) even though the shapes are correct. Trying
 * every offset the tolerance allows and keeping the lowest-diff alignment (score 0.94) is still
 * bounded by `DIMENSION_TOLERANCE_PX` — it cannot mask a real size bug (those fail the `dw/dh`
 * check above before this is ever reached) — it just stops the crop ANCHOR from being an
 * unexamined assumption that happened to be wrong.
 */
export function computeScore(
	targetPath: string,
	currentPath: string,
	deltaPath?: string,
	pixelThreshold = 0.1,
): ScoreResult {
	const target: PNG = PNG.sync.read(readFileSync(targetPath))
	const current: PNG = PNG.sync.read(readFileSync(currentPath))

	const dw = Math.abs(target.width - current.width)
	const dh = Math.abs(target.height - current.height)
	if (dw > DIMENSION_TOLERANCE_PX || dh > DIMENSION_TOLERANCE_PX) {
		const width = Math.max(target.width, current.width)
		const height = Math.max(target.height, current.height)
		if (deltaPath) writeFileSync(deltaPath, PNG.sync.write(new PNG({ width, height })))
		return {
			score: 0,
			diffPixels: width * height,
			totalPixels: width * height,
			width,
			height,
			tiles: { size: TILE_SIZE, cols: 0, rows: 0, worstScore: 0, worstColorDelta: 0, failing: [] },
			dimensionMismatch: {
				target: { width: target.width, height: target.height },
				current: { width: current.width, height: current.height },
			},
		}
	}

	const width = Math.min(target.width, current.width)
	const height = Math.min(target.height, current.height)
	const targetExcessW = target.width - width
	const targetExcessH = target.height - height
	const currentExcessW = current.width - width
	const currentExcessH = current.height - height

	let best: { diffPixels: number; diff: PNG; targetCrop: PNG; currentCrop: PNG } | null = null
	for (let tox = 0; tox <= targetExcessW; tox++) {
		for (let toy = 0; toy <= targetExcessH; toy++) {
			const targetCrop = cropAt(target, tox, toy, width, height)
			// NOTA v3 (resultado NEGATIVO medido, 2026-08-21): blur 3×3 pré-diff foi tentado e
			// REVERTIDO — deslocamento de 1px + blur vira uma BANDA de deltas moderados que o
			// threshold ainda conta (diff pixels SOBEM), e fringes de alpha borradas quebraram 7
			// componentes tight-crop. A tolerância a deslocamento vive na lane de TILE
			// (computeTiles, shift ±1px local), não no borrão global.
			for (let cox = 0; cox <= currentExcessW; cox++) {
				for (let coy = 0; coy <= currentExcessH; coy++) {
					const currentCrop = cropAt(current, cox, coy, width, height)
					const diff = new PNG({ width, height })
					// `checkerboard: false`: o semitransparente se mistura com branco, como na pista de região. O
					// padrão do pixelmatch 7.2 é um xadrez, e o véu de um diálogo exportado sem fundo (o 17 do app,
					// `Yhmcp`) contra a captura opaca virava diferença no quadro inteiro (score 0,49 com a tela certa).
					const diffPixels = pixelmatch(targetCrop.data, currentCrop.data, diff.data, width, height, {
						threshold: pixelThreshold,
						checkerboard: false,
					})
					if (!best || diffPixels < best.diffPixels) best = { diffPixels, diff, targetCrop, currentCrop }
				}
			}
		}
	}
	// best is never null: the offset loops always run at least once (0..excess includes 0).
	const { diffPixels, diff, targetCrop, currentCrop } = best as {
		diffPixels: number
		diff: PNG
		targetCrop: PNG
		currentCrop: PNG
	}
	const tiles = computeTiles(targetCrop, currentCrop, diff, width, height)
	if (deltaPath) {
		// Outline every failing tile in blue on the delta so the report POINTS at the region a
		// human should look at (the whole point of the region lane).
		for (const tile of tiles.failing) {
			const x1 = Math.min(tile.x + TILE_SIZE, width) - 1
			const y1 = Math.min(tile.y + TILE_SIZE, height) - 1
			for (let x = tile.x; x <= x1; x++) {
				for (const y of [tile.y, y1]) {
					const i = (y * width + x) * 4
					diff.data[i] = 0
					diff.data[i + 1] = 128
					diff.data[i + 2] = 255
					diff.data[i + 3] = 255
				}
			}
			for (let y = tile.y; y <= y1; y++) {
				for (const x of [tile.x, x1]) {
					const i = (y * width + x) * 4
					diff.data[i] = 0
					diff.data[i + 1] = 128
					diff.data[i + 2] = 255
					diff.data[i + 3] = 255
				}
			}
		}
		writeFileSync(deltaPath, PNG.sync.write(diff))
	}
	const totalPixels = width * height
	return {
		score: totalPixels === 0 ? 1 : 1 - diffPixels / totalPixels,
		diffPixels,
		totalPixels,
		width,
		height,
		tiles,
	}
}

// ─── Scoreboard + report ─────────────────────────────────────────────────────────────────────────
