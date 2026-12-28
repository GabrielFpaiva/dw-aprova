import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
	abrirMais,
	type CartaoLido,
	COLUNAS_DA_ESTEIRA,
	COLUNAS_FECHADAS,
	caminhoDaEsteira,
	cartaoNaTela,
	celularAbreALista,
	ehLinkAntigoDaLista,
	lerEtapa,
	lerFiltrosDaEsteira,
	mudancaDaEtapa,
	noMesDaColuna,
	origemDoCartao,
	textoDoCartao,
	trafegoDaEsteira,
} from './esteira'

/** Quinta, 17/12/2026, 12h em Fortaleza. */
const AGORA = new Date('2026-12-17T12:00:00-03:00')
const MIN = 60_000
const HORA = 60 * MIN
const DIA = 24 * HORA
const ha = (ms: number) => new Date(AGORA.getTime() - ms).toISOString()
const daqui = (ms: number) => new Date(AGORA.getTime() + ms).toISOString()
const BRUNO = { id: 'b', nome: 'Bruno' }
const SEXTA_10H = '2026-12-18T13:00:00.000Z'

const cartao = (motivo: string, mudancas: Partial<CartaoLido> = {}): CartaoLido => ({
	id: 'c',
	nome: 'Ana Souza',
	motivo,
	desde: ha(HORA),
	parado: false,
	quando: null,
	quantidade: null,
	etapa: null,
	corretor: null,
	origem: { canal: null, campanha: null, anuncio: null },
	...mudancas,
})
const vencido = (motivo: string, dias: number, mudancas: Partial<CartaoLido> = {}) =>
	cartao(motivo, { desde: ha(dias * DIA), parado: true, ...mudancas })

