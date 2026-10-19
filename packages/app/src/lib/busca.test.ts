import { describe, expect, it } from 'bun:test'
import type { ItemDaVitrine } from '../api/tipos'
import { filtrarPorBairro } from './busca'

const item = (nome: string, bairro: string): ItemDaVitrine => ({
	id: nome,
	nome,
	bairro,
	cidade: 'João Pessoa',
	uf: 'PB',
	fotos: [],
	quartos: null,
	metragem: null,
})
const itens = [item('Jardim Sul', 'Mangabeira'), item('Bela Vista', 'Bancários'), item('Mar Azul', 'Manaíra')]

describe('busca por bairro', () => {
	it('vazia devolve tudo', () => expect(filtrarPorBairro(itens, '  ')).toHaveLength(3))
	it('ignora acento e caixa', () => {
		expect(filtrarPorBairro(itens, 'bancarios').map(i => i.nome)).toEqual(['Bela Vista'])
		expect(filtrarPorBairro(itens, 'MANAÍRA').map(i => i.nome)).toEqual(['Mar Azul'])
	})
	it('acha por pedaço do nome do bairro', () => {
		expect(filtrarPorBairro(itens, 'man').map(i => i.nome)).toEqual(['Jardim Sul', 'Mar Azul'])
	})
	it('espaço em volta não conta', () => {
		expect(filtrarPorBairro(itens, ' bancários ').map(i => i.nome)).toEqual(['Bela Vista'])
	})
})
