import { describe, expect, it } from 'bun:test'
import { tipoDaTransicao, tiposParaORoteador } from './transicoes'

const em = (caminho: string, indice: number) => ({ caminho, indice })

describe('o tipo da transição entre telas (task 111)', () => {
	it('entre duas abas, a troca de aba', () => {
		expect(
			tipoDaTransicao({ de: em('/explorar', 3), para: em('/minha-compra', 3), movimentoReduzido: false }),
		).toBe('aba')
		expect(
			tipoDaTransicao({ de: em('/perfil', 5), para: em('/explorar', 4), movimentoReduzido: false }),
		).toBe('aba')
	})

	it('o histórico que anda para frente empilha, e o que anda para trás volta', () => {
		expect(
			tipoDaTransicao({ de: em('/abertura', 1), para: em('/consentimento', 2), movimentoReduzido: false }),
		).toBe('avancar')
		expect(
			tipoDaTransicao({ de: em('/consentimento', 2), para: em('/abertura', 1), movimentoReduzido: false }),
		).toBe('voltar')
		expect(
			tipoDaTransicao({ de: em('/imovel/x', 4), para: em('/explorar', 3), movimentoReduzido: false }),
		).toBe('voltar')
	})

	it('o passo que troca a tela sem empilhar (replace, mesmo índice) também avança', () => {
		expect(
			tipoDaTransicao({ de: em('/codigo', 5), para: em('/analisando', 5), movimentoReduzido: false }),
		).toBe('avancar')
	})

	it('um retorno explícito com replace continua saindo pela direita', () => {
		expect(
			tipoDaTransicao({
				de: em('/imoveis/e1', 5),
				para: { ...em('/explorar', 5), direcao: 'voltar' },
				movimentoReduzido: false,
			}),
		).toBe('voltar')
	})

	it('sem animação: na primeira tela, na mesma tela (só a busca mudou) e com o movimento reduzido', () => {
		expect(tipoDaTransicao({ para: em('/abertura', 0), movimentoReduzido: false })).toBeNull()
		expect(
			tipoDaTransicao({ de: em('/explorar', 2), para: em('/explorar', 3), movimentoReduzido: false }),
		).toBeNull()
		expect(
			tipoDaTransicao({ de: em('/abertura', 1), para: em('/consentimento', 2), movimentoReduzido: true }),
		).toBeNull()
	})
})

describe('a ponte com o roteador (`defaultViewTransition.types`)', () => {
	const local = (pathname: string, indice: number) => ({ pathname, state: { __TSR_index: indice } })

	it('devolve o tipo numa lista, e `false` para não animar', () => {
		const tipos = tiposParaORoteador(() => false)
		expect(tipos({ fromLocation: local('/abertura', 1), toLocation: local('/consentimento', 2) })).toEqual([
			'avancar',
		])
		expect(tipos({ toLocation: local('/abertura', 0) })).toBe(false)
	})

	it('pergunta o movimento reduzido a cada navegação, e não na montagem', () => {
		let reduzido = false
		const tipos = tiposParaORoteador(() => reduzido)
		const ida = { fromLocation: local('/abertura', 1), toLocation: local('/consentimento', 2) }
		expect(tipos(ida)).toEqual(['avancar'])
		reduzido = true
		expect(tipos(ida)).toBe(false)
	})
})