describe('textoDoCartao', () => {
	const casos: [string, CartaoLido, string][] = [
		['chegou há minutos', cartao('CHEGOU', { desde: ha(12 * MIN) }), 'Chegou há 12 min'],
		['chegou há horas', cartao('CHEGOU', { desde: ha(3 * HORA) }), 'Chegou há 3 h'],
		['triagem vencida', vencido('CHEGOU', 2), 'Espera há 2 dias'],
		['um dia no singular', vencido('CHEGOU', 1), 'Espera há 1 dia'],
		['envio recusado', cartao('ENVIO_RECUSADO', { corretor: BRUNO }), 'Bruno recusou'],
		['envio expirado', cartao('ENVIO_EXPIRADO', { corretor: BRUNO }), 'Bruno não respondeu'],
		[
			'envio recusado vencido diz o atraso',
			vencido('ENVIO_RECUSADO', 2, { corretor: BRUNO }),
			'Espera há 2 dias',
		],
		['esperando o aceite', cartao('ESPERA_ACEITE', { quando: daqui(3 * MIN) }), 'Espera o aceite, 3 min'],
		['aceite expirado', cartao('ESPERA_ACEITE', { quando: ha(MIN) }), 'Espera o aceite'],
		['falar', cartao('FALAR'), 'Falar com a pessoa'],
		['sem contato', vencido('FALAR', 3), 'Sem contato há 3 dias'],
		['combinar', cartao('COMBINAR_VISITA'), 'Combinar a visita'],
		['remarcar', cartao('REMARCAR_VISITA'), 'Remarcar a visita'],
		['cancelada', cartao('NEGOCIACAO_CANCELADA'), 'Negociação cancelada'],
		['combinar vencido', vencido('COMBINAR_VISITA', 8), 'Sem novidade há 8 dias'],
		['remarcar vencido', vencido('REMARCAR_VISITA', 8), 'Sem novidade há 8 dias'],
		['cancelada vencida', vencido('NEGOCIACAO_CANCELADA', 8), 'Sem novidade há 8 dias'],
		[
			'visita na sexta',
			cartao('VISITA_MARCADA', { quando: '2026-12-18T13:00:00.000Z' }),
			'Sexta, 18/12, às 10h',
		],
		[
			// 00h30 de sábado em UTC ainda é sexta à noite em Fortaleza
			'visita à noite, no dia de Fortaleza',
			cartao('VISITA_MARCADA', { quando: '2026-12-19T00:30:00.000Z' }),
			'Sexta, 18/12, às 21h30',
		],
		[
			'visita no sábado',
			cartao('VISITA_MARCADA', { quando: '2026-12-19T12:30:00.000Z' }),
			'Sábado, 19/12, às 9h30',
		],
		[
			'sem resultado',
			cartao('VISITA_SEM_RESULTADO', { quando: SEXTA_10H }),
			'Sexta, 18/12, às 10h. Falta o resultado',
		],
		[
			'sem retorno',
			vencido('VISITA_SEM_RESULTADO', 3, { quando: SEXTA_10H }),
			'Sexta, 18/12, às 10h. Sem retorno há 3 dias',
		],
		['visitou', cartao('VISITOU', { quando: SEXTA_10H }), 'Visitou sexta, 18/12. Falta negociar'],
		[
			'visitou vencido',
			vencido('VISITOU', 8, { quando: SEXTA_10H }),
			'Visitou sexta, 18/12. Sem novidade há 8 dias',
		],
		['sem resultado e sem data', cartao('VISITA_SEM_RESULTADO'), 'Falta o resultado da visita'],
		['sem retorno e sem data', vencido('VISITA_SEM_RESULTADO', 2), 'Sem retorno há 2 dias'],
		['visitou, sem data', cartao('VISITOU'), 'Visitou, falta negociar'],
		['visitou vencido, sem data', vencido('VISITOU', 8), 'Sem novidade há 8 dias'],
		['um documento', cartao('FALTAM_DOCUMENTOS', { quantidade: 1 }), 'Falta 1 documento'],
		['dois documentos', cartao('FALTAM_DOCUMENTOS', { quantidade: 2 }), 'Faltam 2 documentos'],
		[
			'documentos vencidos',
			vencido('FALTAM_DOCUMENTOS', 12, { quantidade: 2 }),
			'Faltam 2 documentos, parado há 12 dias',
		],
		[
			'etapa parada',
			vencido('PROCESSO', 12, { etapa: 'EM_ANALISE' }),
			'Em análise no banco, parado há 12 dias',
		],
		['retomou', cartao('RETOMOU'), 'Retomou, falta nova análise'],
		['retomou parado', vencido('RETOMOU', 12), 'Retomou, falta nova análise, parado há 12 dias'],
		['assinou', cartao('ASSINOU', { desde: '2026-12-15T01:00:00.000Z' }), 'Assinou em 14/12'],
		['motivo desconhecido', cartao('NOVIDADE_DA_API'), 'Em andamento'],
	]
	it.each(casos)('%s', (_, c, esperado) => expect(textoDoCartao(c, AGORA)).toBe(esperado))

	it.each([
		['DOCUMENTOS_RECEBIDOS', 'Documentos recebidos'],
		['ANALISE_CREDITO', 'Crédito aprovado, falta simular'],
		['SIMULACAO', 'Falta o aceite da simulação'],
		['AGUARDANDO_ASSINATURA', 'Falta assinar o formulário'],
		['DOCUMENTACAO_ENVIADA', 'Enviado ao banco'],
		['EM_ANALISE', 'Em análise no banco'],
		['INCONFORME', 'Não conforme, falta corrigir'],
		['CONFORME', 'Conforme, falta assinar'],
		['CREDITO_NAO_APROVADO', 'Crédito não aprovado'],
		[null, 'Falta abrir o processo'],
		['ETAPA_NOVA', 'Em andamento'],
	])('etapa %s', (etapa, esperado) =>
		expect(textoDoCartao(cartao('PROCESSO', { etapa }), AGORA)).toBe(esperado),
	)
})

/** Os códigos vêm do arquivo da API: motivo novo lá sem frase aqui viraria "Em andamento" na tela. */
describe('todo motivo da API tem frase', () => {
	const fonte = readFileSync(
		join(import.meta.dir, '..', '..', '..', 'api', 'src', 'hub', 'objects', 'etapaDaEsteira.ts'),
		'utf-8',
	)
	const bloco = (
		fonte.match(/export const MOTIVOS_DO_CARTAO = \[([^\]]+)\]/) as RegExpMatchArray
	)[1] as string
	const motivos = [...bloco.matchAll(/'([A-Z_]+)'/g)].map(m => m[1] as string)

	it('a lista foi lida', () => expect(motivos).toContain('CHEGOU'))
	// ASSINOU fica fora da lista da API: o contrato não passa pela função da etapa
	it.each([...motivos, 'ASSINOU'])('%s', motivo => {
		const dados = { corretor: BRUNO, quando: daqui(DIA), quantidade: 2 }
		for (const c of [cartao(motivo, dados), vencido(motivo, 12, dados)]) {
			const texto = textoDoCartao(c, AGORA)
			expect(texto).not.toBe('Em andamento')
			expect(texto).not.toMatch(/undefined|null|NaN/)
		}
	})
})

