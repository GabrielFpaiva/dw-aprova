import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	chaveDaVaga,
	corpoDoPersonalizado,
	detalheDoPedido,
	mensagemDoPersonalizado,
	pedidoCompleto,
	vagaDaChave,
} from './documentoPersonalizado'

/** Task 89 (reunião de 08/10): o documento fora da lista, pedido ou anexado com nome e descrição. */
describe('hub · documento personalizado', () => {
	it('a chave da linha leva a vaga, e volta dela', () => {
		const chave = chaveDaVaga('7c1e2d3f')
		expect(vagaDaChave(chave)).toBe('7c1e2d3f')
		expect(vagaDaChave('COMPROVANTE_RESIDENCIA')).toBeNull()
	})

	it('nome e descrição preenchidos, no tamanho que a API aceita', () => {
		expect(pedidoCompleto({ nome: 'Declaração do empregador', descricao: 'Com o salário' })).toBe(true)
		expect(pedidoCompleto({ nome: '   ', descricao: 'Com o salário' })).toBe(false)
		expect(pedidoCompleto({ nome: 'Declaração', descricao: '' })).toBe(false)
		expect(pedidoCompleto({ nome: 'x'.repeat(121), descricao: 'ok' })).toBe(false)
		expect(pedidoCompleto({ nome: 'ok', descricao: 'x'.repeat(501) })).toBe(false)
	})

	it('o corpo vai sem os espaços das pontas', () => {
		expect(corpoDoPersonalizado({ nome: '  Declaração ', descricao: ' assinada  ' })).toEqual({
			nome: 'Declaração',
			descricao: 'assinada',
		})
	})

	it('o pedido pendente diz o que pedir, quem pediu e quando', () => {
		expect(
			detalheDoPedido({
				descricao: 'Com o salário de setembro',
				pedidoPorNome: 'Rodrigo Caldas',
				pedidoEm: new Date('2026-10-08T12:00:00-03:00'),
			}),
		).toBe('Com o salário de setembro · pedido por Rodrigo Caldas em 08/10')
		expect(
			detalheDoPedido({
				descricao: 'Assinada',
				pedidoPorNome: null,
				pedidoEm: new Date('2026-10-08T12:00:00-03:00'),
			}),
		).toBe('Assinada · pedido em 08/10')
	})

	it('a recusa da API vira texto', () => {
		expect(mensagemDoPersonalizado(new ErroDaApi(404, 'DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO'))).toBe(
			'Esse pedido não é mais desta negociação. Atualize a página.',
		)
		expect(mensagemDoPersonalizado(new ErroDaApi(404, 'DOCUMENTO_NAO_ENCONTRADO'))).toBe(
			'A negociação deste cliente não recebe mais documentos. Atualize a página.',
		)
		expect(mensagemDoPersonalizado(new ErroDaApi(409, 'DOCUMENTO_JA_ANEXADO'))).toContain('já foi anexado')
		expect(mensagemDoPersonalizado(new Error('rede'))).toBe('Não foi possível enviar agora. Tente de novo.')
	})
})
