import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { mesesDoSeletor } from '@/lib/hub/desempenho'
import { type CartaoLido, cartaoNaTela, trafegoDaEsteira } from '@/lib/hub/esteira'
import { ORIGENS_DA_FILA } from '@/lib/hub/leadsDoGerente'
import { Esteira, type EsteiraProps } from './Esteira'
import { imagem } from './Trafego.stories'

const meta: Meta<typeof Esteira> = {
	title: 'Hub/Gerente/Esteira de leads',
	component: Esteira,
	parameters: { layout: 'fullscreen' },
}
export default meta

/** Quarta, 16/12/2026, 12h em Fortaleza: o dia do esboço aprovado (task 130.1). Sem nó no pen. */
const AGORA = new Date('2026-12-16T12:00:00-03:00')
const MIN = 60_000
const DIA = 24 * 60 * MIN
const ha = (ms: number) => new Date(AGORA.getTime() - ms).toISOString()

const FGTS = '1201 · FGTS na entrada'
const TOUR = '1202 · Tour Mangabeira'
const ALUGUEL = '1203 · Saia do aluguel'

/** `origem`: o anúncio (`id · título`) ou o canal. */
function cartao(
	nome: string,
	motivo: string,
	origem: string,
	corretor: string | null,
	dados: Partial<CartaoLido> = {},
) {
	const anuncio = origem.includes(' · ') ? origem : null
	return cartaoNaTela(
		{
			id: nome,
			nome,
			motivo,
			desde: ha(DIA),
			parado: false,
			quando: null,
			quantidade: null,
			etapa: null,
			corretor: corretor ? { id: corretor, nome: corretor } : null,
			origem: { canal: anuncio ? 'INSTAGRAM' : origem, campanha: null, anuncio },
			...dados,
		},
		AGORA,
	)
}

const cheia: EsteiraProps = {
	iniciais: 'JA',
	mes: { id: '2026-12', rotulo: 'dezembro de 2026' },
	// a esteira não tem mês no futuro: sai o seguinte, que Desempenho oferece para a meta
	meses: mesesDoSeletor('2026-12').slice(1),
	filtros: {
		corretor: {
			escolhido: null,
			opcoes: ['Camila Rocha', 'Diego Barros', 'Marina Souza', 'Paulo Nunes', 'Rafael Lima'].map(nome => ({
				id: nome,
				rotulo: nome,
			})),
		},
		canal: { escolhido: null, opcoes: ORIGENS_DA_FILA },
	},
	etapa: 'TRIAGEM',
	filtroAtivo: false,
	dudaRespondeEm: 41,
	contratosNoMes: 8,
	meta: 15,
	parados: 14,
	aoNovoLead: () => {},
	colunas: {
		DUDA: {
			agora: 9,
			noMes: '142 conversas no mês',
			cartoes: [
				cartao('Edson Ramos', 'PEDIU_PESSOA', FGTS, null, { desde: ha(11 * MIN), quantidade: 3 }),
				cartao('Larissa Gomes', 'CONVERSANDO', FGTS, null, { desde: ha(0), quantidade: 2 }),
				cartao('Wellington Souza', 'FALTA_O_WHATSAPP', TOUR, null, { desde: ha(4 * MIN), quantidade: 5 }),
			],
		},
		TRIAGEM: {
			agora: 7,
			noMes: '148 leads no mês',
			cartoes: [
				cartao('José Carlos Melo', 'CHEGOU', 'INDICACAO', null, { desde: ha(2 * DIA), parado: true }),
				cartao('Ana Paula Moreira', 'CHEGOU', FGTS, null, { desde: ha(40 * MIN) }),
				cartao('Patrícia Nóbrega', 'CHEGOU', ALUGUEL, null, { desde: ha(12 * MIN) }),
			],
		},
		CORRETOR: {
			agora: 18,
			noMes: '110 leads no mês',
			cartoes: [
				cartao('Roberto Nunes', 'FALAR', ALUGUEL, 'Diego Barros', { desde: ha(3 * DIA), parado: true }),
				cartao('Juliana Prado', 'COMBINAR_VISITA', FGTS, 'Marina Souza'),
				cartao('Kelly Fernandes', 'ESPERA_ACEITE', TOUR, 'Paulo Nunes', { quando: ha(-3 * MIN) }),
			],
		},
		VISITA: {
			agora: 11,
			noMes: '47 visitas no mês',
			cartoes: [
				cartao('Tiago Barbosa', 'VISITA_SEM_RESULTADO', 'PLANTAO_LOJA', 'Diego Barros', {
					desde: ha(2 * DIA),
					parado: true,
					quando: '2026-12-14T10:00:00-03:00',
				}),
				cartao('Marcos Dias', 'VISITA_MARCADA', TOUR, 'Marina Souza', {
					quando: '2026-12-18T10:00:00-03:00',
				}),
				cartao('Sandra Lima', 'VISITA_MARCADA', FGTS, 'Camila Rocha', {
					quando: '2026-12-19T09:00:00-03:00',
				}),
			],
		},
		CREDITO: {
			agora: 14,
			noMes: '26 processos no mês',
			cartoes: [
				cartao('Carlos Lima', 'FALTAM_DOCUMENTOS', FGTS, 'Rafael Lima', { quantidade: 2 }),
				cartao('Renata Alves', 'PROCESSO', TOUR, 'Marina Souza', { etapa: 'EM_ANALISE' }),
				cartao('Fábio Teixeira', 'PROCESSO', FGTS, 'Camila Rocha', { etapa: 'CONFORME' }),
			],
		},
		CONTRATO: {
			agora: 8,
			noMes: 'assinados no mês',
			cartoes: [
				cartao('Daniela Rocha', 'ASSINOU', FGTS, 'Marina Souza', { desde: '2026-12-14T12:00:00-03:00' }),
				cartao('Michel Araújo', 'ASSINOU', TOUR, 'Diego Barros', { desde: '2026-12-11T12:00:00-03:00' }),
				cartao('Vera Lúcia Pinto', 'ASSINOU', 'INDICACAO', 'Rafael Lima', {
					desde: '2026-12-09T12:00:00-03:00',
				}),
			],
		},
	},
}