describe('cartaoNaTela', () => {
	const tom = (c: CartaoLido) => cartaoNaTela(c, AGORA).tom

	it('leva o texto, a origem e o nome do corretor', () =>
		expect(
			cartaoNaTela(
				cartao('FALAR', {
					corretor: BRUNO,
					origem: { canal: 'INSTAGRAM', campanha: null, anuncio: '1203 · FGTS na entrada' },
				}),
				AGORA,
			),
		).toEqual({
			id: 'c',
			nome: 'Ana Souza',
			situacao: 'Falar com a pessoa',
			tom: undefined,
			origem: 'FGTS na entrada',
			tipoDaOrigem: 'ANUNCIO',
			corretor: 'Bruno',
			podeEnviar: false,
		}))

	it.each(['ENVIO_RECUSADO', 'ENVIO_EXPIRADO'])(
		'%s diz o nome na frase, mas o lead não é de ninguém',
		motivo => {
			const naTela = cartaoNaTela(cartao(motivo, { corretor: BRUNO }), AGORA)
			expect(naTela.situacao).toStartWith('Bruno ')
			expect(naTela.corretor).toBeNull()
		},
	)

	it('vencido é vermelho, seja qual for o motivo', () => {
		expect(tom(vencido('CHEGOU', 2))).toBe('danger')
		expect(tom(vencido('FALTAM_DOCUMENTOS', 12, { quantidade: 2 }))).toBe('danger')
		expect(tom(vencido('PROCESSO', 12, { etapa: 'CONFORME' }))).toBe('danger')
	})
	it('âmbar espera alguém', () => {
		expect(tom(cartao('ESPERA_ACEITE'))).toBe('warn')
		expect(tom(cartao('FALTAM_DOCUMENTOS', { quantidade: 2 }))).toBe('warn')
		for (const etapa of ['SIMULACAO', 'AGUARDANDO_ASSINATURA', 'INCONFORME'])
			expect(tom(cartao('PROCESSO', { etapa }))).toBe('warn')
	})
	it('verde deu certo', () => {
		expect(tom(cartao('ASSINOU'))).toBe('green')
		expect(tom(cartao('PROCESSO', { etapa: 'CONFORME' }))).toBe('green')
	})
	it('o resto fica sem cor', () => expect(tom(cartao('PROCESSO', { etapa: 'EM_ANALISE' }))).toBeUndefined())

	it.each([
		[{ canal: 'SITE', campanha: 'Saia do aluguel', anuncio: null }, 'ANUNCIO'],
		[{ canal: 'INDICACAO', campanha: null, anuncio: '120330001' }, 'INDICACAO'],
		[{ canal: 'PLANTAO_LOJA', campanha: null, anuncio: null }, 'PLANTAO_LOJA'],
		[{ canal: 'SITE', campanha: null, anuncio: null }, 'OUTRA'],
		[{ canal: null, campanha: null, anuncio: null }, 'OUTRA'],
	] as const)('tipo da origem %#', (origem, esperado) =>
		expect(cartaoNaTela(cartao('FALAR', { origem }), AGORA).tipoDaOrigem).toBe(esperado),
	)
})

