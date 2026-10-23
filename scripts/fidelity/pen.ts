#!/usr/bin/env bun
// scripts/fidelity/pen.ts — ler o desenho e exportar os alvos.
//
//   bun fidelity:pen list                    telas e componentes de topo (offline)
//   bun fidelity:pen node <id> [--depth N]   o nó verbatim, com padding/gap/raio/cor (offline)
//   bun fidelity:pen export <id...>          PNG alvo em <targetsDir>/<id>.png, scale 1 (CLI pen)
//   bun fidelity:pen export --group admin    todos os nós do grupo
//   bun fidelity:pen html <id> <saida.html>  HTML+Tailwind do nó, como referência de implementação
//
// `list` e `node` leem o .pen (JSON) direto — não precisam do app. Dimensão SEMPRE se responde
// pelo nó, nunca pelo PNG: imagem não tem padding, gap nem raio de canto.
//
// `export` e `html` usam a CLI headless do pen.dev (`pen interactive`) sobre o .pen do repo, não o app: o MCP do
// app exportava o documento aberto nele, e em 18/10 gravou um alvo velho dizendo "✓" (task 103). Medido em 23/10:
//   · uma sessão por comando, uma linha `execute` por id e `exit()`. O `--out` é um rascunho na pasta
//     temporária: o .pen do repo nunca é o `--out`, e nada manda `save()`.
//   · a CLI sai 0 mesmo com id inexistente; vale, por id, a linha `Exported` (stdout) e o arquivo novo na pasta
//     temporária. O erro vem no stderr, com o `Export([...])` que falhou.
//   · `pen` é um shim `.cmd` no Windows: o prazo mata a árvore (`taskkill /T /F`), senão o node da CLI fica.
//   · lê o .pen salvo em disco: com o app Pen aberto, avisa para salvar antes (task 103, revisão)
//   · pede login: `pen login` uma vez, ou `PEN_CLI_KEY`. `PEN_BIN` troca o executável.
//   · alvo é scale 1: a captura do Playwright é 1x, e comparar 2x com 1x é dimensão errada, não diferença de desenho.

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { type FidelityConfig, loadConfig } from './config'

interface PenNode {
	id?: string
	type?: string
	name?: string
	reusable?: boolean
	width?: unknown
	height?: unknown
	children?: PenNode[]
	[key: string]: unknown
}

export function findNode(value: unknown, id: string): PenNode | null {
	if (Array.isArray(value)) {
		for (const v of value) {
			const hit = findNode(v, id)
			if (hit) return hit
		}
		return null
	}
	if (value === null || typeof value !== 'object') return null
	const node = value as PenNode
	if (node.id === id) return node
	for (const child of Object.values(node)) {
		const hit = findNode(child, id)
		if (hit) return hit
	}
	return null
}

export function prune(node: PenNode, depth: number): PenNode {
	if (!node.children) return node
	if (depth <= 0) return { ...node, children: [`… ${node.children.length} filho(s)`] as unknown as PenNode[] }
	return { ...node, children: node.children.map(c => prune(c, depth - 1)) }
}

/** A linha do shell da CLI: `execute({"input":"Export(...)"})`. O caminho vai com `/` (o `\` do Windows
 *  viraria escape dentro do JSON do JSON) e tudo sai por JSON.stringify, numa linha só. */
