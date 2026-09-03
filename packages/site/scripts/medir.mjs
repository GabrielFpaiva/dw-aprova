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
 * Antes de avaliar a sonda o arnês confere, nessa ordem: que a navegação não falhou
 * (Page.navigate.errorText), que o documento principal respondeu 2xx/3xx (Network.responseReceived
 * — sem isso uma rota 404 carrega "com sucesso" e mede um layout que não existe) e que
 * `location.href`/`document.readyState` batem com a URL pedida. Um redirect real (detectado via
 * Network.requestWillBeSent com redirectResponse) é aceito e registrado como `redirecionadoDe`
 * no resultado — mas só esse caso; qualquer outra divergência de URL ainda é erro, porque é
 * exatamente o sinal que pega uma home fora do ar ou um about:blank.
 *
 * Antes de avaliar a sonda o arnês também espera a página assentar: document.fonts.ready, dois
 * requestAnimationFrame e um atraso fixo adicional (ver ATRASO_ASSENTAMENTO_MS) — hidratação do
 * React, o primeiro callback de IntersectionObserver e um useEffect que muda estado não estão
 * amarrados a load nem a frame nenhum. Essa decisão mora aqui, no arnês, porque toda sonda futura
 * a herda — não é responsabilidade de cada sonda individual redescobrir isso.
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
// margem sobre os 150ms medidos como pior caso conhecido de mudança de layout pós-load
// (hidratação, IntersectionObserver, useEffect) — ver o comentário de cabeçalho
const ATRASO_ASSENTAMENTO_MS = 300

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
		// sem isso o Chrome sobe um crashpad_handler.exe separado que sobrevive ao chrome.kill()
		// e segura o perfil temporário travado — a causa real por trás do rmSync falhando
		'--disable-crash-reporter',
		'--disable-breakpad',
		'about:blank',
	],
	{ stdio: ['ignore', 'ignore', 'pipe'] },
)
chrome.stderr.on('data', chunk => {
	stderrChrome += chunk.toString()
})

let sessao
let alvoId
let encerrando = false

/**
 * Fecha a aba, mata o Chrome deste processo e só então apaga o perfil — no Windows o Chrome
 * ainda segura handles do diretório por um instante depois de morto, então rmSync precisa
 * de retry. Se mesmo assim falhar, avisa em vez de engolir o erro.
 *
 * Não é reentrante por acidente: o catch final e um SIGINT podem chamar isso ao mesmo tempo,
 * e dois rmSync/process.exit concorrentes é exatamente o tipo de corrida que essa função existe
 * para evitar em outro lugar.
 */
