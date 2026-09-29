import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { mensagemDoErro, mensagemDoErroDaEntrega } from './errosDaNegociacao'

describe('hub · texto do erro das ações da negociação', () => {
	it('os textos fixados pelas fases 1A–1D', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'FINANCIAMENTO_SO_PELA_SINALIZACAO'))).toBe(
			'O financiamento começa quando o corretor sinaliza a documentação anexada.',
		)
		expect(mensagemDoErro(new ErroDaApi(409, 'SEM_CORRESPONDENTE_DISPONIVEL'))).toBe(
			'Nenhum correspondente está disponível agora. A documentação continua anexada e nada foi alterado. Tente de novo mais tarde ou avise o Dono.',
		)
		expect(mensagemDoErro(new ErroDaApi(409, 'DOCUMENTACAO_INCOMPLETA'))).toBe(
			'Ainda faltam documentos da primeira leva. Veja o que falta em Documentos do cliente.',
		)
	})

	/** Spec 2026-09-28: a primeira leva depende da renda, e a sinalização a cobra antes de contar. */
	it('RENDA_NAO_DECLARADA pede a renda do cliente', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'RENDA_NAO_DECLARADA'))).toBe(
			'Declare a renda do cliente em Documentos do cliente: ela define se a primeira leva pede contracheque.',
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
			'O processo de financiamento nasce da documentação anexada. Use "Documentação anexada" na negociação.',
		)
	})
})

describe('hub · erros das ações do financiamento (fase 1E-b)', () => {
	/** A B08 estava velha: a etapa ou o processo mudaram por baixo dela. A tela recarrega junto. */
	it('etapa ou processo que mudaram pedem para atualizar a página', () => {
		for (const codigo of [
			'ETAPA_NAO_ADMITE_SINALIZACAO',
			'DOCUMENTACAO_JA_SINALIZADA',
			'TRANSICAO_DE_PROCESSO_INVALIDA',
			'PROCESSO_NAO_ENCONTRADO',
		])
			expect(mensagemDoErro(new ErroDaApi(409, codigo))).toBe(
				'A negociação mudou de etapa. Atualize a página.',
			)
	})
})

describe('hub · erros da entrega do imóvel (task 12 do backlog)', () => {
	it('a negociação que já saiu do contrato assinado pede para atualizar a página', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'TRANSICAO_DE_NEGOCIACAO_INVALIDA'))).toBe(
			'A negociação mudou de etapa. Atualize a página.',
		)
	})
	it('a unidade fora de reserva não deixa entregar, e o Dono precisa saber', () => {
		expect(mensagemDoErroDaEntrega(new ErroDaApi(409, 'TRANSICAO_DE_UNIDADE_INVALIDA'))).toBe(
			'A unidade desta negociação não está reservada, e a entrega não pode ser registrada. Avise o Dono.',
		)
	})
	/** O "Escolha outra" do mapa comum pede um seletor que o diálogo da entrega não tem (revisar-pr, seção 4). */
	it('a unidade que sumiu ou mudou por baixo não manda escolher outra', () => {
		expect(mensagemDoErroDaEntrega(new ErroDaApi(409, 'UNIDADE_INDISPONIVEL'))).toBe(
			'A unidade desta negociação não está reservada, e a entrega não pode ser registrada. Avise o Dono.',
		)
	})
	it('o resto é o mapa comum', () => {
		expect(mensagemDoErroDaEntrega(new ErroDaApi(409, 'NEGOCIACAO_ENCERRADA'))).toBe(
			'A negociação mudou de etapa. Atualize a página.',
		)
	})
	/**
	 * O mapa é de todas as ações: o cancelamento do Dono e as decisões de pedido também respondem
	 * `TRANSICAO_DE_UNIDADE_INVALIDA`, e não podem falar de entrega (nem mandar o Dono avisar o Dono).
	 */
	it('fora da entrega, o erro da unidade não fala de entrega', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'TRANSICAO_DE_UNIDADE_INVALIDA'))).not.toContain('entrega')
	})
})
