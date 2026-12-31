import { describe, expect, it } from 'bun:test'
import {
	caminhoDoTrafego,
	custoNaTela,
	eixo,
	lerFiltrosDoTrafego,
	nomeDaCampanha,
	rotuloDoPeriodo,
	situacaoDaMeta,
	type TrafegoLido,
	trafegoNaTela,
} from './trafego'

const AGORA = new Date('2026-12-28T17:00:00-03:00')

describe('nomeDaCampanha', () => {
	it('tira os colchetes do começo e a data do fim', () => {
		for (const [nome, limpo] of [
			['[IA] [DW] [DIRECT] Porto Resort - video - 16/12/2026', 'Porto Resort - video'],
			['[IA]Use seu FGTS', 'Use seu FGTS'],
			['Tour em Mangabeira – 16/12', 'Tour em Mangabeira'],
			['Feirão 16/12/2026 no Bessa', 'Feirão 16/12/2026 no Bessa'],
			['Apto [2 quartos]', 'Apto [2 quartos]'],
		] as const)
			expect(nomeDaCampanha(nome)).toBe(limpo)
	})
	it('nome feito só do que sai fica inteiro', () => {
		expect(nomeDaCampanha('[IA] [DW]')).toBe('[IA] [DW]')
	})
})

describe('custoNaTela', () => {
	it('sem gasto conhecido, traço; sem ninguém, a frase; senão, o dinheiro', () => {
		expect(custoNaTela(null, null, 'sem lead')).toBe('—')
		expect(custoNaTela(2000, null, 'sem contrato')).toBe('sem contrato')
		expect(custoNaTela(0, null, 'sem visita')).toBe('sem visita')
		expect(custoNaTela(2000, 1908, 'sem lead')).toBe('R$ 19,08')
		expect(custoNaTela(0, 0, 'sem lead')).toBe('R$ 0')
	})
})

describe('situacaoDaMeta', () => {
	const ha = (horas: number, ms = 0) => new Date(AGORA.getTime() - horas * 3_600_000 - ms).toISOString()
	it('diz a hora sempre, e avisa só depois de 3 horas', () => {
		expect(situacaoDaMeta(ha(1), AGORA)).toEqual({ texto: 'Dados da Meta de 28/12, às 16:00.', velho: false })
		expect(situacaoDaMeta(ha(3), AGORA).velho).toBe(false)
		expect(situacaoDaMeta(ha(3, 1), AGORA).velho).toBe(true)
		expect(situacaoDaMeta(null, AGORA)).toMatchObject({ velho: true })
		expect(situacaoDaMeta(null, AGORA).texto).toStartWith('Ainda sem os dados da Meta')
	})
})

describe('rotuloDoPeriodo', () => {
	it('o mês corrente vai até hoje; o passado é o mês inteiro', () => {
		expect(rotuloDoPeriodo('2026-12', AGORA)).toBe('1 a 28 de dezembro')
		expect(rotuloDoPeriodo('2026-12', new Date('2026-12-01T00:30:00-03:00'))).toBe('1 de dezembro')
		expect(rotuloDoPeriodo('2026-11', AGORA)).toBe('novembro de 2026')
	})
})

describe('os filtros na URL', () => {
	const ler = (url: string) => lerFiltrosDoTrafego(new URLSearchParams(url), AGORA)
	it('aceita o mês até o corrente e o id da campanha', () => {
		expect(ler('mes=2026-11&campanha=900001')).toEqual({ mes: '2026-11', campanha: '900001' })
		expect(ler('campanha=NAO_IDENTIFICADA').campanha).toBe('NAO_IDENTIFICADA')
		expect(ler('mes=2027-01&campanha=x%20y')).toEqual({ mes: null, campanha: null })
	})
	it('pede à API só o que foi escolhido', () => {
		expect(caminhoDoTrafego({ mes: null, campanha: null })).toBe('/hub/gerente/trafego')
		expect(caminhoDoTrafego({ mes: '2026-11', campanha: '900001' })).toBe(
			'/hub/gerente/trafego?mes=2026-11&campanha=900001',
		)
	})
})

describe('eixo', () => {
	it('marcas redondas e inteiras que cobrem o maior dia', () => {
		expect(eixo(0)).toEqual([0, 1])
		expect(eixo(1)).toEqual([0, 1])
		expect(eixo(3)).toEqual([0, 1, 2, 3])
		expect(eixo(12)).toEqual([0, 5, 10, 15])
		expect(eixo(40)).toEqual([0, 10, 20, 30, 40])
	})
})

describe('trafegoNaTela', () => {
	const numeros = {
		investido: 2000,
		contatos: 3,
		leads: 2,
		visitas: 1,
		contratos: 0,
		custoPorLead: 1000,
		custoPorVisita: 2000,
		custoPorContrato: null,
	}
	const lido: TrafegoLido = {
		agora: AGORA.toISOString(),
		mes: '2026-12',
		lidaEm: AGORA.toISOString(),
		noAr: 1,
		total: numeros,
		campanhas: [
			{ id: '900001', nome: '[IA] FGTS - 16/12/2026', noAr: true, imagem: null, ...numeros },
			{
				id: 'NAO_IDENTIFICADA',
				nome: '',
				noAr: false,
				imagem: null,
				...numeros,
				investido: null,
				custoPorLead: null,
			},
		],
		porDia: [
			{ dia: '2026-12-01', duda: 1, pagina: 2 },
			{ dia: '2026-12-02', duda: 0, pagina: 4 },
		],
		opcoes: [],
	}
	it('antes da primeira leitura, não diz quantas campanhas estão no ar', () => {
		const tela = trafegoNaTela({ ...lido, lidaEm: null, noAr: 0 }, AGORA)
		expect(tela.numeros[0]?.detalhe).toBe('sem os dados da Meta')
	})
	it('diz quanto ficou fora dos custos do alto', () => {
		expect(trafegoNaTela({ ...lido, foraDoCusto: 176_913 }, AGORA).nota).toBe(
			'Visitas e contratos de quem chegou em dezembro, contados até hoje. Os custos do alto não contam R$ 1.769,13 de campanhas de WhatsApp: quem chega por elas não fica ligado ao anúncio.',
		)
	})
	it('escreve os números do alto, as linhas e a legenda', () => {
		const tela = trafegoNaTela(lido, AGORA)
		expect(tela.numeros.map(n => [n.rotulo, n.valor, n.detalhe])).toEqual([
			['Investido', 'R$ 20', '1 campanha no ar'],
			['Custo por lead', 'R$ 10', '2 leads de anúncio'],
			['Custo por visita', 'R$ 20', '1 visita'],
			['Custo por contrato', 'sem contrato', '0 contratos'],
		])
		expect(tela.campanhas[0]).toMatchObject({ nome: 'FGTS', nomeInteiro: '[IA] FGTS - 16/12/2026' })
		expect(tela.campanhas[1]).toMatchObject({
			nome: 'Campanha não identificada',
			investido: '—',
			custoPorLead: '—',
			custoPorContrato: '—',
		})
		expect(tela.dias).toMatchObject({ duda: 1, pagina: 6 })
		expect(tela.dias.barras[0]).toEqual({ rotulo: '1/12', duda: 1, pagina: 2 })
		expect(tela.nota).toBe('Visitas e contratos de quem chegou em dezembro, contados até hoje.')
	})
})
