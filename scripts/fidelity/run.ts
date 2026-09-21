#!/usr/bin/env bun
/// <reference lib="dom" />
// scripts/fidelity/run.ts — a régua: captura as stories marcadas e compara com os alvos do pen.
//
//   bun fidelity                    mede tudo que optou pela régua
//   bun fidelity --group admin      mede as telas do grupo (+ componentes) e reprova as que faltam
//   bun fidelity --pen MiSwS        mede um nó só — o laço de correção de uma tela
//   bun fidelity --skip-build       reaproveita o Storybook estático já construído
//
// Serial por natureza: duas execuções disputam o build e a pasta `current/`.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { PNG } from 'pngjs'
import {
	ITEM_PASS,
	ITEM_REGION_LANE_ACCEPTED,
	ITEM_THRESHOLD_OVERRIDES,
	ITEM_TILE_ALLOWLIST,
} from './allowlists'
import { loadConfig, targetPathFor } from './config'
import { discoverFidelityItems, exitAfter, type FidelityItem, type FidelityKind } from './discovery'
import { groupPendencies, isFailing, parseArgs, resolveItemPass, selectForGroup } from './gate'
import { computeScore, type TileFail } from './score'

/** Tela carrega dado e ruído de AA de quadro inteiro: 0.85. Componente mede em recorte justo: 0.90. */
const THRESHOLD: Record<FidelityKind, number> = { components: 0.9, screens: 0.85 }
/** Componente a 0.05: um anel de 1px ausente ainda pontuava ~0.99 no default 0.1. */
const PIXEL_THRESHOLD: Record<FidelityKind, number> = { components: 0.05, screens: 0.1 }
const FALLBACK_VIEWPORT = { width: 1440, height: 900 }

