import { describe, expect, it } from 'bun:test'
import {
	lerOrdemDosLeads,
	ORDEM_PADRAO_DOS_LEADS,
	ordemNaUrl,
	outraOrdem,
	rotuloDaOrdem,
} from './ordemDosLeads'

/**
 * O botão "Mais recentes / Mais antigos" das listas de leads (A02 e B02, pedido da Jhulyenne em 17/11): o lead
 * cadastrado por último ficava na última página, e com a lista crescendo ela passaria páginas para achá-lo.
 */
describe('hub · ordem das listas de leads', () => {
	it('sem ordem na URL (ou com uma que a tela não conhece), os mais recentes', () => {
		expect(ORDEM_PADRAO_DOS_LEADS).toBe('RECENTES')
		expect(lerOrdemDosLeads(null)).toBe('RECENTES')
		expect(lerOrdemDosLeads('QUALQUER')).toBe('RECENTES')
		expect(lerOrdemDosLeads('RECENTES')).toBe('RECENTES')
		expect(lerOrdemDosLeads('ANTIGOS')).toBe('ANTIGOS')
	})

	it('um clique troca para a outra', () => {
		expect(outraOrdem('RECENTES')).toBe('ANTIGOS')
		expect(outraOrdem('ANTIGOS')).toBe('RECENTES')
	})

	it('a URL só guarda a que não é a padrão', () => {
		expect(ordemNaUrl('RECENTES')).toBeNull()
		expect(ordemNaUrl('ANTIGOS')).toBe('ANTIGOS')
	})

	it('o botão diz a ordem em que a lista está', () => {
		expect(rotuloDaOrdem('RECENTES')).toBe('Mais recentes')
		expect(rotuloDaOrdem('ANTIGOS')).toBe('Mais antigos')
	})
})
