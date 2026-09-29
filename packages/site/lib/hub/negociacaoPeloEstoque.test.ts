import { describe, expect, it } from 'bun:test'
import { clientesParaNegociar, destinoDaNovaNegociacao } from './negociacaoPeloEstoque'

const interesse = (
	clienteId: string,
	cliente: string,
	estado: string,
	unidade = `Reserva do Vale · T2 · ${clienteId}`,
) => ({
	clienteId,
	cliente,
	unidade,
	estado,
})

describe('hub · iniciar negociação pelo estoque (B10)', () => {
	/**
	 * A B07 confirma um interesse, e o `IniciarNegociacao` só aceita interesse em `UNIDADE_ESCOLHIDA`
	 * (`INTERESSE_NAO_ESTA_PRONTO` nos outros): é a mesma regra do "Iniciar negociação" da B05.
	 */
	it('só oferece cliente com unidade escolhida: a B07 recusaria interesse que ainda não chegou lá', () => {
		const opcoes = clientesParaNegociar([
			interesse('1', 'Ana', 'RECEBIDO'),
			interesse('2', 'Bruno', 'CONTATO_REALIZADO'),
			interesse('3', 'Carla', 'VISITA_AGENDADA'),
			interesse('4', 'Davi', 'UNIDADE_ESCOLHIDA'),
		])
		expect(opcoes.map(o => o.valor)).toEqual(['4'])
	})
	it('o cliente aparece uma vez, mesmo com outro interesse ainda sem escolha', () =>
		expect(
			clientesParaNegociar([
				interesse('1', 'Ana', 'RECEBIDO', 'Vista Norte · T1 · 101'),
				interesse('1', 'Ana', 'UNIDADE_ESCOLHIDA', 'Reserva do Vale · T2 · 411'),
			]),
		).toEqual([{ valor: '1', rotulo: 'Ana · Reserva do Vale · T2 · 411' }]))
	it('com duas unidades escolhidas, o rótulo diz quantas: a B07 escolhe entre elas', () =>
		expect(
			clientesParaNegociar([
				interesse('1', 'Ana', 'UNIDADE_ESCOLHIDA', 'Vista Norte · T1 · 101'),
				interesse('1', 'Ana', 'UNIDADE_ESCOLHIDA', 'Reserva do Vale · T2 · 411'),
			]),
		).toEqual([{ valor: '1', rotulo: 'Ana · 2 unidades escolhidas' }]))
	it('em ordem de nome', () =>
		expect(
			clientesParaNegociar([
				interesse('1', 'Úrsula', 'UNIDADE_ESCOLHIDA'),
				interesse('2', 'Ágata', 'UNIDADE_ESCOLHIDA'),
			]).map(o => o.valor),
		).toEqual(['2', '1']))
	it('abre a B07 com o cliente', () =>
		expect(destinoDaNovaNegociacao('abc')).toBe('/dwhub/negociacoes/nova?cliente=abc'))
	it('o id vai codificado na query', () =>
		expect(destinoDaNovaNegociacao('a b&c')).toBe('/dwhub/negociacoes/nova?cliente=a%20b%26c'))
})
