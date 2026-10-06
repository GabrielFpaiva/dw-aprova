import { type Sentido, sentidoEntre } from './transicao'

/**
 * A página que sai.
 *
 * O React troca a árvore da rota no mesmo quadro em que a nova pinta, e a velha some ali: não
 * há o que animar. A `ViewTransition` guardaria a velha, mas segura a tela de 170 a 300 ms
 * antes de mexer (medido em 29/09, ver `TrocaDeRota.tsx`). Então a velha é guardada à mão: no
 * clique, uma cópia do DOM dela vai para uma camada fixa por cima, idêntica, e ninguém vê a
 * troca. Quando a rota nova monta, a cópia desliza para o lado oposto enquanto a nova entra
 * pelo lado do item clicado, e some no fim.
 *
 * A cópia só nasce no clique da barra, com sentido e com movimento. Voltar do navegador,
 * link para fora da barra e movimento reduzido ficam no esmaecer da rota nova, sem cópia.
 *
 * A barra não viaja: a da cópia vai para uma camada própria, parada no lugar, e a da rota nova
 * fica escondida até a troca acabar. É nessa barra parada que o sublinhado verde desliza do
 * item de onde se saiu até o clicado.
 */

type Saida = {
	camada: HTMLElement
	barra: HTMLElement | null
	sentido: Sentido
	desistir: number
}

let atual: Saida | null = null

/** Se a rota nova não montar (erro, navegação cancelada), a cópia não pode ficar por cima. */
const DESISTIR_SEM_ROTA_MS = 10_000
/** Rede de segurança se o `animationend` não vier (aba em segundo plano). */
const DESISTIR_NA_TROCA_MS = 1_500

function semMovimento(): boolean {
	const html = document.documentElement
	if (html.classList.contains('forca-motion')) return false
	return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** O vídeo copiado recomeçaria do zero (ou do pôster): vira o quadro em que estava. */
function congelarVideos(original: HTMLElement, copia: HTMLElement) {
	const videos = original.querySelectorAll('video')
	copia.querySelectorAll('video').forEach((video, i) => {
		const fonte = videos[i]
		if (!fonte || fonte.readyState < 2 || !fonte.videoWidth) return
		const quadro = document.createElement('canvas')
		quadro.width = fonte.videoWidth
		quadro.height = fonte.videoHeight
		quadro.className = video.className
		try {
			quadro.getContext('2d')?.drawImage(fonte, 0, 0)
			video.replaceWith(quadro)
		} catch {
			// sem acesso ao quadro, fica o pôster da cópia
		}
	})
}

/** Tira a barra da cópia e a põe numa camada parada, no mesmo lugar em que está na tela. */
function separarBarra(original: HTMLElement, copia: HTMLElement, de: string, para: string) {
	const barraReal = original.querySelector<HTMLElement>('.barra')
	const barra = copia.querySelector<HTMLElement>('.barra')
	if (!barraReal || !barra) return null
	const caixa = barraReal.getBoundingClientRect()

	const camada = document.createElement('div')
	camada.className = 'rota-saindo-barra'
	camada.setAttribute('aria-hidden', 'true')
	camada.inert = true
	Object.assign(camada.style, { top: `${caixa.top}px`, left: `${caixa.left}px`, width: `${caixa.width}px` })
	camada.append(barra)
	document.body.append(camada)

	const links = barra.querySelectorAll<HTMLAnchorElement>('nav a')
	const daqui = [...links].find(a => a.getAttribute('href') === de)
	const ate = [...links].find(a => a.getAttribute('href') === para)
	if (!daqui || !ate) return camada

	// o sublinhado sai de onde estava (medido antes de trocar o peso da fonte, que mexe na fila)
	const nav = barra.querySelector<HTMLElement>('nav')
	if (!nav) return camada
	const medir = (a: HTMLElement) => {
		const r = a.getBoundingClientRect()
		const n = nav.getBoundingClientRect()
		return { x: r.left - n.left, largura: r.width }
	}
	const inicio = medir(daqui)
	daqui.removeAttribute('aria-current')
	ate.setAttribute('aria-current', 'page')
	const fim = medir(ate)

	const risco = document.createElement('span')
	risco.className = 'barra-sublinhado'
	risco.style.setProperty('--de-x', `${inicio.x}px`)
	risco.style.setProperty('--de-largura', `${inicio.largura}px`)
	risco.style.setProperty('--ate-x', `${fim.x}px`)
	risco.style.setProperty('--ate-largura', `${fim.largura}px`)
	nav.append(risco)
	return camada
}

/** Descarta a cópia, onde quer que a troca esteja. Clicar de novo no meio começa uma nova. */
export function descartarSaida(): void {
	if (!atual) return
	window.clearTimeout(atual.desistir)
	atual.camada.remove()
	atual.barra?.remove()
	delete document.documentElement.dataset.trocandoRota
	atual = null
}

/**
 * No clique da barra, antes de o `Link` navegar: guarda a página atual numa cópia parada por
 * cima dela. Não mexe em nada que se veja: a cópia é idêntica e está no mesmo lugar.
 */
export function prepararSaida(de: string, para: string): void {
	descartarSaida()
	const sentido = sentidoEntre(de, para)
	if (!sentido || semMovimento()) return
	const original = document.querySelector<HTMLElement>('.troca-rota')
	if (!original) return

	const copia = original.cloneNode(true) as HTMLElement
	copia.className = 'rota-copia'
	delete copia.dataset.entrada
	// O `cloneNode` não leva a rolagem (uma área rolada por dentro voltaria ao começo), e ela só
	// se escreve com a cópia no documento. O par é pela ordem dos nós, então sai antes de qualquer
	// mudança na árvore da cópia: o vídeo virar quadro leva junto os `<source>`, e a barra sai dela.
	const rolados = [...original.querySelectorAll('*')].flatMap((el, i) =>
		el.scrollLeft || el.scrollTop ? [{ i, x: el.scrollLeft, y: el.scrollTop }] : [],
	)
	const nos = [...copia.querySelectorAll('*')]
	congelarVideos(original, copia)
	Object.assign(copia.style, {
		top: `${-window.scrollY}px`,
		width: `${original.offsetWidth}px`,
		height: `${original.offsetHeight}px`,
	})
	const barra = separarBarra(original, copia, de, para)

	const camada = document.createElement('div')
	camada.className = 'rota-saindo'
	camada.setAttribute('aria-hidden', 'true')
	camada.inert = true
	camada.append(copia)
	document.body.prepend(camada)
	for (const { i, x, y } of rolados) {
		nos[i].scrollLeft = x
		nos[i].scrollTop = y
	}

	atual = { camada, barra, sentido, desistir: window.setTimeout(descartarSaida, DESISTIR_SEM_ROTA_MS) }
}

/**
 * A rota nova montou (antes da primeira pintura dela): a cópia começa a sair no mesmo quadro em
 * que a nova começa a entrar, e as duas andam juntas.
 */
export function iniciarSaida(): void {
	if (!atual) return
	const saida = atual
	window.clearTimeout(saida.desistir)
	saida.camada.dataset.saindo = saida.sentido
	saida.barra?.setAttribute('data-saindo', '')
	document.documentElement.dataset.trocandoRota = saida.sentido
	const copia = saida.camada.firstElementChild
	copia?.addEventListener(
		'animationend',
		e => {
			if (e.target === copia && atual === saida) descartarSaida()
		},
		{ once: false },
	)
	saida.desistir = window.setTimeout(() => {
		if (atual === saida) descartarSaida()
	}, DESISTIR_NA_TROCA_MS)
}
