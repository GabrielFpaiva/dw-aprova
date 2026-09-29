import { describe, expect, it } from 'bun:test'
import { clientesParaNegociar, destinoDaNovaNegociacao } from './negociacaoPeloEstoque'

const cliente = (id: string, nome: string, etapa: string) => ({ id, nome, cpf: '***.456.789-**', etapa })

describe('hub · iniciar negociação pelo estoque (B10)', () => {
	it('só oferece cliente com interesse em aberto e sem negociação: a B07 escolhe entre os interesses dele', () => {
		const opcoes = clientesParaNegociar([
			cliente('1', 'Ana', 'INTERESSE_RECEBIDO'),
			cliente('2', 'Bruno', 'VISITA_AGENDADA'),
			cliente('3', 'Carla', 'UNIDADE_ESCOLHIDA'),
			cliente('4', 'Davi', 'SEM_NEGOCIACAO'),
			cliente('5', 'Eva', 'SEM_CONTATO'),
			cliente('6', 'Fábio', 'NEGOCIACAO_INICIADA'),
			cliente('7', 'Gil', 'DOCUMENTOS'),
		])
		expect(opcoes.map(o => o.valor)).toEqual(['1', '2', '3'])
	})
	it('o rótulo leva o CPF mascarado, que desempata homônimos', () =>
		expect(clientesParaNegociar([cliente('1', 'Ana', 'INTERESSE_RECEBIDO')])).toEqual([
			{ valor: '1', rotulo: 'Ana · ***.456.789-**' },
		]))
	it('em ordem de nome', () =>
		expect(
			clientesParaNegociar([
				cliente('1', 'Úrsula', 'INTERESSE_RECEBIDO'),
				cliente('2', 'Ágata', 'INTERESSE_RECEBIDO'),
			]).map(o => o.valor),
		).toEqual(['2', '1']))
	it('abre a B07 com o cliente', () =>
		expect(destinoDaNovaNegociacao('abc')).toBe('/dwhub/negociacoes/nova?cliente=abc'))
	it('o id vai codificado na query', () =>
		expect(destinoDaNovaNegociacao('a b&c')).toBe('/dwhub/negociacoes/nova?cliente=a%20b%26c'))
})
