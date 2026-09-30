import { describe, expect, it } from 'bun:test'
import { percentualNormalizado } from '../../../api/src/shared/objects/Dinheiro'
import {
	data,
	dataDigitada,
	dataHora,
	decimalDigitado,
	diaMes,
	diaRelativo,
	diasNaEtapa,
	dinheiro,
	esperaDesde,
	iniciais,
	mesPorExtenso,
	percentual,
	percentualDigitado,
	tamanhoDeArquivo,
	tempoDesde,
} from './formatar'

const agora = new Date('2026-09-21T15:00:00-03:00')
const antes = (ms: number) => new Date(agora.getTime() - ms)
const MIN = 60 * 1000
const H = 60 * MIN
const D = 24 * H

describe('hub · formatar', () => {
	it('tempo desde: minutos, horas e dias, como o pen escreve', () => {
		expect(tempoDesde(antes(20 * MIN), agora)).toBe('há 20 min')
		expect(tempoDesde(antes(3 * H), agora)).toBe('há 3 h')
		expect(tempoDesde(antes(2 * D), agora)).toBe('há 2 d')
	})

	it('a espera da fila do corretor escreve o dia por extenso', () => {
		expect(esperaDesde(antes(20 * MIN), agora)).toBe('há 20 min')
		expect(esperaDesde(antes(5 * H), agora)).toBe('há 5 h')
		expect(esperaDesde(antes(D), agora)).toBe('há 1 dia')
		expect(esperaDesde(antes(2 * D), agora)).toBe('há 2 dias')
	})

	it('o dia relativo de um compromisso, no dia civil de Fortaleza', () => {
		expect(diaRelativo(new Date('2026-09-21T23:00:00-03:00'), agora)).toBe('hoje')
		expect(diaRelativo(new Date('2026-09-22T15:00:00-03:00'), agora)).toBe('amanhã')
		expect(diaRelativo(new Date('2026-09-24T15:00:00-03:00'), agora)).toBe('24/09')
		// 03:00Z de 22/09 ainda é dia 21 em Fortaleza (UTC−3).
		expect(diaRelativo(new Date('2026-09-22T02:00:00Z'), agora)).toBe('hoje')
	})

	it('menos de um minuto é "agora", e data no futuro não vira "há -3 min"', () => {
		expect(tempoDesde(antes(10 * 1000), agora)).toBe('agora')
		expect(tempoDesde(new Date(agora.getTime() + H), agora)).toBe('agora')
	})

	it('o mês por extenso, com inicial maiúscula, em Fortaleza', () => {
		expect(mesPorExtenso(agora)).toBe('Setembro de 2026')
		expect(mesPorExtenso(new Date('2026-10-01T01:00:00Z'))).toBe('Setembro de 2026')
	})

	it('dinheiro sem centavos quando redondo, como no pen', () => {
		expect(dinheiro('342000.00')).toBe('R$ 342.000')
		expect(dinheiro('1847.50')).toBe('R$ 1.847,50')
	})

	it('iniciais: primeiro e último nome', () => {
		expect(iniciais('Gabriel Fernandes Paiva')).toBe('GP')
		expect(iniciais('Marina')).toBe('MA')
		expect(iniciais('')).toBe('?')
	})

	it('dia/mês e data completa no fuso de Fortaleza', () => {
		const madrugadaUtc = new Date('2026-08-13T02:00:00Z')
		expect(diaMes(madrugadaUtc)).toBe('12/08')
		expect(data(madrugadaUtc)).toBe('12/08/2026')
	})

	it('o que a pessoa digita vira decimal para a API: com ou sem R$, milhar e centavos', () => {
		expect(decimalDigitado('R$ 342.000')).toBe('342000.00')
		expect(decimalDigitado('1.847,50')).toBe('1847.50')
		expect(decimalDigitado('6400')).toBe('6400.00')
		expect(decimalDigitado('')).toBeNull()
		expect(decimalDigitado('abc')).toBeNull()
	})

	/**
	 * Anexo B, item 40: "342000.50" virava R$ 34.200.050,00 sem aviso — o ponto era sempre milhar.
	 * Sem vírgula, o ponto é milhar só quando separa grupos de três ("342.000", "1.200.000"); com uma
	 * ou duas casas depois dele, é o centavo, como a metragem já lê.
	 */
	it('sem vírgula, o ponto com uma ou duas casas é o centavo', () => {
		expect(decimalDigitado('342000.50')).toBe('342000.50')
		expect(decimalDigitado('342000.5')).toBe('342000.50')
		expect(decimalDigitado('R$ 1.200.000')).toBe('1200000.00')
		expect(decimalDigitado('1.200.000,75')).toBe('1200000.75')
		// nem milhar nem centavo: ambíguo, a tela pede de novo em vez de adivinhar
		expect(decimalDigitado('342.000.50')).toBeNull()
		expect(decimalDigitado('3420.000')).toBeNull()
		expect(decimalDigitado('342000.555')).toBeNull()
	})

	it('dd/mm/aaaa vira o meio-dia daquele dia em Fortaleza; data impossível é null', () => {
		expect(dataDigitada('03/09/2026')?.toISOString()).toBe('2026-09-03T15:00:00.000Z')
		expect(dataDigitada('31/02/2026')).toBeNull()
		expect(dataDigitada('2026-09-03')).toBeNull()
	})

	/**
	 * Achado do percurso de 29/09: `Date.UTC` lê o ano 0–99 como 19xx, e "03/09/0026" virava 1926 sem
	 * erro. Nenhuma data que o Hub pede (pedido, envio, retorno, simulação) é anterior a 2000.
	 */
	it('ano antes de 2000 é recusado, em vez de virar outro ano', () => {
		expect(dataDigitada('03/09/0026')).toBeNull()
		expect(dataDigitada('03/09/0099')).toBeNull()
		expect(dataDigitada('03/09/1999')).toBeNull()
		expect(dataDigitada('03/09/2000')?.toISOString()).toBe('2000-09-03T15:00:00.000Z')
	})

	it('data e hora como o pen escreve, e o tamanho do arquivo em KB ou MB', () => {
		expect(dataHora(new Date('2026-08-20T17:32:00Z'))).toBe('20/08/2026 · 14:32')
		expect(tamanhoDeArquivo(1_468_006)).toBe('1,4 MB')
		expect(tamanhoDeArquivo(250_000)).toBe('244 KB')
	})

	/**
	 * Achado do percurso de 29/09: "Documentos há 0 dias" no mesmo dia. Conta dias civis de
	 * Fortaleza, não blocos de 24 h: 23 h atrás, mas ontem, já é "há 1 dia".
	 */
	it('dias numa etapa: "desde hoje" no mesmo dia civil, "há N dias" depois', () => {
		expect(diasNaEtapa(antes(3 * H), agora)).toBe('desde hoje')
		expect(diasNaEtapa(new Date('2026-09-20T23:30:00-03:00'), agora)).toBe('há 1 dia')
		expect(diasNaEtapa(new Date('2026-09-21T00:30:00-03:00'), agora)).toBe('desde hoje')
		expect(diasNaEtapa(antes(11 * D), agora)).toBe('há 11 dias')
		expect(diasNaEtapa(new Date(agora.getTime() + H), agora)).toBe('desde hoje')
	})
})

