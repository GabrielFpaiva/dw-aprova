import { describe, expect, it } from 'bun:test'
import { achatarLevas, chaveDaLinha } from './documentosPorLeva'

const item = (tipo: string, situacao: string | null) => ({
	tipo,
	documento: situacao ? { situacao } : null,
})

describe('hub · B09 enquanto o desenho por leva não chega', () => {
	it('junta as duas levas e os de fora numa lista, e soma o contador das levas', () => {
		const saida = achatarLevas({
			levas: [
				{
					leva: 'PRIMEIRA',
					itens: [item('RG_CPF', 'APROVADO'), item('CONTRACHEQUE', null)],
					aprovados: 1,
					exigidos: 2,
				},
				{ leva: 'SEGUNDA', itens: [item('FGTS', 'APROVADO')], aprovados: 1, exigidos: 1 },
			],
			outros: [item('CARTEIRA_TRABALHO', 'AGUARDANDO_REVISAO')],
		})

		expect(saida.itens.map(i => i.tipo)).toEqual(['RG_CPF', 'CONTRACHEQUE', 'FGTS', 'CARTEIRA_TRABALHO'])
		expect(saida.aprovados).toBe(2)
		expect(saida.exigidos).toBe(3)
	})
})

describe('hub · a linha da B09 tem chave própria, não o tipo', () => {
	it('duas vagas de contracheque, uma com documento e outra vazia, têm chaves diferentes', () => {
		const itens = [
			{ tipo: 'CONTRACHEQUE', documento: { id: 'doc-1' } },
			{ tipo: 'CONTRACHEQUE', documento: null },
			{ tipo: 'CONTRACHEQUE', documento: null },
		]
		const chaves = itens.map(chaveDaLinha)
		expect(chaves).toEqual(['doc-1', 'CONTRACHEQUE-1', 'CONTRACHEQUE-2'])
		expect(new Set(chaves).size).toBe(3)
	})
})
