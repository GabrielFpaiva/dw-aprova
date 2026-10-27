import { getImageProps } from 'next/image'
import { COMO_FUNCIONA, type NAVEGACAO } from './conteudo'
import { MIDIA_COLABORADORES } from './corretores'
import { MIDIA_DUVIDAS } from './duvidas'
import { HOME } from './home'

type RotaDaBarra = (typeof NAVEGACAO)[number]['href']

/** Largura e altura, em px do arquivo, de cada foto de capa: o `sizes` depende da proporção dela
 * (`tamanhosDaFoto`). O `capas.test.ts` confere com o arquivo; foto nova entra aqui. */
export const DIMENSOES_DAS_FOTOS = {
	'/empreendimentos/hero-piscina-e-blocos.jpg': { largura: 2880, altura: 3840 },
	'/empreendimentos/capa-pergolado-e-fachada.jpg': { largura: 1440, altura: 1920 },
	'/empreendimentos/como-funciona-abertura.jpg': { largura: 1080, altura: 1440 },
	'/empreendimentos/duvidas-piscina-e-espreguicadeiras.jpg': { largura: 1440, altura: 1015 },
	'/empreendimentos/colaboradores-redario.jpg': { largura: 1440, altura: 1919 },
} as const

export type FotoDaCapa = keyof typeof DIMENSOES_DAS_FOTOS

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
} as const satisfies Record<RotaDaBarra, FotoDaCapa>

/** A largura da tela: o padrão da `FotoDeCapa`. As capas em caixa retrato passam o seu
 * (`tamanhosDaFoto`), porque nelas a foto é desenhada mais larga que a tela. */
export const TAMANHOS_DA_CAPA = '100vw'

/**
 * Onde a foto fica e a maior escala que ela chega a ter na tela:
 * - `hero`: `.lp-hero`, `100svh` de altura (piso 600 px), largura da tela; o `mv-zoom` da abertura
 *   começa em 1,15; o `fotoEscala` do rolar vai a 1,12 em outro momento (só se somariam rolando
 *   durante os 1,6 s da abertura, e aí o quadro passa de 1,15 por instantes).
 * - `capa`: `.lp-capa` das rotas internas, `min(100svh, 700px)` abaixo de 820 px (piso 560 px) e
 *   `100svh` acima; o mesmo `mv-zoom` de 1,15.
 * - `contato`: `.story-hero` do /contato, `100dvh` de piso; o ken burns termina em 1,1 e fica lá.
 */
export type CaixaDaFoto = 'hero' | 'capa' | 'contato'

const AMPLIACAO: Record<CaixaDaFoto, number> = { hero: 1.15, capa: 1.15, contato: 1.1 }

/**
 * F-8 (decisão interina do consultor, contestável pelo P.O.; pendência `106-landing-meta-celular`):
 * com a foto inteira (1920 w, 279,3 KB) a home do celular foi a 3,9 s de LCP, contra a meta de 2,5.
 * Até a pendência fechar, o hero abaixo de 820 px pede no máximo o 828 w, mais borrado que a crua
 * (102 KB da foto de 1440; 93 KB da ampliada de 27/10, medido no otimizador local em WebP). Um px só não dá o 828 w em toda densidade (276 px dá 828 a 3x e 750 a 2,625x), então vai
 * por faixa: 276 px de 2,7x para cima (3x → 828; 2,75x → 759 → 828), 315 px de 2,4x a 2,7x (2,625x →
 * 827 → 828; 2,5x → 788 → 828) e 414 px abaixo (2x → 828). Densidade 3,5x pede o 1080 w. O navegador
 * que não ler o `resolution` cai no 414 px em toda densidade: a 3x, 414 × 3 = 1242 → o 1920 w, sem
 * o teto (363 KB da foto ampliada). Acima de 819 px nada muda: no desktop retina, desde 27/10, o
 * hero pede o 2560 w (544 KB, contra os 279 KB do 1920 w da foto de 1440).
 */