/** P2 do N4: `join(' e ')` escrevia "RG e CPF e Contracheque e Extrato". */
describe('hub · lista por extenso', () => {
	it('junta com vírgula e põe o "e" só antes do último', async () => {
		const { listaPorExtenso } = await import('./formatar')
		expect(listaPorExtenso([])).toBe('')
		expect(listaPorExtenso(['RG e CPF'])).toBe('RG e CPF')
		expect(listaPorExtenso(['Contracheque', 'Extrato'])).toBe('Contracheque e Extrato')
		expect(listaPorExtenso(['Contracheque', 'Extrato', 'Comprovante de residência'])).toBe(
			'Contracheque, Extrato e Comprovante de residência',
		)
	})
})

/** O percentual da comissão (task 70): a tela mostra e lê como se escreve no Brasil; a API guarda "5.50". */
describe('hub · percentual', () => {
	it('mostra com vírgula e sem os zeros à direita', () => {
		expect(percentual('5.00')).toBe('5%')
		expect(percentual('5.50')).toBe('5,5%')
		expect(percentual('0.01')).toBe('0,01%')
		expect(percentual('100.00')).toBe('100%')
	})

	it('lê o que a pessoa digita como a API espera', () => {
		expect(percentualDigitado('5')).toBe('5.00')
		expect(percentualDigitado(' 5,5 ')).toBe('5.50')
		expect(percentualDigitado('5,5%')).toBe('5.50')
		expect(percentualDigitado('100')).toBe('100.00')
		expect(percentualDigitado('0,01')).toBe('0.01')
	})

	/** A mesma regra da API (`percentualNormalizado`): o que a tela aceita a API aceita, e vice-versa. */
	it('aceita e recusa exatamente o que a API aceita e recusa', () => {
		for (const texto of [
			'0',
			'0,00',
			'0,01',
			'5',
			'5,5',
			'5,55',
			'5,555',
			'99,99',
			'100',
			'100,00',
			'100,01',
			'101',
			'1000',
			'-5',
			'abc',
			'5,,5',
		]) {
			expect({ texto, tela: percentualDigitado(texto) }).toEqual({
				texto,
				tela: percentualNormalizado(texto.replace(',', '.')),
			})
		}
	})
})
