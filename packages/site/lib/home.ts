import { COMO_FUNCIONA } from './conteudo'
import { DUVIDAS } from './duvidas'

/**
 * Textos da home no ritmo do FIND (spec 2026-10-06), mais curtos desde a task da LP (14/12): a home leva a baixar o
 * app. "Por que a DW" (repetia o hero) e os depoimentos de exemplo saíram; os textos do app estão em `lib/app.ts`.
 *
 * PROVISÓRIO: frases escritas para a página nova, que ainda não são da DW. Foram ao ar assim por decisão do Gabriel
 * (06/10), com a indexação desligada.
 */

export type DoisTons = { forte: string; suave: string }

/**
 * Parte um texto que já existe nos dois tons do FIND sem reescrevê-lo: `forte` tem que ser o começo
 * exato do texto. Usado nas rotas internas, cujo conteúdo não mudou com o desenho novo.
 */
export function emDoisTons(texto: string, forte: string): DoisTons {
	if (!texto.startsWith(forte)) throw new Error(`"${forte}" não é o começo de "${texto}"`)
	return { forte, suave: texto.slice(forte.length).trim() }
}
/** As quatro perguntas que mais pesam na decisão: entrada, FGTS, nome sujo e custo. */
const DUVIDAS_DA_HOME = ['entrada', 'fgts', 'negativado', 'custo'] as const

export const HOME = {
	hero: {
		titulo: { forte: 'Sua casa', suave: 'começa aqui' },
		subtitulo:
			'Apartamentos do Minha Casa Minha Vida em João Pessoa. Escolha, mande os documentos e acompanhe a compra pelo app da DW.',
		acao: 'Falar com um corretor',
		// foto real (BSN) sem marca de construtora legível.
		// O céu, as nuvens e o prédio recortado da abertura antiga ficam em public/hero para o pen.
		// É a `capa-piscina-e-blocos.jpg` ampliada 2× (Real-ESRGAN, 27/10): a crua veio do Instagram em
		// 1440 px e borrava esticada no desktop. Arquivo próprio para o /contato e a campanha seguirem
		// pedindo a de 1440 (o otimizador não amplia, então lá o celular não passa a baixar mais).
		foto: '/empreendimentos/hero-piscina-e-blocos.jpg',
	},
	empreendimentos: {
		titulo: { forte: 'Empreendimentos', suave: 'em João Pessoa' },
		acao: 'Falar com um corretor',
	},
	passos: {
		titulo: { forte: 'Do CPF', suave: 'à chave.' },
		acao: 'Começar agora',
		mais: 'Ver como funciona',
		// PROVISÓRIO: a parte suave resume o `detalhe` de /como-funciona
		itens: [
			{ forte: COMO_FUNCIONA.passos[0].titulo, suave: 'A Caixa analisa e diz quanto você pode financiar.' },
			{ forte: COMO_FUNCIONA.passos[1].titulo, suave: 'O corretor mostra o que cabe nesse limite.' },
			{ forte: COMO_FUNCIONA.passos[2].titulo, suave: 'A DW acompanha o contrato até a entrega.' },
		],
	},
	quemAtende: {
		rotulo: 'Quem atende você',
		titulo: { forte: 'Gente de verdade,', suave: 'do outro lado da conversa.' },
		frase:
			'Diego e William atendem pelo WhatsApp, no plantão dos empreendimentos ou onde for melhor para você.',
		mais: 'Conheça os corretores',
	},
	duvidas: {
		titulo: { forte: 'Dúvidas', suave: 'que todo mundo tem' },
		mais: 'Ver todas as dúvidas',
		itens: DUVIDAS.filter(d => (DUVIDAS_DA_HOME as readonly string[]).includes(d.id)),
	},
	fecho: {
		titulo: 'Um corretor responde por mensagem, sem compromisso.',
		acao: 'Falar conosco',
	},
} as const
