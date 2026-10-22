import { describe, expect, it } from 'bun:test'
import {
	escolherFrase,
	esquecerAbertura,
	type FaixaDoDia,
	FRASE_DO_DESENHO,
	FRASES_DA_SAUDACAO,
	faixaDoDia,
	fraseDestaAbertura,
	primeiroNome,
	quadroDaDigitacao,
} from './saudacao'

const FAIXAS: FaixaDoDia[] = ['manha', 'tarde', 'noite']

describe('as frases da saudação do Explorar (task 114)', () => {
	it('20 por faixa, nenhuma repetida', () => {
		for (const faixa of FAIXAS) expect(FRASES_DA_SAUDACAO[faixa]).toHaveLength(20)
		const todas = FAIXAS.flatMap(f => FRASES_DA_SAUDACAO[f])
		expect(new Set(todas).size).toBe(60)
	})

	it('cada uma cabe no topo (até 22 caracteres, como a do desenho) e termina com pontuação', () => {
		expect(FRASE_DO_DESENHO).toBe('Qual será o seu lar?')
		for (const frase of FAIXAS.flatMap(f => FRASES_DA_SAUDACAO[f])) {
			expect(frase.length).toBeLessThanOrEqual(22)
			expect(frase).toMatch(/[?!.]$/)
		}
	})

	it('a faixa pela hora: manhã das 5 às 11, tarde das 12 às 17, noite das 18 às 4', () => {
		expect([5, 11, 12, 17, 18, 23, 0, 4].map(faixaDoDia)).toEqual([
			'manha',
			'manha',
			'tarde',
			'tarde',
			'noite',
			'noite',
			'noite',
			'noite',
		])
	})
})

describe('a frase de cada abertura', () => {
	it('sorteia na faixa e não repete a da abertura anterior', () => {
		const frases = FRASES_DA_SAUDACAO.manha
		expect(escolherFrase('manha', { anterior: null, sortear: () => 0 })).toBe(frases[0])
		// o sorteio que cairia na anterior pula para a seguinte
		expect(escolherFrase('manha', { anterior: frases[0], sortear: () => 0 })).toBe(frases[1])
		expect(escolherFrase('manha', { anterior: frases[19], sortear: () => 0.999 })).toBe(frases[0])
	})

	it('a anterior de outra faixa não conta', () => {
		const frases = FRASES_DA_SAUDACAO.noite
		expect(escolherFrase('noite', { anterior: FRASES_DA_SAUDACAO.manha[0], sortear: () => 0 })).toBe(
			frases[0],
		)
	})
})

describe('o primeiro nome do cadastro', () => {
	it('só o primeiro, com a inicial maiúscula, também do nome todo em maiúsculas', () => {
		expect(primeiroNome('  ana paula santos ')).toBe('Ana')
		expect(primeiroNome('JOSÉ CARLOS')).toBe('José')
		expect(primeiroNome('Maria-Clara Lima')).toBe('Maria-Clara')
	})

	it('nome comprido demais para o título é cortado com reticências', () => {
		const longo = primeiroNome('a'.repeat(120)) as string
		expect(longo).toHaveLength(14)
		expect(longo.endsWith('…')).toBe(true)
		expect(primeiroNome('Maximiliano')).toBe('Maximiliano')
	})

	it('sem nome no cadastro (quem entrou pelo app), nenhum', () => {
		expect(primeiroNome(null)).toBeNull()
		expect(primeiroNome('   ')).toBeNull()
	})
})

describe('a digitação, quadro a quadro', () => {
	const texto = 'Tudo bem?'

	it('espera um instante, depois uma letra por vez, até a frase inteira', () => {
		expect(quadroDaDigitacao(texto, 0).letras).toBe(0)
		expect(quadroDaDigitacao(texto, 400).letras).toBe(0)
		expect(quadroDaDigitacao(texto, 455).letras).toBe(1)
		expect(quadroDaDigitacao(texto, 400 + 55 * 4).letras).toBe(4)
		expect(quadroDaDigitacao(texto, 60_000).letras).toBe(texto.length)
	})

	it('o cursor fica enquanto digita e pisca um pouco depois, e então some', () => {
		const fim = 400 + 55 * texto.length
		expect(quadroDaDigitacao(texto, 100).cursor).toBe(true)
		expect(quadroDaDigitacao(texto, fim + 2_000).cursor).toBe(true)
		expect(quadroDaDigitacao(texto, fim + 2_500).cursor).toBe(false)
	})
})

describe('a frase desta abertura do app', () => {
	const aparelho = (inicial: string | null = null) => {
		let guardada = inicial
		return {
			getItem: () => guardada,
			setItem: (_: string, valor: string) => {
				guardada = valor
			},
			lida: () => guardada,
		}
	}
	const as9h = new Date(2026, 9, 22, 9, 0)

	it('sorteia uma vez por abertura: a segunda chamada devolve a mesma', () => {
		esquecerAbertura()
		const guardado = aparelho()
		const primeira = fraseDestaAbertura(as9h, guardado)
		expect(FRASES_DA_SAUDACAO.manha).toContain(primeira)
		expect(fraseDestaAbertura(new Date(2026, 9, 22, 20, 0), guardado)).toBe(primeira)
		expect(guardado.lida()).toBe(primeira)
	})

	it('não repete a da abertura anterior, guardada no aparelho', () => {
		for (const anterior of FRASES_DA_SAUDACAO.manha) {
			esquecerAbertura()
			expect(fraseDestaAbertura(as9h, aparelho(anterior))).not.toBe(anterior)
		}
	})

	it('sem o armazenamento do aparelho (bloqueado), sorteia do mesmo jeito', () => {
		esquecerAbertura()
		const quebrado = {
			getItem: (): string | null => {
				throw new Error('bloqueado')
			},
			setItem: () => {
				throw new Error('bloqueado')
			},
		}
		expect(FRASES_DA_SAUDACAO.manha).toContain(fraseDestaAbertura(as9h, quebrado))
	})
})
