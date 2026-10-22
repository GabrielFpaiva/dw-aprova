import { getImageProps } from 'next/image'
import { COMO_FUNCIONA, type NAVEGACAO } from './conteudo'
import { MIDIA_COLABORADORES } from './corretores'
import { MIDIA_DUVIDAS } from './duvidas'
import { HOME } from './home'

type RotaDaBarra = (typeof NAVEGACAO)[number]['href']

/**
 * A foto que abre cada rota da barra.
 *
 * O prefetch do `Link` traz os dados da rota, não a imagem. Sem aquecer, a foto só começa a baixar
 * quando a rota nova monta: medido em 29/09 (produção, Chrome, cache vazio), ela chegava entre 340
 * e 440 ms depois do clique, com a página já no meio do deslize de 520 ms, e aparecia de repente
 * no fim. Por isso a barra aquece as das outras rotas (`aquecerCapas`): o mesmo `srcSet` e o mesmo
 * `sizes` que a capa vai pedir ao otimizador (`capaDaRota`), depois do `load` da página e só fora
 * de economia de dados e de conexão lenta (medido em 22/10: aquecer as fotos cruas na janela do
 * LCP pesava ~1 MB na home do celular).
 */
export const CAPA_DA_ROTA = {
	'/': HOME.hero.foto,
	'/como-funciona': COMO_FUNCIONA.midia.abertura,
	'/colaboradores': MIDIA_COLABORADORES,
	'/duvidas': MIDIA_DUVIDAS,
} as const satisfies Record<RotaDaBarra, string>

/** A capa ocupa a largura da tela: as capas internas e o aquecimento delas leem daqui. */
export const TAMANHOS_DA_CAPA = '100vw'

/**
 * O hero também cobre a tela, mas no celular de densidade 3 o `100vw` escolhia o candidato de 1200 w
 * (390 × 3 = 1170), 195,8 KB que dividiam 1,6 Mbps com o resto da home: o LCP medido em 22/10 foi
 * ~3 420 ms, contra a meta de 2 500. Com 67vw ali, o navegador pede o de 828 w (261 × 3 = 784),
 * densidade efetiva de ~2, sob o véu navy. Densidade 2 (780 → 828 w) e desktop (100vw) não mudam;
 * o navegador que não entender o `resolution` cai no `100vw`. O `quality` menor ficou de fora: o
 * Next 16 só aceita os `images.qualities` do config (padrão `[75]`), e cada valor novo é mais uma
 * variante na cota da Vercel.
 */
export const TAMANHOS_DO_HERO = '(max-width: 819px) and (min-resolution: 2.5dppx) 67vw, 100vw'

export interface CapaOtimizada {
	src: string
	srcSet: string
	sizes: string
}

/**
 * O que a capa da rota pede ao otimizador, pelo `getImageProps` (o mesmo cálculo do `next/image`
 * `fill` com o `sizes` que a capa desenha: o do hero na home, o de tela cheia nas internas). Nunca a
 * URL `/_next/image` montada à mão: no Storybook o loader é outro.
 */
export function capaDaRota(rota: RotaDaBarra): CapaOtimizada {
	const sizes = rota === '/' ? TAMANHOS_DO_HERO : TAMANHOS_DA_CAPA
	const { props } = getImageProps({ src: CAPA_DA_ROTA[rota], alt: '', fill: true, sizes })
	return { src: props.src, srcSet: props.srcSet ?? '', sizes: props.sizes ?? sizes }
}

/** As capas das outras rotas: a da página atual já está na tela. */
export function capasParaAquecer(rota: string): CapaOtimizada[] {
	return (Object.keys(CAPA_DA_ROTA) as RotaDaBarra[]).flatMap(href =>
		href === rota ? [] : [capaDaRota(href)],
	)
}

/** O `navigator.connection`, que o Safari e o Firefox não têm. */
export interface Conexao {
	saveData?: boolean
	effectiveType?: string
}

export interface AmbienteDoAquecimento {
	/** `undefined` sem a API: aí aquece, porque não há sinal de rede lenta. */
	conexao: Conexao | undefined
	readyState: DocumentReadyState
	/** Roda `fn` no `load` da página; devolve o cancelamento. */
	aoCarregar: (fn: () => void) => () => void
	/** Quando o navegador estiver livre: a foto não disputa a rede com a página atual. */
	ocioso: (fn: () => void) => () => void
	carregar: (capa: CapaOtimizada) => void
}

const CONEXOES_LENTAS = new Set(['slow-2g', '2g', '3g'])

/** Economia de dados ou conexão lenta: aí a foto espera o clique, como antes de 29/09. */
export function conexaoPermiteAquecer(conexao: Conexao | undefined): boolean {
	if (!conexao) return true
	if (conexao.saveData) return false
	return !CONEXOES_LENTAS.has(conexao.effectiveType ?? '')
}

const aquecidas = new Set<string>()

/** Só para os testes: o módulo vive a sessão inteira, e cada teste começa do zero. */
export function esquecerCapasAquecidas(): void {
	aquecidas.clear()
}

function ambienteDoNavegador(): AmbienteDoAquecimento {
	const conexao = (navigator as Navigator & { connection?: Conexao }).connection
	return {
		conexao: conexao ? { saveData: conexao.saveData, effectiveType: conexao.effectiveType } : undefined,
		readyState: document.readyState,
		aoCarregar: fn => {
			window.addEventListener('load', fn, { once: true })
			return () => window.removeEventListener('load', fn)
		},
		ocioso: fn => {
			if (window.requestIdleCallback) {
				const id = window.requestIdleCallback(fn)
				return () => window.cancelIdleCallback(id)
			}
			const id = window.setTimeout(fn, 1)
			return () => window.clearTimeout(id)
		},
		carregar: ({ src, srcSet, sizes }) => {
			const imagem = new Image()
			// o `sizes` antes do `srcset`: quem escolhe o candidato é o navegador, como na capa
			imagem.sizes = sizes
			if (srcSet) imagem.srcset = srcSet
			else imagem.src = src
			// decodificada agora, a foto não custa um quadro no meio do deslize
			imagem.decode().catch(() => {})
		},
	}
}

/**
 * Aquece as capas das outras rotas, cada uma uma vez só: depois do `load` (ou direto, se a página
 * já carregou, como na navegação pelo cliente) e com o navegador ocioso. A capa só conta como
 * aquecida quando o pedido sai. Devolve o cancelamento, para a troca de rota antes do `load` não
 * deixar nada pendurado.
 */
export function aquecerCapas(
	rota: string,
	ambiente: AmbienteDoAquecimento = ambienteDoNavegador(),
): () => void {
	const nada = () => {}
	if (!conexaoPermiteAquecer(ambiente.conexao)) return nada
	if (capasParaAquecer(rota).every(capa => aquecidas.has(capa.src))) return nada
	let cancelarOcioso = nada
	const agendar = () => {
		cancelarOcioso = ambiente.ocioso(() => {
			for (const capa of capasParaAquecer(rota)) {
				if (aquecidas.has(capa.src)) continue
				aquecidas.add(capa.src)
				ambiente.carregar(capa)
			}
		})
	}
	let cancelarCarga = nada
	if (ambiente.readyState === 'complete') agendar()
	else cancelarCarga = ambiente.aoCarregar(agendar)
	return () => {
		cancelarCarga()
		cancelarOcioso()
	}
}
