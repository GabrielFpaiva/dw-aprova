import { COMO_FUNCIONA } from './conteudo'
import { DUVIDAS } from './duvidas'

/**
 * Textos da home no ritmo do FIND (spec 2026-10-06).
 *
 * PROVISÓRIO: depoimentos e frases foram escritos para a página nova e ainda não são da DW.
 * Foram ao ar assim por decisão do Gabriel (06/10), com a indexação desligada.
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
export type Depoimento = { id: string; texto: string; nome: string; bairro: string }

/** As quatro perguntas que mais pesam na decisão: entrada, FGTS, nome sujo e custo. */
const DUVIDAS_DA_HOME = ['entrada', 'fgts', 'negativado', 'custo'] as const

export const HOME = {
	hero: {
		titulo: { forte: 'Sua casa', suave: 'começa aqui' },
		subtitulo:
			'Apartamentos do Minha Casa Minha Vida em João Pessoa, com um corretor do seu lado do primeiro contato até a chave.',
		acao: 'Falar com um corretor',
		// foto real (BSN) sem marca de construtora legível; a de "Por que a DW" é outra (pergolado).
		// O céu, as nuvens e o prédio recortado da abertura antiga ficam em public/hero para o pen.
		// É a `capa-piscina-e-blocos.jpg` ampliada 2× (Real-ESRGAN, 27/10): a crua veio do Instagram em
		// 1440 px e borrava esticada no desktop. Arquivo próprio para o /contato e a campanha seguirem
		// pedindo a de 1440 (o otimizador não amplia, então lá o celular não passa a baixar mais).
		foto: '/empreendimentos/hero-piscina-e-blocos.jpg',
	},
	porQue: {
		rotulo: 'Por que a DW',
		texto: {
			forte: 'Você escolhe a casa.',
			suave: 'A gente acompanha o caminho até a chave, com a papelada da Caixa montada aqui mesmo.',
		},
		// o poster do vídeo da antiga dobra mostra "Porto Resort" legível; o site não nomeia construtora
		// ampliada 2× como a do hero; a `capa-pergolado-e-fachada.jpg` de 1440 segue no /contato
		foto: '/empreendimentos/porque-pergolado-e-fachada.jpg',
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
	app: {
		titulo: { forte: 'Baixe', suave: 'o app' },
		frase:
			'Acompanhe sua aprovação e fale com seu corretor pelo celular. Já disponível na Google Play e na App Store.',
	},
	quemAtende: {
		rotulo: 'Quem atende você',
		titulo: { forte: 'Gente de verdade,', suave: 'do outro lado da conversa.' },
		frase:
			'Diego e William atendem pelo WhatsApp, no plantão dos empreendimentos ou onde for melhor para você.',
		mais: 'Conheça os corretores',
	},
	depoimentos: {
		titulo: { forte: 'Quem já', suave: 'pegou a chave' },
		// PROVISÓRIO: depoimentos de exemplo. Trocar pelos reais antes de ligar a indexação.
		itens: [
			{
				id: 'ana',
				texto:
					'Eu achava que com meu salário não dava. O corretor fez a simulação comigo e em três meses eu assinei.',
				nome: 'Ana',
				bairro: 'Mangabeira',
			},
			{
				id: 'carlos',
				texto:
					'Usei o FGTS na entrada e ninguém me fez correr atrás de papel sozinho. Mandavam tudo pelo WhatsApp.',
				nome: 'Carlos',
				bairro: 'Valentina',
			},
			{
				id: 'joana',
				texto:
					'Saí do aluguel com duas crianças. O que mais ajudou foi saber em que etapa estava, toda semana.',
				nome: 'Joana',
				bairro: 'Cristo Redentor',
			},
		] satisfies Depoimento[],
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