export const Cheia: StoryObj<typeof Esteira> = { args: cheia }

/** As campanhas no ar antes da Triagem, com os dois números no resumo (task 130.6). */
const trafego = trafegoDaEsteira({
	investido: 248_000,
	leads: 130,
	custoPorLead: 1908,
	campanhas: [
		{
			id: '900001',
			nome: '[IA] Use seu FGTS na entrada - 16/12/2026',
			imagem: imagem('#1b7f8c'),
			investido: 112_000,
			leads: 66,
			custoPorLead: 1697,
		},
		{
			id: '900002',
			nome: '[IA] Tour do apartamento em Mangabeira - 16/12/2026',
			imagem: imagem('#7b8794'),
			investido: 86_000,
			leads: 42,
			custoPorLead: 2048,
		},
		{
			id: '900003',
			nome: '[IA] Saia do aluguel - 16/12/2026',
			imagem: null,
			investido: 50_000,
			leads: 22,
			custoPorLead: 2273,
		},
	],
})

export const ComTrafego: StoryObj<typeof Esteira> = { args: { ...cheia, trafego } }

const vazia: EsteiraProps = {
	...cheia,
	dudaRespondeEm: null,
	contratosNoMes: 0,
	parados: 0,
	colunas: {
		DUDA: { agora: 0, noMes: '0 conversas no mês', cartoes: [] },
		TRIAGEM: { agora: 0, noMes: '0 leads no mês', cartoes: [] },
		CORRETOR: { agora: 0, noMes: '0 leads no mês', cartoes: [] },
		VISITA: { agora: 0, noMes: '0 visitas no mês', cartoes: [] },
		CREDITO: { agora: 0, noMes: '0 processos no mês', cartoes: [] },
		CONTRATO: { agora: 0, noMes: 'assinados no mês', cartoes: [] },
	},
}

export const Vazia: StoryObj<typeof Esteira> = { args: vazia }

/** Filtro de origem ligado: a meta some, porque não existe meta por origem. */
export const SemResultado: StoryObj<typeof Esteira> = {
	args: {
		...vazia,
		meta: null,
		filtroAtivo: true,
		filtros: {
			corretor: { ...cheia.filtros.corretor, escolhido: 'Paulo Nunes' },
			canal: { ...cheia.filtros.canal, escolhido: 'FACEBOOK' },
		},
	},
}