const TETO_DO_HERO_NO_CELULAR =
	'(max-width: 819px) and (min-resolution: 2.7dppx) 276px, (max-width: 819px) and (min-resolution: 2.4dppx) 315px, (max-width: 819px) 414px'

/**
 * O `sizes` de uma foto de fundo (`fill` + `object-fit: cover`): a largura em que ela é desenhada,
 * vezes a maior ampliação. Numa caixa mais estreita que a foto (o celular em pé), a foto é desenhada
 * com a altura da caixa × a proporção dela, mais larga que a tela: o `100vw` de antes pedia um
 * candidato para 390 px e o espalhava por 633 px (hero, iPhone 390×844) ou 993 px (/duvidas), e a
 * foto ficava mais borrada que a crua. Onde a caixa é mais larga que a foto, a foto ocupa a largura
 * da tela: `100vw`.
 *
 * Só condição de mídia e `calc` com `vh`, que todo navegador lê (o `max()` no `sizes` passa no
 * WebKit e no Chromium de hoje, mas o navegador que não o entende cairia no `100vw`). O `vh` é a
 * altura maior da tela, nunca menor que o `svh` da caixa: erra para o lado da foto mais nítida, e
 * é o mesmo na capa e no `new Image()` do aquecimento. Os pisos de altura (600 px no hero, 560 px
 * nas capas) ficam de fora: só pesam em tela mais baixa que eles, e aí o `sizes` pede um pouco menos.
 *
 * Com fotos de 1440 px, no celular de densidade 2 ou mais isto pede a foto inteira (o 1920 w ou o
 * 2560 w do `next.config.ts` entregam a crua: o otimizador não amplia). A exceção é o hero, de
 * 2880 px, que no celular fica no teto da F-8 (`TETO_DO_HERO_NO_CELULAR`).
 */
export function tamanhosDaFoto(foto: FotoDaCapa, caixa: CaixaDaFoto): string {
	const { largura, altura } = DIMENSOES_DAS_FOTOS[foto]
	const ampliacao = AMPLIACAO[caixa]
	const retrato = `(max-aspect-ratio: ${largura}/${altura}) calc(100vh * ${largura} / ${altura} * ${ampliacao})`
	if (caixa === 'hero') return `${TETO_DO_HERO_NO_CELULAR}, ${retrato}, 100vw`
	if (caixa !== 'capa') return `${retrato}, 100vw`
	// abaixo de 820 px e com a tela de 700 px ou mais, a caixa para em 700 px: a foto desenhada também
	const sobOTeto = (700 * largura) / altura
	const alta = '(max-width: 819px) and (min-height: 700px)'
	const pedidoSobOTeto = `${Math.ceil(sobOTeto * ampliacao)}px`
	if (sobOTeto >= 819) return `${alta} ${pedidoSobOTeto}, ${retrato}, 100vw`
	return `${alta} and (max-width: ${Math.floor(sobOTeto)}px) ${pedidoSobOTeto}, ${alta} 100vw, ${retrato}, 100vw`
}

/**
 * O hero, pela regra das capas acima de 819 px, e com o teto da F-8 no celular
 * (`TETO_DO_HERO_NO_CELULAR`): o mesmo `sizes` no hero desenhado e no aquecido pelas outras rotas
 * (`capaDaRota('/')`).
 */
export const TAMANHOS_DO_HERO = tamanhosDaFoto(HOME.hero.foto, 'hero')

export interface CapaOtimizada {
	src: string
	srcSet: string
	sizes: string
}

/**
 * O que a capa da rota pede ao otimizador, pelo `getImageProps` (o mesmo cálculo do `next/image`
 * `fill` com o `sizes` que a capa desenha, o `tamanhosDaFoto` da foto e da caixa dela). Nunca a
 * URL `/_next/image` montada à mão: no Storybook o loader é outro.
 */
export function capaDaRota(rota: RotaDaBarra): CapaOtimizada {
	const sizes = tamanhosDaFoto(CAPA_DA_ROTA[rota], rota === '/' ? 'hero' : 'capa')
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
