import { describe, expect, it } from 'bun:test'
import { BUSCA_MINIMA, navbarEmGaveta } from './gavetaDaNavbar'

/**
 * Task 47: a 1024 px a navbar do Gerente (seis áreas, a busca, o sino e "Convidar usuário") passava 78
 * px do padding, a página rolava de lado e a busca sumia (0 px). A gaveta valia só abaixo de 900 px;
 * agora vale também quando o conteúdo, com a busca no mínimo, não cabe.
 */
describe('navbarEmGaveta', () => {
	it('abaixo de 900 px é sempre gaveta, como antes', () => {
		expect(navbarEmGaveta({ estreita: true, conteudo: 300, busca: null, disponivel: 800 })).toBe(true)
	})

	it('cabe com a busca cheia: barra inteira', () => {
		expect(navbarEmGaveta({ estreita: false, conteudo: 1404, busca: 280, disponivel: 1404 })).toBe(false)
	})

	/** O pen aperta a busca, com reticências: apertada mas acima do mínimo, a barra continua. */
	it('a busca apertada acima do mínimo ainda cabe', () => {
		expect(navbarEmGaveta({ estreita: false, conteudo: 988, busca: 126, disponivel: 988 })).toBe(false)
		expect(navbarEmGaveta({ estreita: false, conteudo: 988, busca: BUSCA_MINIMA, disponivel: 988 })).toBe(
			false,
		)
	})

	it('a busca abaixo do mínimo (ou sumida) vira gaveta, mesmo sem vazar', () => {
		expect(navbarEmGaveta({ estreita: false, conteudo: 988, busca: 0, disponivel: 988 })).toBe(true)
		expect(navbarEmGaveta({ estreita: false, conteudo: 988, busca: BUSCA_MINIMA - 1, disponivel: 988 })).toBe(
			true,
		)
	})

	it('o conteúdo que passa do espaço vira gaveta', () => {
		expect(navbarEmGaveta({ estreita: false, conteudo: 1066, busca: 0, disponivel: 988 })).toBe(true)
	})

	/** O financeiro não tem busca: só o que vaza conta. */
	it('sem busca, só o que vaza conta', () => {
		expect(navbarEmGaveta({ estreita: false, conteudo: 988, busca: null, disponivel: 988 })).toBe(false)
		expect(navbarEmGaveta({ estreita: false, conteudo: 990, busca: null, disponivel: 988 })).toBe(true)
	})
})