const LONGA = '1204 · Apartamento de dois quartos em Mangabeira com entrada facilitada e documentação grátis'

export const NomesLongos: StoryObj<typeof Esteira> = {
	args: {
		...cheia,
		colunas: {
			...cheia.colunas,
			TRIAGEM: {
				...cheia.colunas.TRIAGEM,
				cartoes: [
					cartao('Maria Aparecida do Nascimento Albuquerque Cavalcanti', 'CHEGOU', LONGA, null, {
						desde: ha(12 * DIA),
						parado: true,
					}),
					cartao(
						'Wolfeschlegelsteinhausenbergerdorff',
						'ENVIO_EXPIRADO',
						LONGA,
						'Maximiliano Albuquerque',
						{},
					),
					...cheia.colunas.TRIAGEM.cartoes.slice(2),
				],
			},
			CREDITO: {
				...cheia.colunas.CREDITO,
				cartoes: [
					cartao('Francisco das Chagas de Oliveira Montenegro', 'PROCESSO', LONGA, 'Rafael Lima', {
						etapa: 'ANALISE_CREDITO',
						desde: ha(12 * DIA),
						parado: true,
					}),
					...cheia.colunas.CREDITO.cartoes.slice(1),
				],
			},
		},
	},
}

/** 390 px: uma etapa por vez, escolhida na barra (task 130.2). */
const celular: Partial<StoryObj<typeof Esteira>> = {
	parameters: {
		viewport: { options: { celular: { name: 'Celular', styles: { width: '390px', height: '844px' } } } },
	},
	globals: { viewport: { value: 'celular' } },
}

export const CelularTrafego: StoryObj<typeof Esteira> = {
	...celular,
	args: { ...cheia, trafego, etapa: 'TRAFEGO' },
}

/** O cliente antigo sem lead na fila não tem o que enviar: o cartão dele fica sem o botão. */
export const Celular: StoryObj<typeof Esteira> = {
	...celular,
	args: {
		...cheia,
		aoEnviar: () => {},
		colunas: {
			...cheia.colunas,
			TRIAGEM: {
				...cheia.colunas.TRIAGEM,
				cartoes: cheia.colunas.TRIAGEM.cartoes.map((c, i) => ({ ...c, podeEnviar: i < 2 })),
			},
		},
	},
}

/** Os dois esperam o aceite: a Kelly está com a distribuição automática e tem o botão; o Breno, a gerente enviou. */
export const CelularCorretor: StoryObj<typeof Esteira> = {
	...celular,
	args: {
		...cheia,
		etapa: 'CORRETOR',
		aoEnviar: () => {},
		colunas: {
			...cheia.colunas,
			CORRETOR: {
				...cheia.colunas.CORRETOR,
				agora: 2,
				cartoes: [
					cartao('Kelly Fernandes', 'ESPERA_ACEITE', TOUR, 'Paulo Nunes', {
						quando: ha(-3 * MIN),
						podeEnviar: true,
					}),
					cartao('Breno Farias', 'ESPERA_ACEITE', FGTS, 'Camila Rocha', { quando: ha(-4 * MIN) }),
				],
			},
		},
	},
}

/** A visita que passou sem resultado, a realizada e a marcada: toda visita diz a data. */
export const CelularVisita: StoryObj<typeof Esteira> = {
	...celular,
	args: {
		...cheia,
		etapa: 'VISITA',
		colunas: {
			...cheia.colunas,
			VISITA: {
				...cheia.colunas.VISITA,
				cartoes: [
					...cheia.colunas.VISITA.cartoes.slice(0, 1),
					cartao('Lúcia Andrade', 'VISITOU', ALUGUEL, 'Paulo Nunes', { quando: '2026-12-15T16:30:00-03:00' }),
					...cheia.colunas.VISITA.cartoes.slice(1, 2),
				],
			},
		},
	},
}

export const CelularComFiltro: StoryObj<typeof Esteira> = {
	...celular,
	args: {
		...cheia,
		filtroAtivo: true,
		filtros: { ...cheia.filtros, canal: { ...cheia.filtros.canal, escolhido: 'INDICACAO' } },
		colunas: {
			...cheia.colunas,
			TRIAGEM: { agora: 1, noMes: '9 leads no mês', cartoes: cheia.colunas.TRIAGEM.cartoes.slice(0, 1) },
		},
	},
}