export function linhaDoExport(ids: string[], formato: 'png' | 'html-tailwind', destino: string): string {
	const caminho = destino.replace(/\\/g, '/')
	const escala = formato === 'png' ? ',{scale:1}' : ''
	const input = `Export(${JSON.stringify(ids)},${JSON.stringify(formato)},${JSON.stringify(caminho)}${escala})`
	return `execute(${JSON.stringify({ input })})`
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: é justamente o ESC do ANSI que se tira
const ANSI = /\x1b\[[0-9;]*m/g

const semAnsi = (texto: string) => texto.replace(ANSI, '').replace(/\r/g, '')

export type ResultadoDoId = { ok: true } | { ok: false; motivo: string }

/** Lê stdout + stderr juntos (o `Exported` sai num, o `[ERROR]` no outro). Uma chave por id, na ordem de
 *  `ids`. Erro vence `Exported`; sem nenhum dos dois, "sem resposta da CLI". */
export function lerSaida(texto: string, ids: string[]): Map<string, ResultadoDoId> {
	const linhas = semAnsi(texto).split('\n')
	const exportados = new Set<string>()
	for (const linha of linhas) {
		const m = /^Exported (.+)$/.exec(linha.trim())
		if (m?.[1]) exportados.add(basename(m[1].replace(/\\/g, '/')))
	}
	const resultado = new Map<string, ResultadoDoId>()
	for (const id of ids) {
		const erros = linhas.filter(
			l => /\[ERROR\]|Error:/.test(l) && l.includes(`Export(${JSON.stringify([id])}`),
		)
		const naoAchou = `Failed to find a node with id ${id}`
		if (erros.length > 0) {
			resultado.set(id, {
				ok: false,
				motivo: erros.some(l => l.includes(naoAchou)) ? naoAchou : (erros[0] ?? '').trim(),
			})
		} else if (exportados.has(`${id}.png`) || exportados.has(`${id}.html`)) {
			resultado.set(id, { ok: true })
		} else {
			resultado.set(id, { ok: false, motivo: 'sem resposta da CLI' })
		}
	}
	return resultado
}

/** Roda a CLI com as linhas (e `exit()`) no stdin. No prazo mata a ÁRVORE: `pen` é o shim `pen.cmd`, e
 *  `proc.kill()` derruba só o `cmd.exe` — o `node.exe` neto segue vivo. */
export async function rodarCli(
	comando: string[],
	linhas: string[],
	prazoMs: number,
): Promise<{ codigo: number | null; texto: string; estourou: boolean }> {
	let proc: Bun.Subprocess<'pipe', 'pipe', 'pipe'>
	try {
		proc = Bun.spawn(comando, { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' })
	} catch (error) {
		if ((error as { code?: string }).code === 'ENOENT') {
			throw new Error('pen não encontrado: npm i -g @pen.dev/cli (ou PEN_BIN)')
		}
		throw error
	}
	let estourou = false
	const timer = setTimeout(() => {
		estourou = true
		if (process.platform === 'win32') Bun.spawnSync(['taskkill', '/PID', String(proc.pid), '/T', '/F'])
		else proc.kill()
	}, prazoMs)
	try {
		proc.stdin.write(`${[...linhas, 'exit()'].join('\n')}\n`)
		proc.stdin.flush()
		proc.stdin.end()
	} catch {
		// o processo já morreu (sem login, por exemplo): a saída dele diz por quê
	}
	const [stdout, stderr] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	])
	clearTimeout(timer)
	return { codigo: proc.exitCode, texto: stdout + stderr, estourou }
}

/** Lê a saída de `tasklist /FI "IMAGENAME eq Pen.exe" /NH` (win32: contém `Pen.exe`; sem processo o tasklist diz
 *  `INFO: No tasks are running…`) ou de `pgrep -f Pen.app` (darwin: alguma linha é um pid). Outras plataformas: false. */
export function appPenNaLista(saida: string, plataforma: NodeJS.Platform): boolean {
	if (plataforma === 'win32') return saida.includes('Pen.exe')
	if (plataforma === 'darwin') return saida.split('\n').some(l => /^\d+$/.test(l.trim()))
	return false
}

/** O app Pen está aberto? Roda o comando da plataforma; sem o comando (pgrep ausente, por exemplo) é "não". */
export function appPenAberto(): boolean {
	const comando =
		process.platform === 'win32'
			? ['tasklist', '/FI', 'IMAGENAME eq Pen.exe', '/NH']
			: process.platform === 'darwin'
				? ['pgrep', '-f', 'Pen.app']
				: null
	if (!comando) return false
	try {
		return appPenNaLista(Bun.spawnSync(comando).stdout.toString(), process.platform)
	} catch {
		return false
	}
}

/** O export lê o .pen salvo em disco, não a tela: com o app aberto (talvez com edição não salva) avisa, sem recusar. */
function avisarSeAppPenAberto(): void {
	if (appPenAberto())
		console.warn('⚠ o app Pen está aberto: o export usa o .pen salvo em disco; salve no app antes')
}

/** Uma sessão da CLI, um `execute` por id. `✓` só com o arquivo na pasta temporária E o `Exported` do id;
 *  aí copia para `destinoDe(id)`. Devolve quantos `✗`; com a CLI saindo ≠ 0 devolve ao menos 1, mesmo com todos `✓`. */
export async function exportarPelaCli(
	config: FidelityConfig,
	formato: 'png' | 'html-tailwind',
	ids: string[],
	destinoDe: (id: string) => string,
): Promise<number> {
	const temp = join(config.outDir, `export-${process.pid}-${Date.now()}`)
	const extensao = formato === 'png' ? 'png' : 'html'
	mkdirSync(temp, { recursive: true })
	try {
		const linhas = ids.map(id =>
			linhaDoExport([id], formato, formato === 'png' ? temp : join(temp, `${id}.${extensao}`)),
		)
		const comando = [
			process.env.PEN_BIN ?? 'pen',
			'interactive',
			'--in',
			config.pen.replace(/\\/g, '/'),
			'--out',
			`${temp.replace(/\\/g, '/')}/rascunho.pen`,
		]
		const sessao = await rodarCli(comando, linhas, 60_000 + 10_000 * ids.length)
		const lidos = lerSaida(sessao.texto, ids)
		// O código de saída não decide o lote: o resultado é por id. Sem nenhum id ok, o erro da sessão (o login,
		// por exemplo) vale como está; com algum ok, os ✓ são copiados e o comando ainda falha (a CLI falhou).
		const falhaDaCli = !sessao.estourou && sessao.codigo !== 0
		const erros = semAnsi(sessao.texto)
			.split('\n')
			.filter(l => l.includes('[ERROR]'))
			.map(l => l.trim())
		// O `[ERROR]` com `Export([` é de uma operação (o lerSaida o atribui ao id dela): o motivo de um id sem
		// resposta leva só os da sessão, senão o de C citaria o erro de A.
		const errosDaSessao = erros.filter(l => !l.includes('Export(['))
		const erroDaSessao =
			errosDaSessao.length > 0 ? errosDaSessao.join(' | ') : `pen saiu com código ${sessao.codigo}`
		if (falhaDaCli && ![...lidos.values()].some(l => l.ok)) {
			throw new Error(erros.length > 0 ? erros.join('\n') : erroDaSessao)
		}
		let falhas = 0
		for (const id of ids) {
			const lido = lidos.get(id)
			const arquivo = join(temp, `${id}.${extensao}`)
			if (lido?.ok && existsSync(arquivo)) {
				const destino = destinoDe(id)
				mkdirSync(dirname(destino), { recursive: true })
				copyFileSync(arquivo, destino)
				console.log(`✓ ${id}`)
				continue
			}
			falhas++
			const semResposta = !lido?.ok && lido?.motivo === 'sem resposta da CLI'
			const motivo = lido?.ok
				? `Export não gravou ${arquivo}`
				: semResposta && sessao.estourou
					? 'prazo'
					: semResposta && falhaDaCli
						? erroDaSessao
						: lido?.motivo
			console.log(`✗ ${id} — ${motivo}`)
		}
		return falhas === 0 && falhaDaCli ? 1 : falhas
	} finally {
		rmSync(temp, { recursive: true, force: true })
	}
}

async function main(argv: string[]): Promise<number> {
	const config = loadConfig()
	const [cmd, ...rest] = argv
	const pen = () => JSON.parse(readFileSync(config.pen, 'utf8')) as { children?: PenNode[] }

	if (cmd === 'list') {
		for (const c of pen().children ?? [])
			console.log(
				`${c.id}\t${c.reusable ? 'componente' : c.type}\t${c.width ?? '?'}×${c.height ?? '?'}\t${c.name ?? ''}`,
			)
		return 0
	}
	if (cmd === 'node') {
		const id = rest[0]
		if (!id) throw new Error('uso: node <id> [--depth N]')
		const di = rest.indexOf('--depth')
		const node = findNode(pen(), id)
		if (!node) throw new Error(`nó ${id} não existe em ${config.pen}`)
		console.log(JSON.stringify(di >= 0 ? prune(node, Number(rest[di + 1])) : node, null, 2))
		return 0
	}
	if (cmd === 'html') {
		const [id, out] = rest
		if (!id || !out) throw new Error('uso: html <id> <saida.html>')
		avisarSeAppPenAberto()
		return (await exportarPelaCli(config, 'html-tailwind', [id], () => out)) > 0 ? 1 : 0
	}
	if (cmd === 'export') {
		const gi = rest.indexOf('--group')
		let ids = rest
		if (gi >= 0) {
			const grupo = rest[gi + 1] ?? ''
			const telas = config.groups[grupo]
			if (!telas) throw new Error(`grupo ${grupo} não existe em fidelity.config.json`)
			ids = telas.map(s => s.node)
		}
		if (ids.length === 0) throw new Error('uso: export <id...> | export --group <nome>')
		mkdirSync(config.targetsDir, { recursive: true })
		avisarSeAppPenAberto()
		return (await exportarPelaCli(config, 'png', ids, id => join(config.targetsDir, `${id}.png`))) > 0 ? 1 : 0
	}
	console.error(
		'uso: bun fidelity:pen list | node <id> [--depth N] | export <id...> | export --group <g> | html <id> <out>',
	)
	return 1
}

if (import.meta.main) {
	try {
		process.exit(await main(process.argv.slice(2)))
	} catch (error) {
		console.error(error instanceof Error ? error.message : error)
		process.exit(1)
	}
}
