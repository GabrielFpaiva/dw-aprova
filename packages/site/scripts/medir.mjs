/**
 * Medição de layout em Chrome headless, via DevTools Protocol.
 *
 * Existe porque leitura de código já deu positivo três vezes neste projeto com o
 * comportamento quebrado — ver "Método de verificação" na spec da landing. Só o navegador
 * responde se a página rola, se o alvo tem 48px e se o conteúdo aparece sem JavaScript.
 *
 * Uso:
 *   bun scripts/medir.mjs --url http://localhost:3000/duvidas \
 *     --probe scripts/probes/rolagem.js --viewport 1440x900
 *
 * Opções:
 *   --viewport LARGURAxALTURA        padrão 1440x900
 *   --sem-js                         desliga a execução de scripts da página
 *   --movimento reduce|no-preference emula prefers-reduced-motion
 *   --porta N                        porta do DevTools, padrão 9333
 *
 * A sonda é avaliada dentro da página e pode devolver uma promessa. O valor final precisa
 * ser serializável em JSON e sai no stdout.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const args = process.argv.slice(2)
const opcao = (nome, padrao) => {
	const i = args.indexOf(`--${nome}`)
	return i === -1 ? padrao : args[i + 1]
}
const marcada = nome => args.includes(`--${nome}`)

const url = opcao('url')
const sonda = opcao('probe')
if (!url || !sonda) {
	console.error(
		'uso: bun scripts/medir.mjs --url <url> --probe <arquivo.js> [--viewport 1440x900] [--sem-js] [--movimento reduce]',
	)
	process.exit(2)
}

const [largura, altura] = opcao('viewport', '1440x900').split('x').map(Number)
const expressao = readFileSync(sonda, 'utf8')
const porta = Number(opcao('porta', '9333'))
const perfil = mkdtempSync(join(tmpdir(), 'medir-'))

const chrome = spawn(
	CHROME,
	[
		'--headless=new',
		`--remote-debugging-port=${porta}`,
		`--user-data-dir=${perfil}`,
		'--no-first-run',
		'--no-default-browser-check',
		'--disable-gpu',
		'--disable-extensions',
		'about:blank',
	],
	{ stdio: 'ignore' },
)

const encerrar = codigo => {
	chrome.kill()
	try {
		rmSync(perfil, { recursive: true, force: true })
	} catch {}
	process.exit(codigo)
}

/** O Chrome demora a abrir a porta. Tentar em laço é mais confiável que dormir um tempo fixo. */
const esperarDevtools = async () => {
	for (let i = 0; i < 100; i++) {
		try {
			const r = await fetch(`http://127.0.0.1:${porta}/json/version`)
			if (r.ok) return await r.json()
		} catch {}
		await new Promise(ok => setTimeout(ok, 100))
	}
	throw new Error('o DevTools não abriu a porta')
}

/** Sessão CDP mínima: correlaciona respostas por id e deixa esperar um evento. */
class Sessao {
	constructor(ws) {
		this.ws = ws
		this.id = 0
		this.pendentes = new Map()
		this.ouvintes = []
		ws.addEventListener('message', evento => {
			const msg = JSON.parse(evento.data)
			if (msg.id && this.pendentes.has(msg.id)) {
				const { ok, falha } = this.pendentes.get(msg.id)
				this.pendentes.delete(msg.id)
				if (msg.error) falha(new Error(msg.error.message))
				else ok(msg.result)
			} else if (msg.method) {
				for (const ouvinte of this.ouvintes) ouvinte(msg)
			}
		})
	}
	envia(metodo, params = {}) {
		const id = ++this.id
		return new Promise((ok, falha) => {
			this.pendentes.set(id, { ok, falha })
			this.ws.send(JSON.stringify({ id, method: metodo, params }))
		})
	}
	espera(evento) {
		return new Promise(ok => {
			const ouvinte = msg => {
				if (msg.method !== evento) return
				this.ouvintes = this.ouvintes.filter(x => x !== ouvinte)
				ok(msg.params)
			}
			this.ouvintes.push(ouvinte)
		})
	}
}

try {
	await esperarDevtools()

	// o Chrome exige PUT em /json/new desde a versão 111
	const alvo = await (await fetch(`http://127.0.0.1:${porta}/json/new?about:blank`, { method: 'PUT' })).json()

	const ws = new WebSocket(alvo.webSocketDebuggerUrl)
	await new Promise((ok, falha) => {
		ws.addEventListener('open', ok)
		ws.addEventListener('error', falha)
	})
	const sessao = new Sessao(ws)

	await sessao.envia('Page.enable')
	// setDeviceMetricsOverride dá o viewport exato; --window-size erra por causa da moldura
	await sessao.envia('Emulation.setDeviceMetricsOverride', {
		width: largura,
		height: altura,
		deviceScaleFactor: 1,
		mobile: false,
	})
	if (marcada('sem-js')) await sessao.envia('Emulation.setScriptExecutionDisabled', { value: true })
	const movimento = opcao('movimento')
	if (movimento) {
		await sessao.envia('Emulation.setEmulatedMedia', {
			features: [{ name: 'prefers-reduced-motion', value: movimento }],
		})
	}

	const carregou = sessao.espera('Page.loadEventFired')
	await sessao.envia('Page.navigate', { url })
	await carregou

	const r = await sessao.envia('Runtime.evaluate', {
		expression: expressao,
		returnByValue: true,
		awaitPromise: true,
	})
	if (r.exceptionDetails) {
		console.error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
		encerrar(1)
	}
	console.log(JSON.stringify(r.result.value, null, 2))
	encerrar(0)
} catch (erro) {
	console.error(erro.message)
	encerrar(1)
}