describe('trafegoDaEsteira', () => {
	const campanha = {
		id: '900001',
		nome: '[IA] FGTS - 16/12/2026',
		imagem: null,
		investido: 112_000,
		leads: 66,
		custoPorLead: 1697,
	}
	it('sem o campo (API de antes) ou nulo, não há coluna', () => {
		expect(trafegoDaEsteira(undefined)).toBeNull()
		expect(trafegoDaEsteira(null)).toBeNull()
	})
	it('escreve o gasto e o custo, e um lead só no singular', () => {
		const um = { ...campanha, id: '2', leads: 1, custoPorLead: null }
		expect(
			trafegoDaEsteira({ investido: 248_000, leads: 130, custoPorLead: 1908, campanhas: [campanha, um] }),
		).toMatchObject({
			investido: 'R$ 2.480',
			custoPorLead: 'R$ 19,08',
			campanhas: [
				{ nome: 'FGTS', gasto: 'R$ 1.120, 66 leads', custo: 'R$ 16,97 por lead' },
				{ gasto: 'R$ 1.120, 1 lead', custo: 'sem lead' },
			],
		})
	})
})

describe('origemDoCartao', () => {
	it('a campanha ligada vence o título do anúncio', () =>
		expect(
			origemDoCartao({
				canal: 'INSTAGRAM',
				campanha: null,
				anuncio: '1203 · Olhe isto',
				nomeDaCampanha: '[IA] FGTS - 16/12/2026',
			}),
		).toBe('FGTS'))

	const origem = (
		anuncio: string | null,
		campanha: string | null = null,
		canal: string | null = 'INSTAGRAM',
	) => origemDoCartao({ anuncio, campanha, canal })

	it('o anúncio, sem o id', () => expect(origem('1203 · FGTS na entrada', 'Saia')).toBe('FGTS na entrada'))
	it('anúncio só número: a campanha', () =>
		expect(origem('120330001', 'Saia do aluguel')).toBe('Saia do aluguel'))
	it('só número e sem campanha: o canal', () => expect(origem('120330001')).toBe('Instagram'))
	it('sem nada', () => expect(origem(null, null, null)).toBe('Origem não informada'))
})

const consulta = (texto: string) => new URLSearchParams(texto)

describe('lerFiltrosDaEsteira', () => {
	const ler = (texto: string) => lerFiltrosDaEsteira(consulta(texto), AGORA)

	it('sem nada, o padrão', () =>
		expect(ler('')).toEqual({
			mes: null,
			corretor: null,
			canal: null,
			quantos: { DUDA: 3, TRIAGEM: 3, CORRETOR: 3, VISITA: 3, CREDITO: 3, CONTRATO: 3 },
		}))
	it('lê mês, corretor, canal e as quantidades', () => {
		const id = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
		expect(
			ler(`mes=2026-11&corretor=${id}&canal=SEM_ORIGEM&corretores=23&visita=43&credito=4&contrato=5`),
		).toEqual({
			mes: '2026-11',
			corretor: id,
			canal: 'SEM_ORIGEM',
			quantos: { DUDA: 3, TRIAGEM: 3, CORRETOR: 23, VISITA: 43, CREDITO: 4, CONTRATO: 5 },
		})
	})
	it('a quantidade fica entre 3 e 1000', () => {
		expect(ler('triagem=abc').quantos.TRIAGEM).toBe(3)
		expect(ler('triagem=2').quantos.TRIAGEM).toBe(3)
		expect(ler('triagem=999999').quantos.TRIAGEM).toBe(1000)
	})
	it.each(['2027-01', '2026-13', 'dezembro'])('mês %s não vale', mes =>
		expect(ler(`mes=${mes}`).mes).toBeNull(),
	)
	it('canal e corretor que não existem não valem', () =>
		expect(ler('canal=ORKUT&corretor=abc')).toMatchObject({ canal: null, corretor: null }))
})

describe('a etapa à vista no celular', () => {
	it('a etapa mora na URL; sem ela, ou desconhecida, é a Triagem', () => {
		const ler = (url: string) => lerEtapa(consulta(url))
		expect(ler('etapa=visita')).toBe('VISITA')
		expect(ler('')).toBe('TRIAGEM')
		expect(ler('etapa=duda')).toBe('DUDA')
		expect(ler('etapa=trafego')).toBe('TRIAGEM')
		expect(mudancaDaEtapa('CREDITO')).toEqual({ etapa: 'credito' })
		expect(mudancaDaEtapa('TRIAGEM')).toEqual({ etapa: null })
	})
	it('Tráfego só vale quando a leitura traz a coluna', () => {
		expect(mudancaDaEtapa('TRAFEGO')).toEqual({ etapa: 'trafego' })
		expect(lerEtapa(consulta('etapa=trafego'), true)).toBe('TRAFEGO')
		expect(lerEtapa(consulta('etapa=trafego'))).toBe('TRIAGEM')
		expect(lerEtapa(consulta(''), true)).toBe('TRIAGEM')
	})
	it('o que se escreve na URL se lê de volta', () => {
		for (const coluna of COLUNAS_DA_ESTEIRA)
			expect(lerEtapa(consulta(`etapa=${mudancaDaEtapa(coluna).etapa ?? ''}`))).toBe(coluna)
	})
	it('trocar o filtro ou o mês não mexe na etapa', () => expect(COLUNAS_FECHADAS).not.toHaveProperty('etapa'))
})

