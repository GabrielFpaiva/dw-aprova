import { describe, expect, it } from 'bun:test'
import { ErroDaApi, ErroDeRede } from '../api/erros'
import { acaoDoErro } from '../telas/acaoDoErro'
import { contagemDeImoveis, erroDoImovel, previaDoImovel, resumoDoCartao, textoDaFaixa } from './imovel'

/** A faixa da vitrine é `{ de, ate }` (I3): um texto errado aqui dizia "undefined a undefined quartos". */
describe('texto da faixa de quartos e metragem', () => {
	it('uma faixa de um valor só', () => {
		expect(textoDaFaixa({ de: 2, ate: 2 }, { de: 45, ate: 45 })).toBe('2 quartos · 45 m²')
	})
	it('faixa de verdade', () => {
		expect(textoDaFaixa({ de: 2, ate: 3 }, { de: 42, ate: 60 })).toBe('2 a 3 quartos · 42 a 60 m²')
	})
	it('singular', () => expect(textoDaFaixa({ de: 1, ate: 1 }, null)).toBe('1 quarto'))
	it('metragem com centavo, em português', () => {
		expect(textoDaFaixa(null, { de: 45.5, ate: 45.5 })).toBe('45,5 m²')
	})
	it('sem faixa (nenhuma unidade disponível), some', () => expect(textoDaFaixa(null, null)).toBe(''))
})

describe('resumo do cartão', () => {
	it('bairro e faixa', () => {
		expect(
			resumoDoCartao({ bairro: 'Mangabeira', quartos: { de: 2, ate: 2 }, metragem: { de: 45, ate: 45 } }),
		).toBe('Mangabeira · 2 quartos · 45 m²')
	})
	it('sem faixa, só o bairro', () => {
		expect(resumoDoCartao({ bairro: 'Geisel', quartos: null, metragem: null })).toBe('Geisel')
	})
})

describe('contagem', () => {
	it('plural, singular e zero', () => {
		expect(contagemDeImoveis(18)).toBe('18 imóveis')
		expect(contagemDeImoveis(1)).toBe('1 imóvel')
		expect(contagemDeImoveis(0)).toBe('0 imóveis')
	})
})

describe('erro do imóvel pelo endereço', () => {
	it('o id que a API recusa (400, endereço digitado à mão) vira "imóvel não encontrado", com "Ver outros imóveis"', () => {
		const e = erroDoImovel(new ErroDaApi(400, 'ENTRADA_INVALIDA'))
		expect(e).toBeInstanceOf(ErroDaApi)
		expect((e as ErroDaApi).codigo).toBe('EMPREENDIMENTO_NAO_ENCONTRADO')
		expect(acaoDoErro(e).tipo).toBe('explorar')
	})
	it('o resto passa igual', () => {
		const rede = new ErroDeRede()
		expect(erroDoImovel(rede)).toBe(rede)
		const outro = new ErroDaApi(404, 'EMPREENDIMENTO_NAO_ENCONTRADO')
		expect(erroDoImovel(outro)).toBe(outro)
	})
})

describe('prévia do imóvel pela vitrine', () => {
	const item = {
		id: 'e1',
		nome: 'Vila Real',
		bairro: 'Bessa',
		cidade: '',
		uf: '',
		fotos: ['https://fotos/1.jpg', 'https://fotos/2.jpg'],
		quartos: null,
		metragem: null,
	}

	it('o detalhe abre já com nome, fotos e bairro da vitrine, sem esperar a API', () => {
		const previa = previaDoImovel(item)
		expect(previa.nome).toBe('Vila Real')
		expect(previa.galeria).toEqual(['https://fotos/1.jpg', 'https://fotos/2.jpg'])
		expect(previa.endereco.bairro).toBe('Bessa')
	})

	it('o que só a API sabe fica vazio, e o bloco some até ela responder (nada de "R$ 0")', () => {
		const previa = previaDoImovel(item)
		expect(previa.valor).toBeNull()
		expect(previa.descricao).toBe('')
		expect(previa.caracteristicas).toEqual([])
	})
})
