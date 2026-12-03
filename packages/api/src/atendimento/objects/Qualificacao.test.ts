import { describe, expect, it } from 'bun:test'
import { Qualificacao, TETO_DO_MCMV_EM_CENTAVOS } from './Qualificacao'

const completa = (parcial: Parameters<Qualificacao['com']>[0] = {}) =>
	Qualificacao.vazia().com({
		rendaCentavos: 280_000,
		carteiraAssinada: true,
		fgts: true,
		restricaoNoNome: false,
		nome: 'Maria',
		telefone: '83998765432',
		interesse: '2 quartos em Mangabeira',
		...parcial,
	})

describe('Qualificacao', () => {
	it('vazia, falta tudo menos o interesse', () => {
		expect(Qualificacao.vazia().faltando()).toEqual([
			'rendaCentavos',
			'carteiraAssinada',
			'fgts',
			'restricaoNoNome',
			'nome',
			'telefone',
		])
		expect(Qualificacao.vazia().completa).toBe(false)
	})

	it('nunca pergunta de novo o que já foi dito', () => {
		const comRenda = Qualificacao.vazia().com({ rendaCentavos: 280_000 })
		expect(comRenda.faltando()).not.toContain('rendaCentavos')

		const depois = comRenda.com({ rendaCentavos: null, fgts: false })
		expect(depois.rendaCentavos).toBe(280_000)
		expect(depois.faltando()).not.toContain('rendaCentavos')
		expect(depois.faltando()).not.toContain('fgts')
	})

	it('a resposta "não" conta como dita', () => {
		const q = Qualificacao.vazia().com({ carteiraAssinada: false, restricaoNoNome: false })
		expect(q.faltando()).not.toContain('carteiraAssinada')
		expect(q.faltando()).not.toContain('restricaoNoNome')
	})

	it('completa com as seis respostas, sem interesse', () => {
		expect(completa({ interesse: null }).completa).toBe(true)
	})

	it('o WhatsApp sai só com dígitos e sem o DDI', () => {
		expect(Qualificacao.vazia().com({ telefone: '+55 83 99876-5432' }).telefone).toBe('83998765432')
	})

	it.each([['123'], ['abc']])('recusa o telefone %p', telefone => {
		expect(() => Qualificacao.vazia().com({ telefone })).toThrow('QUALIFICACAO_INVALIDA')
	})

	it.each([[0], [-1], [1.5], [2_147_483_648]])('recusa a renda %p', rendaCentavos => {
		expect(() => Qualificacao.vazia().com({ rendaCentavos })).toThrow('QUALIFICACAO_INVALIDA')
	})

	it('texto em branco não conta como dito', () => {
		expect(Qualificacao.vazia().com({ nome: '   ' }).faltando()).toContain('nome')
		expect(Qualificacao.vazia().com({ nome: '  Maria ' }).nome).toBe('Maria')
	})

	it('recusa nome maior que a coluna', () => {
		expect(() => Qualificacao.vazia().com({ nome: 'a'.repeat(121) })).toThrow('QUALIFICACAO_INVALIDA')
	})

	describe('D-18: renda acima do teto do MCMV', () => {
		it('o teto é R$ 13.000', () => {
			expect(TETO_DO_MCMV_EM_CENTAVOS).toBe(1_300_000)
		})

		it('acima é só o que passa do teto', () => {
			expect(completa({ rendaCentavos: 1_300_000 }).acimaDoTeto).toBe(false)
			expect(completa({ rendaCentavos: 1_300_001 }).acimaDoTeto).toBe(true)
			expect(Qualificacao.vazia().acimaDoTeto).toBe(false)
		})

		it('o resumo avisa e não promete subsídio', () => {
			const resumo = completa({ rendaCentavos: 1_500_000 }).resumo()
			expect(resumo.startsWith('Renda acima do MCMV')).toBe(true)
			expect(resumo).toContain('R$ 15.000')
			expect(resumo.toLowerCase()).not.toContain('subsídio')
		})
	})

	describe('resumo para a observação do lead', () => {
		it('o exemplo da spec', () => {
			expect(completa().resumo()).toBe(
				'Renda R$ 2.800, carteira assinada, tem FGTS, sem restrição. Quer 2 quartos em Mangabeira.',
			)
		})

		it('o que não barra aparece para o corretor (D-14)', () => {
			const resumo = completa({ restricaoNoNome: true, carteiraAssinada: false, fgts: false }).resumo()
			expect(resumo).toContain('com restrição no nome')
			expect(resumo).toContain('sem carteira assinada')
			expect(resumo).toContain('sem FGTS')
		})

		it('centavos aparecem quando há', () => {
			expect(completa({ rendaCentavos: 280_050 }).resumo()).toContain('R$ 2.800,50')
		})

		it('cabe nos 500 caracteres da observação', () => {
			const resumo = completa({ interesse: 'x'.repeat(600) }).resumo()
			expect(resumo.length).toBe(500)
		})
	})
})