describe('caminhoDaEsteira', () => {
	const caminho = (texto: string) => caminhoDaEsteira(lerFiltrosDaEsteira(consulta(texto), AGORA))

	it('sem filtro, o caminho puro', () => expect(caminho('')).toBe('/hub/gerente/esteira'))
	it('a etapa não vai à API', () => expect(caminho('etapa=visita')).toBe('/hub/gerente/esteira'))
	it('leva o que foi escolhido, com o nome que a API espera', () =>
		expect(caminho('mes=2026-11&canal=SITE&corretores=23')).toBe(
			'/hub/gerente/esteira?mes=2026-11&canal=SITE&corretores=23',
		))
})

describe('abrirMais e COLUNAS_FECHADAS', () => {
	const ler = (texto: string) => lerFiltrosDaEsteira(consulta(texto), AGORA)

	it('soma 20 à coluna, com o nome dela na URL', () => {
		expect(abrirMais('CORRETOR', ler(''))).toEqual({ corretores: '23' })
		expect(abrirMais('CORRETOR', ler('corretores=23&visita=43'))).toEqual({ corretores: '43' })
	})
	it('não passa do que a API aceita', () =>
		expect(abrirMais('TRIAGEM', ler('triagem=990'))).toEqual({ triagem: '1000' }))
	it('fechar tira todas da URL', () =>
		expect(COLUNAS_FECHADAS).toEqual({
			duda: null,
			triagem: null,
			corretores: null,
			visita: null,
			credito: null,
			contrato: null,
		}))
})

describe('noMesDaColuna', () => {
	it.each([
		['TRIAGEM', 148, '148 leads no mês'],
		['CORRETOR', 1, '1 lead no mês'],
		['VISITA', 0, '0 visitas no mês'],
		['VISITA', 1, '1 visita no mês'],
		['CREDITO', 26, '26 processos no mês'],
		['CREDITO', 1, '1 processo no mês'],
		['CONTRATO', 8, 'assinados no mês'],
		['CONTRATO', 1, 'assinado no mês'],
	] as const)('%s com %d', (coluna, n, esperado) => expect(noMesDaColuna(coluna, n)).toBe(esperado))
})

describe('ehLinkAntigoDaLista', () => {
	it.each([
		'estado=NOVO',
		'busca=Ana',
		'atribuicao=SEM_CORRETOR',
		'origem=SITE',
		'ordem=ANTIGOS',
		'pagina=2',
		'triagem=NAO_TRIADO',
		'credito=RECUSADO',
	])('%s é da Lista', texto => expect(ehLinkAntigoDaLista(consulta(texto))).toBe(true))
	it.each(['', 'mes=2026-11', 'canal=SITE', 'corretor=x', 'triagem=23', 'credito=23', 'etapa=visita'])(
		'"%s" é da esteira',
		texto => expect(ehLinkAntigoDaLista(consulta(texto))).toBe(false),
	)
})

describe('celularAbreALista (Gabriel, 28/12)', () => {
	it('no celular, sem nada na URL, abre a Lista', () =>
		expect(celularAbreALista(new URLSearchParams(''), true)).toBe(true))
	it('no computador fica na esteira', () =>
		expect(celularAbreALista(new URLSearchParams(''), false)).toBe(false))
	it.each(['etapa=visita', 'lead=abc', 'canal=SITE'])('no celular, com %s, é a esteira pedida', texto =>
		expect(celularAbreALista(new URLSearchParams(texto), true)).toBe(false),
	)
})
