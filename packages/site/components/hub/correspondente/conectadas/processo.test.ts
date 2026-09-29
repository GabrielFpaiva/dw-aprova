import { describe, expect, it } from 'bun:test'
import { dadosDoProcesso } from './processo'

describe('hub · C02 cabeçalho do processo', () => {
	/** Achado do percurso de 29/09: "corretora … por ela" fixava o gênero de quem atende o cliente. */
	it('diz quem cuida do cliente sem fixar gênero', () => {
		const dados = dadosDoProcesso({ unidade: 'Reserva do Vale · T2 · 704', corretor: 'Marcos Lima' })
		expect(dados).toBe('Reserva do Vale · T2 · 704  ·  quem cuida do cliente é Marcos Lima')
		expect(dados).not.toMatch(/corretora|por ela/)
	})
})
