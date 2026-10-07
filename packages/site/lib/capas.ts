import { COMO_FUNCIONA, type NAVEGACAO } from './conteudo'
import { MIDIA_COLABORADORES } from './corretores'
import { MIDIA_DUVIDAS } from './duvidas'
import { HOME } from './home'

type RotaDaBarra = (typeof NAVEGACAO)[number]['href']

/**
 * A foto que abre cada rota da barra.
 *
 * Ela é `background-image` no CSS, e o prefetch do `Link` traz os dados da rota, não a imagem.
 * Sem aquecer, a foto só começa a baixar quando a rota nova monta: medido em 29/09 (produção,
 * Chrome, cache vazio), ela chegava entre 340 e 440 ms depois do clique, com a página já no meio
 * do deslize de 520 ms, e aparecia de repente no fim.
 */
export const CAPA_DA_ROTA = {
	// a home abre na foto do hero (servida sem otimizar, a mesma URL que se aquece aqui)
	'/': HOME.hero.foto,
	'/como-funciona': COMO_FUNCIONA.midia.abertura,
	'/colaboradores': MIDIA_COLABORADORES,
	'/duvidas': MIDIA_DUVIDAS,
} as const satisfies Record<RotaDaBarra, string>

/** As fotos das outras rotas: a da página atual já está na tela. */
export function capasParaAquecer(rota: string): string[] {
	return Object.entries(CAPA_DA_ROTA).flatMap(([href, url]) => (href === rota ? [] : [url]))
}

export interface AmbienteDoAquecimento {
	/** Quando o navegador estiver livre: a foto não disputa a rede com a página atual. */
	ocioso: (fn: () => void) => void
	carregar: (url: string) => void
	/** O "economia de dados" do sistema: aí a foto espera o clique, como antes. */
	economizarDados: boolean
}

const aquecidas = new Set<string>()

/** Só para os testes: o módulo vive a sessão inteira, e cada teste começa do zero. */
export function esquecerCapasAquecidas(): void {
	aquecidas.clear()
}

function ambienteDoNavegador(): AmbienteDoAquecimento {
	const conexao = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
	return {
		ocioso: fn => (window.requestIdleCallback ? window.requestIdleCallback(fn) : window.setTimeout(fn, 1)),
		carregar: url => {
			const imagem = new Image()
			imagem.src = url
			// decodificada agora, a foto não custa um quadro no meio do deslize
			imagem.decode().catch(() => {})
		},
		economizarDados: Boolean(conexao?.saveData),
	}
}

/** Baixa as fotos das outras rotas, cada uma uma vez só, com o navegador ocioso. */
export function aquecerCapas(rota: string, ambiente: AmbienteDoAquecimento = ambienteDoNavegador()): void {
	if (ambiente.economizarDados) return
	const faltam = capasParaAquecer(rota).filter(url => !aquecidas.has(url))
	if (faltam.length === 0) return
	for (const url of faltam) aquecidas.add(url)
	ambiente.ocioso(() => {
		for (const url of faltam) ambiente.carregar(url)
	})
}
