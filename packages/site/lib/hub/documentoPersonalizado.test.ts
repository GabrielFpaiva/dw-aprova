import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	chaveDaVaga,
	corpoDoAnexoPersonalizado,
	corpoDoPersonalizado,
	detalheDoPedido,
	encerraOCancelamento,
	mensagemDoCancelamento,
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

	/**
	 * Review da #222: o primeiro passo do anexo abre a vaga. Se o envio do arquivo falha depois disso, a
	 * nova tentativa tem de ir na mesma vaga — mandando nome e descrição de novo, a API abria um segundo
	 * pedido igual, e o primeiro ficava pendente para sempre.
	 */
	it('a nova tentativa vai na vaga que a primeira abriu, sem nome nem descrição', () => {
		const arquivo = { name: 'declaracao.pdf', type: 'application/pdf', size: 1200 }
		const pedido = { nome: ' Declaração ', descricao: 'assinada ' }

		expect(corpoDoAnexoPersonalizado({ negociacaoId: 'n1', pedido, arquivo, vagaId: null })).toEqual({
			negociacaoId: 'n1',
			nome: 'Declaração',
			descricao: 'assinada',
			nomeArquivo: 'declaracao.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1200,
		})
		expect(corpoDoAnexoPersonalizado({ negociacaoId: 'n1', pedido, arquivo, vagaId: 'v1' })).toEqual({
			negociacaoId: 'n1',
			personalizadoId: 'v1',
			nomeArquivo: 'declaracao.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1200,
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

describe('hub · A23, o arquivo acima do limite no personalizado', () => {
	const erro = new ErroDaApi(422, 'ARQUIVO_ACIMA_DO_LIMITE')

	it('com a tela relida, diz que foi atualizada', () => {
		expect(mensagemDoPersonalizado(erro, true)).toBe(
			'O arquivo passa do limite de tamanho, que mudou. A tela foi atualizada: escolha um arquivo menor.',
		)
	})

	it('sem a releitura, nao diz que atualizou', () => {
		expect(mensagemDoPersonalizado(erro, false)).toBe(
			'O arquivo passa do limite de tamanho, que mudou. Atualize a página para ver a situação de agora.',
		)
	})

	it('sem informar a releitura, nao afirma que atualizou', () => {
		expect(mensagemDoPersonalizado(erro)).not.toContain('A tela foi atualizada')
	})
})

/** Task 97: a recusa ao cancelar um pedido de documento personalizado. */
describe('hub · cancelar pedido de documento', () => {
	it('cada recusa da API tem o seu texto', () => {
		expect(mensagemDoCancelamento(new ErroDaApi(409, 'PEDIDO_COM_ANEXO'))).toContain('já tem arquivo')
		expect(mensagemDoCancelamento(new ErroDaApi(403, 'PEDIDO_DE_OUTRA_PESSOA'))).toContain('quem pediu')
		expect(mensagemDoCancelamento(new ErroDaApi(404, 'DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO'))).toContain(
			'não existe mais',
		)
		expect(mensagemDoCancelamento(new Error('rede'))).toBe('Não foi possível cancelar agora. Tente de novo.')
	})

	it('o que muda a tela fecha o diálogo e relê; a falha de rede deixa tentar de novo', () => {
		expect(encerraOCancelamento(new ErroDaApi(409, 'PEDIDO_COM_ANEXO'))).toBe(true)
		expect(encerraOCancelamento(new ErroDaApi(404, 'DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO'))).toBe(true)
		expect(encerraOCancelamento(new ErroDaApi(403, 'PEDIDO_DE_OUTRA_PESSOA'))).toBe(true)
		expect(encerraOCancelamento(new Error('rede'))).toBe(false)
	})
})