interface Entry {
	pen: string
	kind: FidelityKind
	storyId: string
	status: 'scored' | 'no-target' | 'error'
	score: number | null
	threshold: number
	thresholdWhy?: string
	failingTiles?: number
	worstTileScore?: number
	worstTileColorDelta?: number
	tileFails?: TileFail[]
	allowedTiles?: (TileFail & { why: string })[]
	regionLaneAcceptedWhy?: string
	rawInteractive?: string[]
	dimensionMismatch?: {
		target: { width: number; height: number }
		current: { width: number; height: number }
	}
	frozen?: true
	frozenWhy?: string
	passing: boolean | null
	targetPng: string | null
	currentPng: string | null
	deltaPng: string | null
	error?: string
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function writeOutputs(outDir: string, entries: Entry[], scope: string): void {
	mkdirSync(outDir, { recursive: true })
	writeFileSync(
		join(outDir, 'scoreboard.json'),
		`${JSON.stringify({ generatedAt: new Date().toISOString(), scope, entries }, null, 2)}\n`,
	)
	const img = (src: string | null) =>
		src ? `<a href="${esc(src)}"><img src="${esc(src)}" loading="lazy"></a>` : '—'
	const rows = entries.length
		? entries
				.map(e => {
					const lanes = [
						e.frozen ? `<b>CONGELADA</b> — ${esc(e.frozenWhy ?? '')}` : '',
						`global ${e.score === null ? '—' : e.score.toFixed(4)} / ${e.threshold}`,
						e.failingTiles !== undefined
							? `tiles ✗${e.failingTiles} (pior ${e.worstTileScore} · ΔE ${e.worstTileColorDelta})`
							: '',
						e.dimensionMismatch
							? `<b>dimensão:</b> atual ${e.dimensionMismatch.current.width}×${e.dimensionMismatch.current.height}, alvo ${e.dimensionMismatch.target.width}×${e.dimensionMismatch.target.height}`
							: '',
						e.regionLaneAcceptedWhy ? `região ACEITA — ${esc(e.regionLaneAcceptedWhy)}` : '',
						e.rawInteractive?.length ? `<b>crus:</b> ${esc(e.rawInteractive.slice(0, 5).join(' · '))}` : '',
						e.thresholdWhy ? `limiar: ${esc(e.thresholdWhy)}` : '',
						e.error ? `<b>erro:</b> ${esc(e.error)}` : '',
					]
						.filter(Boolean)
						.join('<br>')
					const status = e.passing === true ? '✅' : e.passing === false ? '❌' : e.status
					return `<tr><td><code>${esc(e.pen)}</code><br><small>${esc(e.storyId)}</small></td><td>${status}</td><td>${lanes}</td><td>${img(e.targetPng)}</td><td>${img(e.currentPng)}</td><td>${img(e.deltaPng)}</td></tr>`
				})
				.join('\n')
		: '<tr><td colspan="6">Nenhuma story optou pela régua — declare <code>parameters.fidelity = { pen }</code>.</td></tr>'
	writeFileSync(
		join(outDir, 'report.html'),
		`<!doctype html><html><head><meta charset="utf-8"><title>Fidelidade — ${esc(scope)}</title>
<style>body{font-family:system-ui,sans-serif;background:#111;color:#eee;padding:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #333;padding:8px;text-align:left;vertical-align:top}img{width:320px;display:block;background:#222}</style>
</head><body><h1>Fidelidade — ${esc(scope)}</h1><p>${new Date().toISOString()} · pior primeiro · alvo | atual | delta (tiles reprovados em azul)</p>
<table><thead><tr><th>Nó / story</th><th></th><th>Pistas</th><th>Alvo</th><th>Atual</th><th>Delta</th></tr></thead><tbody>
${rows}
</tbody></table></body></html>
`,
	)
}

function staticServer(root: string) {
	return Bun.serve({
		port: 0,
		async fetch(req) {
			const path = decodeURIComponent(new URL(req.url).pathname)
			const file = Bun.file(join(root, path === '/' ? '/index.html' : path))
			return (await file.exists()) ? new Response(file) : new Response('Not found', { status: 404 })
		},
	})
}

function pngSize(path: string): { width: number; height: number } {
	const png = PNG.sync.read(readFileSync(path))
	return { width: png.width, height: png.height }
}

async function main(): Promise<number> {
	const config = loadConfig()
	const args = parseArgs(process.argv.slice(2))
	const scope = args.pen ? `nó ${args.pen}` : args.group ? `grupo ${args.group}` : 'tudo'
	const rel = (p: string) => relative(config.outDir, p).split('\\').join('/')

	const { items: discovered, skipped } = await discoverFidelityItems(config.storyRoots, config.root)
	if (skipped.length > 0) {
		console.error(`fidelity: ${skipped.length} story(ies) não importaram — nada foi escrito:`)
		for (const s of skipped) console.error(`  ${s.file} — ${s.reason}`)
		return 1
	}

	let items: FidelityItem[] = discovered
	const pendencias: string[] = []
	if (args.group) {
		const screens = config.groups[args.group]
		if (!screens) {
			console.error(
				`fidelity: grupo '${args.group}' não existe em fidelity.config.json (há: ${Object.keys(config.groups).join(', ') || 'nenhum'})`,
			)
			return 1
		}
		items = selectForGroup(items, screens)
		pendencias.push(...groupPendencies(screens, discovered, config))
		if (pendencias.length) {
			console.error(`fidelity: ${pendencias.length} pendência(s) no grupo ${args.group}:`)
			for (const p of pendencias) console.error(`  ✗ ${p}`)
		}
	}
	if (args.pen) items = items.filter(i => i.pen === args.pen)

	console.log(`fidelity: ${items.length} item(ns) — escopo: ${scope}`)
	if (items.length === 0) {
		writeOutputs(config.outDir, [], scope)
		return pendencias.length ? 1 : 0
	}

	if (!args.skipBuild) {
		console.log(`fidelity: construindo o Storybook (${config.storybook.build.join(' ')})…`)
		const build = Bun.spawnSync({
			cmd: config.storybook.build,
			cwd: config.root,
			stdout: 'inherit',
			stderr: 'inherit',
		})
		if (build.exitCode !== 0) return 1
	}
	if (!existsSync(config.storybook.static)) {
		console.error(`fidelity: ${config.storybook.static} não existe — rode sem --skip-build.`)
		return 1
	}
	// O storyId é reimplementação do `toId` do Storybook: confere contra o índice do build real, ou
	// um id divergente vira captura em branco em vez de erro com nome.
	const indexPath = join(config.storybook.static, 'index.json')
	const known = existsSync(indexPath)
		? new Set(
				Object.keys((JSON.parse(readFileSync(indexPath, 'utf8')) as { entries?: object }).entries ?? {}),
			)
		: null

	const currentDir = join(config.outDir, 'current')
	const deltasDir = join(config.outDir, 'deltas')
	mkdirSync(currentDir, { recursive: true })
	mkdirSync(deltasDir, { recursive: true })

	const server = staticServer(config.storybook.static)
	const { chromium } = await import('playwright')
	const browser = await chromium.launch()
	const entries: Entry[] = []
	try {
		for (const item of items) {
			const override = ITEM_THRESHOLD_OVERRIDES[item.pen]
			const threshold = override?.threshold ?? THRESHOLD[item.kind]
			const base: Entry = {
				pen: item.pen,
				kind: item.kind,
				storyId: item.storyId,
				status: 'error',
				score: null,
				threshold,
				passing: null,
				targetPng: null,
				currentPng: null,
				deltaPng: null,
			}
			try {
				if (known && !known.has(item.storyId)) {
					const prefix = `${item.storyId.split('--')[0]}--`
					entries.push({
						...base,
						error: `storyId fora do index.json — vizinhos: ${[...known].filter(id => id.startsWith(prefix)).join(', ') || '(nenhum)'}`,
					})
					continue
				}
				const targetPng = targetPathFor(item.pen, config)
				const hasTarget = existsSync(targetPng)
				// Tela: o quadro do pen tem tamanho fixo e `clip`, então a captura é o viewport do
				// tamanho do alvo, não a altura do conteúdo.
				const frame =
					item.kind === 'screens' && hasTarget ? pngSize(targetPng) : (item.viewport ?? FALLBACK_VIEWPORT)
				const page = await browser.newPage({ viewport: frame })
				try {
					await page.goto(`http://localhost:${server.port}/iframe.html?id=${item.storyId}&viewMode=story`, {
						waitUntil: 'networkidle',
					})
				} catch {
					await page.waitForTimeout(1200)
				}
				await page.evaluate(() => document.fonts.ready)
				const root = page.locator('#storybook-root')
				if ((await root.locator('> *').count()) === 0) throw new Error('a story não renderizou nada')

				const currentPng = join(currentDir, `${item.pen}.png`)
				const child = root.locator('> *')
				if (item.kind === 'components' && (await child.count()) === 1) {
					await child.first().screenshot({ path: currentPng, omitBackground: true, animations: 'disabled' })
				} else {
					await page.screenshot({ path: currentPng, clip: { x: 0, y: 0, ...frame }, animations: 'disabled' })
				}

				// Auditoria de DOM: interativo fora do catálogo é controle montado à mão, e as pistas
				// de pixel podem até pontuar verde nele. Estrutural, não dilui.
				const selector = config.catalogSelector
				const rawInteractive =
					item.kind === 'screens' && selector
						? await page.evaluate(
								sel =>
									Array.from(
										document.querySelectorAll(
											'#storybook-root input, #storybook-root textarea, #storybook-root select, #storybook-root button',
										),
									)
										.filter(el => !el.closest(sel))
										.map(el => {
											const label = (
												el.getAttribute('aria-label') ??
												el.getAttribute('placeholder') ??
												el.textContent ??
												''
											)
												.trim()
												.slice(0, 40)
											return `${el.tagName.toLowerCase()}${label ? `: ${label}` : ''}`
										}),
								selector,
							)
						: []
				await page.close()

				if (!hasTarget) {
					entries.push({ ...base, status: 'no-target', currentPng: rel(currentPng) })
					continue
				}
				const deltaPng = join(deltasDir, `${item.pen}.png`)
				const { score, tiles, dimensionMismatch } = computeScore(
					targetPng,
					currentPng,
					deltaPng,
					PIXEL_THRESHOLD[item.kind],
				)
				const allow = ITEM_TILE_ALLOWLIST[item.pen] ?? []
				const isAllowed = (t: TileFail) => allow.some(a => a.x === t.x && a.y === t.y)
				const gated = tiles.failing.filter(t => !isAllowed(t))
				const allowed = tiles.failing.filter(isAllowed)
				const regionAccepted = ITEM_REGION_LANE_ACCEPTED[item.pen]
				const regionPass = item.kind === 'screens' ? regionAccepted !== undefined || gated.length === 0 : true
				const computed = score >= threshold && regionPass && rawInteractive.length === 0
				entries.push({
					...base,
					status: 'scored',
					score: Number(score.toFixed(4)),
					...(override?.why ? { thresholdWhy: override.why } : {}),
					failingTiles: gated.length,
					worstTileScore: tiles.worstScore,
					worstTileColorDelta: tiles.worstColorDelta,
					...(gated.length ? { tileFails: gated.slice(0, 20) } : {}),
					...(allowed.length
						? {
								allowedTiles: allowed.map(t => ({
									...t,
									why: allow.find(a => a.x === t.x && a.y === t.y)?.why ?? '',
								})),
							}
						: {}),
					...(rawInteractive.length ? { rawInteractive } : {}),
					...(dimensionMismatch ? { dimensionMismatch } : {}),
					...(regionAccepted ? { regionLaneAcceptedWhy: regionAccepted.why } : {}),
					...resolveItemPass(ITEM_PASS[item.pen], computed),
					targetPng: relative(config.outDir, targetPng),
					currentPng: rel(currentPng),
					deltaPng: rel(deltaPng),
				})
			} catch (error) {
				entries.push({ ...base, error: error instanceof Error ? error.message : String(error) })
			}
		}
	} finally {
		await browser.close()
		server.stop()
	}

	entries.sort((a, b) => (a.score ?? -1) - (b.score ?? -1))
	writeOutputs(config.outDir, entries, scope)
	const failing = entries.filter(isFailing)
	console.log(
		`fidelity: ${relative(config.root, join(config.outDir, 'report.html'))} — ${entries.length} item(ns), ${failing.length} reprovando`,
	)
	for (const e of entries) {
		const mark = isFailing(e) ? '✗' : '✓'
		const why =
			e.status === 'no-target'
				? `sem alvo — bun fidelity:pen export ${e.pen}`
				: e.dimensionMismatch
					? `DIMENSÃO: renderiza ${e.dimensionMismatch.current.width}×${e.dimensionMismatch.current.height}, o pen diz ${e.dimensionMismatch.target.width}×${e.dimensionMismatch.target.height}`
					: (e.error ??
						`global ${e.score} / ${e.threshold} · tiles ✗${e.failingTiles ?? 0}${e.rawInteractive?.length ? ` · ${e.rawInteractive.length} cru(s)` : ''}${e.frozen ? ' · congelada' : ''}`)
		console.log(`  ${mark} ${e.pen} (${e.storyId}) — ${why}`)
	}
	return failing.length === 0 && pendencias.length === 0 ? 0 : 1
}

if (import.meta.main) await exitAfter(main)
