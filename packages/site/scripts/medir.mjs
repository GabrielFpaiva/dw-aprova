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
 *   --viewport LARGURAxALTURA        padrão 1440x900, dois números positivos
 *   --sem-js                         desliga a execução de scripts da página
 *   --movimento reduce|no-preference padrão no-preference, emulado explicitamente — o Chrome
 *                                     headless assume "reduce" por padrão, então omitir a flag
 *                                     não é "o padrão do navegador"
 *   --porta N                        override manual da porta do DevTools; por padrão é 0 e a
 *                                     porta real é lida do DevToolsActivePort do próprio perfil,
 *                                     para nunca falar com um Chrome de uma execução anterior
 *
 * Cada etapa de rede/protocolo (abertura do WebSocket, carregamento da página, avaliação da
 * sonda) tem um prazo de 30s — estourar aponta qual etapa travou em vez de pendurar o processo.
 * Antes de avaliar a sonda o arnês confere que a navegação não falhou (Page.navigate.errorText)
 * e que `location.href`/`document.readyState` batem com a URL pedida: sem isso, uma home fora
 * do ar imprimiria um JSON plausível sobre uma página que nunca carregou.
 *
 * A sonda é avaliada dentro da página e pode devolver uma promessa. O valor final precisa
 * ser serializável em JSON e sai no stdout.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const PRAZO_MS = 30000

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
		'uso: bun scripts/medir.mjs --url <url> --probe <arquivo.js> [--viewport 1440x900] [--sem-js] [--movimento reduce|no-preference] [--porta N]',
	)
	process.exit(2)
}

const viewportBruto = opcao('viewport', '1440x900')
const partesViewport = viewportBruto.split('x')
const largura = Number(partesViewport[0])
const altura = Number(partesViewport[1])
if (
	partesViewport.length !== 2 ||
	!Number.isFinite(largura) ||
	!Number.isFinite(altura) ||
	largura <= 0 ||
	altura <= 0
) {
	console.error(
		`--viewport inválido: "${viewportBruto}" — use o formato LARGURAxALTURA com dois números positivos, ex.: 1440x900`,
	)
	process.exit(2)
}

const MOVIMENTOS_VALIDOS = ['reduce', 'no-preference']
const movimento = opcao('movimento', 'no-preference')
if (!MOVIMENTOS_VALIDOS.includes(movimento)) {
	console.error(`--movimento inválido: "${movimento}" — use "reduce" ou "no-preference"`)
	process.exit(2)
}

const expressao = readFileSync(sonda, 'utf8')
const portaSolicitada = opcao('porta', '0')
const perfil = mkdtempSync(join(tmpdir(), 'medir-'))

// captura o stderr do Chrome num buffer só para despejar se algo falhar — em execução normal
// fica quieto, mas "Invalid parameters" sem contexto nenhum já escondeu um --viewport ruim antes
let stderrChrome = ''
const chrome = spawn(
	CHROME,
	[
		'--headless=new',
		`--remote-debugging-port=${portaSolicitada}`,
		`--user-data-dir=${perfil}`,
		'--no-first-run',
		'--no-default-browser-check',
		'--disable-gpu',
		'--disable-extensions',
		'about:blank',
	],
	{ stdio: ['ignore', 'ignore', 'pipe'] },
)
chrome.stderr.on('data', chunk => {
	stderrChrome += chunk.toString()
})

let sessao
let alvoId

/**
 * Fecha a aba, mata o Chrome deste processo e só então apaga o perfil — no Windows o Chrome
 * ainda segura handles do diretório por um instante depois de morto, então rmSync precisa
 * de retry. Se mesmo assim falhar, avisa em vez de engolir o erro.
 */
const encerrar = async codigo => {
	if (sessao && alvoId) {
		await sessao.envia('Target.closeTarget', { targetId: alvoId }).catch(() => {})
	}
	if (chrome.exitCode === null && !chrome.killed) chrome.kill()
	if (chrome.exitCode === null) {
		await new Promise(ok => {
			chrome.once('exit', ok)
			// salvaguarda: não travar para sempre se o processo não emitir 'exit'
			setTimeout(ok, 5000)
		})
	}
	let removido = false
	for (let tentativa = 0; tentativa < 5 && !removido; tentativa++) {
		try {
			rmSync(perfil, { recursive: true, force: true })
			removido = true
		} catch {
			await new Promise(ok => setTimeout(ok, 200))
		}
	}
	if (!removido) console.error(`aviso: não foi possível remover o perfil temporário ${perfil}`)
	process.exit(codigo)
}

// sem isso, um Ctrl+C deixa o Chrome vivo e o perfil para trás — exatamente a colisão de porta
// que o remote-debugging-port=0 foi feito para eliminar
process.on('SIGINT', () => encerrar(130))
process.on('SIGTERM', () => encerrar(143))

/** Corre uma promessa contra um prazo, e diz qual etapa travou em vez de pendurar o processo. */
const comPrazo = (promessa, etapa) => {
	let temporizador
	const esgotado = new Promise((_ok, falha) => {
		temporizador = setTimeout(() => falha(new Error(`tempo esgotado (${PRAZO_MS}ms) em: ${etapa}`)), PRAZO_MS)
	})
	return Promise.race([promessa, esgotado]).finally(() => clearTimeout(temporizador))
}

