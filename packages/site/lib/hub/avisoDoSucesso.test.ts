import { describe, expect, it } from 'bun:test'
import { avisoDoSucesso } from './avisoDoSucesso'

/** Revisão da PR B (task 101): a ação deu certo, mas a releitura da lista falhou e a tela ainda mostra a linha velha. */
describe('hub · avisoDoSucesso', () => {
	it('com a lista relida, o texto de sucesso fica como é', () => {
		expect(avisoDoSucesso('Lead encerrado.', true)).toBe('Lead encerrado.')
	})

	it('com a releitura caída, diz que a lista não foi atualizada e manda atualizar a página', () => {
		expect(avisoDoSucesso('Lead encerrado.', false)).toBe(
			'Lead encerrado, mas a lista não foi atualizada. Atualize a página para ver a situação de agora.',
		)
		expect(avisoDoSucesso('Interesse encerrado.', false)).toBe(
			'Interesse encerrado, mas a lista não foi atualizada. Atualize a página para ver a situação de agora.',
		)
		expect(avisoDoSucesso('Desfecho registrado.', false)).toBe(
			'Desfecho registrado, mas a lista não foi atualizada. Atualize a página para ver a situação de agora.',
		)
	})

	it('o texto sem ponto final também serve', () => {
		expect(avisoDoSucesso('Lead encerrado', false)).toBe(
			'Lead encerrado, mas a lista não foi atualizada. Atualize a página para ver a situação de agora.',
		)
	})
})
