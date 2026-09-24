import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { mensagemDoErro } from './errosDaNegociacao'

describe('hub · texto do erro das ações da negociação', () => {
	it('os textos fixados pelas fases 1A–1D', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'FINANCIAMENTO_SO_PELA_SINALIZACAO'))).toBe(
			'O financiamento começa quando o corretor sinaliza a documentação anexada.',
		)
		expect(mensagemDoErro(new ErroDaApi(409, 'SEM_CORRESPONDENTE_DISPONIVEL'))).toBe(
			'Nenhum correspondente está disponível agora. A documentação continua anexada e nada foi alterado. Tente de novo mais tarde ou avise o administrador.',
		)
		expect(mensagemDoErro(new ErroDaApi(409, 'DOCUMENTACAO_INCOMPLETA'))).toBe(
			'Ainda faltam documentos obrigatórios (RG/CPF e comprovante de residência). Veja o que falta em Documentos do cliente.',
		)
		expect(mensagemDoErro(new ErroDaApi(409, 'PEDIDO_ANTIGO_PENDENTE'))).toBe(
			'Há um pedido antigo desta negociação esperando o administrador. Ele precisa decidi-lo antes.',
		)
	})
	it('código sem texto próprio, ou erro que não é da API, cai no genérico', () => {
		expect(mensagemDoErro(new ErroDaApi(500, 'ERRO_INESPERADO'))).toBe(
			'Não foi possível concluir. Tente de novo.',
		)
		expect(mensagemDoErro(new Error('rede'))).toBe('Não foi possível concluir. Tente de novo.')
	})
})

describe('hub · texto do erro da abertura direta (fase 1D)', () => {
	/** A 1D fecha a abertura direta ao corretor: o processo nasce da sinalização da documentação. */
	it('USE_A_SINALIZACAO aponta para a documentação anexada', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'USE_A_SINALIZACAO'))).toBe(
			'O processo na Caixa nasce da documentação anexada. Use "Documentação anexada" na negociação.',
		)
	})
})