/**
 * O Chrome grava a porta real no perfil assim que abre o DevTools. Ler daqui em vez de confiar
 * numa porta fixa elimina por construção a colisão com um Chrome remanescente de outra execução.
 */
const esperarArquivoPorta = async perfilAtual => {
	const caminho = join(perfilAtual, 'DevToolsActivePort')
	for (let i = 0; i < 100; i++) {
		try {
			const conteudo = readFileSync(caminho, 'utf8')
			const porta = Number(conteudo.split('\n')[0].trim())
			if (Number.isInteger(porta) && porta > 0) return porta
		} catch {}
		await new Promise(ok => setTimeout(ok, 100))
	}
	throw new Error(
		'o Chrome não escreveu DevToolsActivePort a tempo — outro processo pode estar preso na porta',
	)
}

/** O Chrome demora a abrir a porta. Tentar em laço é mais confiável que dormir um tempo fixo. */
const esperarDevtools = async porta => {
	for (let i = 0; i < 100; i++) {
		try {
			const r = await fetch(`http://127.0.0.1:${porta}/json/version`)
			if (r.ok) return await r.json()
		} catch {}
		await new Promise(ok => setTimeout(ok, 100))
	}
	throw new Error('o DevTools não respondeu na porta esperada')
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
				if (msg.error) {
					// msg.error.data carrega o detalhe do CDP — sem ele, "Invalid parameters" não diz nada
					const detalhe = msg.error.data
					falha(new Error(msg.error.message, detalhe ? { cause: detalhe } : undefined))
				} else ok(msg.result)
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
	const portaReal = await esperarArquivoPorta(perfil)
	await esperarDevtools(portaReal)

	// o Chrome exige PUT em /json/new desde a versão 111
	const alvo = await (
		await fetch(`http://127.0.0.1:${portaReal}/json/new?about:blank`, { method: 'PUT' })
	).json()
	alvoId = alvo.id

	const ws = new WebSocket(alvo.webSocketDebuggerUrl)
	await comPrazo(
		new Promise((ok, falha) => {
			ws.addEventListener('open', () => ok())
			// o listener de erro do WebSocket entrega um Event, não um Error — sem isso o catch final imprime "undefined"
			ws.addEventListener('error', evento =>
				falha(new Error(`falha ao abrir o WebSocket com o Chrome: ${evento.message ?? evento.type}`)),
			)
		}),
		'abertura do WebSocket com o Chrome',
	)
	sessao = new Sessao(ws)

	await sessao.envia('Page.enable')
	// setDeviceMetricsOverride dá o viewport exato; --window-size erra por causa da moldura
	await sessao.envia('Emulation.setDeviceMetricsOverride', {
		width: largura,
		height: altura,
		deviceScaleFactor: 1,
		mobile: false,
	})
	if (marcada('sem-js')) await sessao.envia('Emulation.setScriptExecutionDisabled', { value: true })
	// sempre explícito: o Chrome headless assume "reduce" por padrão, e omitir isso mediria
	// o ramo de movimento reduzido em toda página que nenhum usuário comum vê
	await sessao.envia('Emulation.setEmulatedMedia', {
		features: [{ name: 'prefers-reduced-motion', value: movimento }],
	})

	const carregou = sessao.espera('Page.loadEventFired')
	const resultadoNavegacao = await sessao.envia('Page.navigate', { url })
	// Page.navigate devolve o erro no resultado, não como falha de protocolo — sem checar isso,
	// um servidor fora do ar "prova" com sucesso o layout de uma página que nunca carregou
	if (resultadoNavegacao.errorText) {
		throw new Error(`navegação falhou: ${resultadoNavegacao.errorText} (url: ${url})`)
	}
	await comPrazo(carregou, `carregamento da página (Page.loadEventFired) — ${url}`)

	// confere que carregou a URL pedida e que terminou de carregar, antes de rodar a sonda
	const verificacao = await sessao.envia('Runtime.evaluate', {
		expression: '({ href: location.href, readyState: document.readyState })',
		returnByValue: true,
	})
	if (verificacao.exceptionDetails) {
		throw new Error(verificacao.exceptionDetails.exception?.description ?? verificacao.exceptionDetails.text)
	}
	const { href, readyState } = verificacao.result.value
	if (readyState !== 'complete') {
		throw new Error(`a página não terminou de carregar — readyState: "${readyState}" (url: ${url})`)
	}
	const urlEsperada = new URL(url).toString()
	if (href !== urlEsperada) {
		throw new Error(`a página carregada não é a esperada — pedido: ${urlEsperada}, carregado: ${href}`)
	}

	const r = await comPrazo(
		sessao.envia('Runtime.evaluate', {
			expression: expressao,
			returnByValue: true,
			awaitPromise: true,
		}),
		'avaliação da sonda (Runtime.evaluate)',
	)
	if (r.exceptionDetails) {
		console.error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
		await encerrar(1)
	} else {
		console.log(JSON.stringify(r.result.value, null, 2))
		await encerrar(0)
	}
} catch (erro) {
	console.error(erro.stack ?? erro.message ?? String(erro))
	if (erro.cause) console.error('causa:', JSON.stringify(erro.cause))
	if (stderrChrome.trim()) console.error(`stderr do chrome:\n${stderrChrome}`)
	await encerrar(1)
}
