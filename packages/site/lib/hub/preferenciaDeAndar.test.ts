import { describe, expect, it } from 'bun:test'
import {
	detalheDoImovel,
	imovelDoCliente,
	PREFERENCIAS_DE_ANDAR,
	rotuloDaPreferencia,
} from './preferenciaDeAndar'

/** Task 93 (reunião de 08/10): o cliente não escolhe unidade, só a preferência de andar. */
describe('hub · preferência de andar', () => {
	it('as três opções, na ordem do prédio', () => {
		expect(PREFERENCIAS_DE_ANDAR.map(p => [p.id, p.rotulo])).toEqual([
			['TERREO', 'Térreo'],
			['INTERMEDIARIO', 'Andar intermediário'],
			['ULTIMO', 'Último andar'],
		])
	})

	it('rótulo da preferência; valor desconhecido ou ausente é null', () => {
		expect(rotuloDaPreferencia('ULTIMO')).toBe('Último andar')
		expect(rotuloDaPreferencia('COBERTURA')).toBeNull()
		expect(rotuloDaPreferencia(null)).toBeNull()
		expect(rotuloDaPreferencia(undefined)).toBeNull()
	})

	it('a negociação de antes mostra a unidade; a nova, a preferência; sem nenhuma, o texto neutro', () => {
		expect(imovelDoCliente({ bloco: 'T2', numero: '411', preferenciaAndar: null })).toBe('T2 · 411')
		expect(imovelDoCliente({ bloco: null, numero: null, preferenciaAndar: 'TERREO' })).toBe('Térreo')
		// a API de antes ainda no ar não traz a preferência; a nova sem unidade, também não
		expect(imovelDoCliente({ bloco: null, numero: null })).toBe('Andar a combinar')
	})
})

describe('hub · detalhe do imóvel sem unidade', () => {
	it('junta só o que existe: a negociação nova não tem metragem nem quartos', () => {
		expect(detalheDoImovel({ metragem: '61.00', quartos: 2, valor: '281000.00' })).toBe(
			'61 m² · 2 quartos · R$ 281.000',
		)
		expect(detalheDoImovel({ metragem: null, quartos: null, valor: '281000.00' })).toBe('R$ 281.000')
		expect(detalheDoImovel({ metragem: '45.00', quartos: 1, valor: null })).toBe('45 m² · 1 quarto')
		expect(detalheDoImovel({ metragem: null, valor: null })).toBe('Valor a informar')
	})
})
