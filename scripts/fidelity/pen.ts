#!/usr/bin/env bun
// scripts/fidelity/pen.ts — ler o desenho e exportar os alvos.
//
//   bun fidelity:pen list                    telas e componentes de topo (offline)
//   bun fidelity:pen node <id> [--depth N]   o nó verbatim, com padding/gap/raio/cor (offline)
//   bun fidelity:pen export <id...>          PNG alvo em <targetsDir>/<id>.png, scale 1 (Pencil)
//   bun fidelity:pen export --group admin    todos os nós do grupo
//   bun fidelity:pen html <id> <saida.html>  HTML+Tailwind do nó, como referência de implementação
//
// `list` e `node` leem o .pen (JSON) direto — não precisam do app. Dimensão SEMPRE se responde
// pelo nó, nunca pelo PNG: imagem não tem padding, gap nem raio de canto.
//
// `export` e `html` falam com o MCP do Pencil por stdio (JSON-RPC, uma linha por mensagem). Pré-
// condição: o app Pen aberto COM este .pen. Protocolo medido:
//   · depois do `notifications/initialized` o binário ainda está conectando ao socket do app;
//     chamar na hora devolve "you are probably referencing the wrong .pen file". Espera e re-tenta.
//   · todo `execute` leva `filePath` absoluto — o binário não confia no "documento ativo".
//   · `Export(ids,'png',dir,{scale})` grava `<dir>/<id>.png`. Alvo é scale 1: a captura do
//     Playwright é 1x, e comparar 2x com 1x é dimensão errada, não diferença de desenho.

import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { loadConfig } from './config'

const PENCIL_BIN =
	process.env.PENCIL_MCP_BIN ??
	'/Applications/Pen.app/Contents/Resources/app.asar.unpacked/out/mcp-server-darwin-arm64'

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

class PencilBridge {
	private proc = Bun.spawn([PENCIL_BIN, '-app', 'desktop', '-agent', 'claudeCode'], {
		stdin: 'pipe',
		stdout: 'pipe',
		stderr: 'pipe',
	})
	private reader = this.proc.stdout.getReader()
	private buffer = ''
	private nextId = 1

	private send(message: object) {
		this.proc.stdin.write(`${JSON.stringify(message)}\n`)
		this.proc.stdin.flush()
	}

	private async response(
		id: number,
	): Promise<{ result?: { content?: { text?: string }[]; isError?: boolean }; error?: { message: string } }> {
		const deadline = Date.now() + 120_000
		for (;;) {
			const nl = this.buffer.indexOf('\n')
			if (nl >= 0) {
				const line = this.buffer.slice(0, nl)
				this.buffer = this.buffer.slice(nl + 1)
				try {
					const msg = JSON.parse(line)
					if (msg.id === id) return msg
				} catch {}
				continue
			}
			if (Date.now() > deadline) throw new Error('Pencil MCP não respondeu em 120s')
			const { value, done } = await this.reader.read()
			if (done) throw new Error('Pencil MCP encerrou — o app Pen está aberto?')
			this.buffer += new TextDecoder().decode(value)
		}
	}

	async start() {
		const id = this.nextId++
		this.send({
			jsonrpc: '2.0',
			id,
			method: 'initialize',
			params: {
				protocolVersion: '2025-06-18',
				capabilities: {},
				clientInfo: { name: 'fidelity', version: '1' },
			},
		})
		await this.response(id)
		this.send({ jsonrpc: '2.0', method: 'notifications/initialized' })
	}

	async execute(filePath: string, input: string): Promise<string> {
		for (let attempt = 1; ; attempt++) {
			await Bun.sleep(attempt === 1 ? 2500 : 3000)
			const id = this.nextId++
			this.send({
				jsonrpc: '2.0',
				id,
				method: 'tools/call',
				params: { name: 'execute', arguments: { filePath, input } },
			})
			const msg = await this.response(id)
			const text = msg.result?.content?.map(c => c.text ?? '').join('\n') ?? ''
			const err = msg.error?.message ?? (msg.result?.isError ? text : '')
			if (!err) return text
			if (attempt < 5 && /wrong \.pen file|connect/i.test(err)) continue
			throw new Error(`Pencil: ${err}${/wrong \.pen file/.test(err) ? ` — abra ${filePath} no app Pen` : ''}`)
		}
	}

	stop() {
		this.proc.kill()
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
	if (cmd === 'export' || cmd === 'html') {
		const bridge = new PencilBridge()
		try {
			await bridge.start()
			if (cmd === 'html') {
				const [id, out] = rest
				if (!id || !out) throw new Error('uso: html <id> <saida.html>')
				mkdirSync(dirname(out), { recursive: true })
				console.log(
					await bridge.execute(
						config.pen,
						`Export([${JSON.stringify(id)}], 'html-tailwind', ${JSON.stringify(out)})`,
					),
				)
				return 0
			}
			const gi = rest.indexOf('--group')
			const ids = gi >= 0 ? (config.groups[rest[gi + 1] ?? '']?.map(s => s.node) ?? []) : rest
			if (ids.length === 0) throw new Error('uso: export <id...> | export --group <nome>')
			mkdirSync(config.targetsDir, { recursive: true })
			// Um por vez: falha de um nó diz qual, em vez de derrubar o lote sem nome.
			for (const id of ids) {
				await bridge.execute(
					config.pen,
					`Export([${JSON.stringify(id)}], 'png', ${JSON.stringify(config.targetsDir)}, {scale: 1})`,
				)
				const out = `${config.targetsDir}/${id}.png`
				console.log(existsSync(out) ? `✓ ${id}` : `✗ ${id} — Export não gravou ${out}`)
			}
			return 0
		} finally {
			bridge.stop()
		}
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