const encerrar = async codigo => {
	if (encerrando) return
	encerrando = true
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
	for (let tentativa = 0; tentativa < 15 && !removido; tentativa++) {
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
			const linhas = conteudo.split('\n')
			const porta = Number(linhas[0]?.trim())
			// a segunda linha (caminho da aba) só existe depois que o Chrome termina de escrever o
			// arquivo — sem essa checagem uma leitura no meio da escrita passaria uma porta truncada
			// mas numericamente válida
			if (Number.isInteger(porta) && porta > 0 && linhas[1]?.trim()) return porta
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
	/** Ouvinte que não se desliga sozinho — devolve uma função para parar de escutar. */
	on(evento, retorno) {
		const ouvinte = msg => {
			if (msg.method === evento) retorno(msg.params)
		}
		this.ouvintes.push(ouvinte)
		return () => {
			this.ouvintes = this.ouvintes.filter(x => x !== ouvinte)
		}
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
	await sessao.envia('Network.enable')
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

	// os ouvintes de rede precisam estar registrados antes de mandar Page.navigate — senão a
	// resposta do documento principal pode chegar (e se perder) antes de sabermos o frameId dela
	const respostasDocumento = []
	let notificarResposta = () => {}
	const pararColetaResposta = sessao.on('Network.responseReceived', params => {
		if (params.type !== 'Document') return
		respostasDocumento.push(params)
		notificarResposta()
	})
	const redirecionamentosDocumento = []
	const pararColetaRedirect = sessao.on('Network.requestWillBeSent', params => {
		if (params.type === 'Document' && params.redirectResponse) redirecionamentosDocumento.push(params)
	})

	const carregou = sessao.espera('Page.loadEventFired')
	const resultadoNavegacao = await sessao.envia('Page.navigate', { url })
	// Page.navigate devolve o erro no resultado, não como falha de protocolo — sem checar isso,
	// um servidor fora do ar "prova" com sucesso o layout de uma página que nunca carregou
	if (resultadoNavegacao.errorText) {
		pararColetaResposta()
		pararColetaRedirect()
		throw new Error(`navegação falhou: ${resultadoNavegacao.errorText} (url: ${url})`)
	}

	const frameId = resultadoNavegacao.frameId
	const encontrarRespostaPrincipal = () => respostasDocumento.find(p => p.frameId === frameId)
	// Page.navigate "ter sucesso" só significa que o navegador aceitou navegar — uma rota 404
	// navega com sucesso e carrega igual. Só o status HTTP do documento principal diz se a
	// página que existe do outro lado é a que a rota deveria servir
	const respostaPrincipal = await comPrazo(
		new Promise(ok => {
			const existente = encontrarRespostaPrincipal()
			if (existente) return ok(existente)
			notificarResposta = () => {
				const achada = encontrarRespostaPrincipal()
				if (achada) ok(achada)
			}
		}),
		'resposta HTTP do documento principal (Network.responseReceived)',
	)
	pararColetaResposta()

	const status = respostaPrincipal.response.status
	// aceitamos 2xx e 3xx: um redirect legítimo (barra final, canonicalização) não é uma medição
	// inválida — só uma rota que não existe ou que quebrou no servidor é
	if (status < 200 || status >= 400) {
		pararColetaRedirect()
		throw new Error(`a rota respondeu com status ${status} (url: ${url})`)
	}
	const houveRedirecionamento = redirecionamentosDocumento.some(p => p.frameId === frameId)
	pararColetaRedirect()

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
	let redirecionadoDe
	if (href !== urlEsperada) {
		// só aceitamos a divergência quando a própria rede confirmou um redirect HTTP real — daí
		// pra frente qualquer outra divergência de URL continua sendo erro, porque é exatamente o
		// sinal que pega uma página que foi parar em about:blank ou noutro lugar qualquer
		if (!houveRedirecionamento) {
			throw new Error(`a página carregada não é a esperada — pedido: ${urlEsperada}, carregado: ${href}`)
		}
		redirecionadoDe = urlEsperada
		console.error(`aviso: redirecionado — pedido: ${urlEsperada}, medido: ${href}`)
	}

	// o assentamento é do arnês, não da sonda, porque toda sonda futura herda a decisão — ver o
	// comentário de cabeçalho para o raciocínio e ATRASO_ASSENTAMENTO_MS para o número. Com
	// --sem-js não há o que assentar: setTimeout/requestAnimationFrame nunca disparam quando o
	// script da página está desligado, então esperar por eles aqui só pendura o processo até o
	// prazo estourar — sem hidratação nem efeito nenhum rodando, o primeiro paint já é o final
	if (!marcada('sem-js')) {
		await comPrazo(
			sessao.envia('Runtime.evaluate', {
				expression: `Promise.all([
					document.fonts.ready,
					new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))),
					new Promise(ok => setTimeout(ok, ${ATRASO_ASSENTAMENTO_MS})),
				])`,
				returnByValue: true,
				awaitPromise: true,
			}),
			'assentamento pós-carregamento (fontes, frames e atraso fixo)',
		)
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
		let valor = r.result.value
		if (redirecionadoDe && valor && typeof valor === 'object' && !Array.isArray(valor)) {
			valor = { redirecionadoDe, ...valor }
		}
		console.log(JSON.stringify(valor, null, 2))
		await encerrar(0)
	}
} catch (erro) {
	console.error(erro.stack ?? erro.message ?? String(erro))
	if (erro.cause) console.error('causa:', JSON.stringify(erro.cause))
	if (stderrChrome.trim()) console.error(`stderr do chrome:\n${stderrChrome}`)
	await encerrar(1)
}
