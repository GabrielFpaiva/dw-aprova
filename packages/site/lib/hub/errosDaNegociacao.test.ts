import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	mensagemDoContrato,
	mensagemDoErro,
	mensagemDoErroDaEntrega,
	mensagemDoErroDoAssinado,
	mensagemDoErroDoContato,
} from './errosDaNegociacao'

describe('hub · texto do erro das ações da negociação', () => {
	it('os textos fixados pelas fases 1A–1D', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'FINANCIAMENTO_SO_PELA_SINALIZACAO'))).toBe(
			'O financiamento começa quando o corretor sinaliza a documentação anexada.',
		)
		expect(mensagemDoErro(new ErroDaApi(409, 'SEM_CORRESPONDENTE_DISPONIVEL'))).toBe(
			'Nenhum correspondente está disponível agora. A documentação continua anexada e nada foi alterado. Tente de novo mais tarde ou avise o Gerente.',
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
	/** Task 105: o aceite espera a primeira leva aprovada, e quem aprova é o correspondente. */
	it('DOCUMENTOS_NAO_APROVADOS no aceite diz que espera o correspondente', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'DOCUMENTOS_NAO_APROVADOS'))).toBe(
			'O correspondente ainda não aprovou todos os documentos da primeira leva. O aceite espera a aprovação.',
		)
	})

	/** Task 88: o formulário assinado que o corretor sobe na B08. */
	it('o assinado pelo corretor diz o que houve com o PDF ou com o marco', () => {
		expect(mensagemDoErroDoAssinado(new ErroDaApi(409, 'MARCO_JA_REGISTRADO'))).toBe(
			'O formulário assinado já foi registrado. A tela já foi atualizada.',
		)
		expect(mensagemDoErroDoAssinado(new ErroDaApi(422, 'FORMULARIO_INVALIDO'))).toBe(
			'O arquivo não é um PDF válido. Escolha o PDF do formulário assinado.',
		)
		expect(mensagemDoErroDoAssinado(new ErroDaApi(409, 'FORMULARIO_NAO_ENVIADO'))).toBe(
			'O PDF não chegou ao Hub. Tente de novo.',
		)
		expect(mensagemDoErroDoAssinado(new ErroDaApi(422, 'ARQUIVO_ACIMA_DO_LIMITE'))).toBe(
			'O PDF passa do limite de tamanho de arquivo. Escolha um arquivo menor.',
		)
		// o resto é o mapa comum da negociação
		expect(mensagemDoErroDoAssinado(new ErroDaApi(409, 'NEGOCIACAO_ENCERRADA'))).toBe(
			mensagemDoErro(new ErroDaApi(409, 'NEGOCIACAO_ENCERRADA')),
		)
	})

	/**
	 * Review da #219: `MARCO_JA_REGISTRADO` também é a recusa da entrevista da renda informal (marcada em
	 * outra aba), que passa pelo mapa comum. Lá ele não pode falar do formulário assinado.
	 */
	it('os textos do assinado não vazam para as outras ações do financiamento', () => {
		for (const codigo of ['MARCO_JA_REGISTRADO', 'FORMULARIO_INVALIDO', 'ARQUIVO_ACIMA_DO_LIMITE']) {
			const texto = mensagemDoErro(new ErroDaApi(409, codigo))
			expect(texto).not.toContain('assinado')
			expect(texto).not.toContain('PDF')
		}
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
		])
			expect(mensagemDoErro(new ErroDaApi(409, codigo))).toBe(
				'A negociação mudou de etapa. Atualize a página.',
			)
	})
})

/**
 * Os códigos que as rotas das ações da negociação e do financiamento mapeiam (`conducao` e
 * `financiamento`, em `packages/api`) e que caíam no "Tente de novo": a ação falha igual na segunda
 * vez, porque a tela estava velha ou o dado não existe mais.
 */
describe('hub · códigos das ações que não podem cair no genérico', () => {
	const GENERICA = 'Não foi possível concluir. Tente de novo.'
	for (const [status, codigo] of [
		[404, 'NEGOCIACAO_NAO_ENCONTRADA'],
		[409, 'TRANSICAO_DE_NEGOCIACAO_INVALIDA'],
		[422, 'TRANSICAO_DE_NEGOCIACAO_INVALIDA'],
		[409, 'TRANSICAO_DE_UNIDADE_INVALIDA'],
		[422, 'MOTIVO_OBRIGATORIO'],
		[409, 'PROCESSO_JA_ABERTO'],
		[404, 'RETORNO_NAO_ENCONTRADO'],
		[409, 'PENDENCIA_JA_RESOLVIDA'],
		[422, 'RETORNO_NAO_ADMITE_RESOLUCAO'],
		[409, 'CORRECAO_EM_ABERTO'],
		[404, 'PDF_DA_SIMULACAO_INEXISTENTE'],
		[409, 'ARQUIVO_DA_SIMULACAO_NAO_ENCONTRADO'],
		// task 101, item 5 (A10–A12)
		[422, 'ENTREVISTA_SO_RENDA_INFORMAL'],
		[409, 'MARCO_JA_REGISTRADO'],
		[404, 'FORMULARIO_INEXISTENTE'],
		// task 101, item 5 (A24, A25)
		[404, 'PROCESSO_NAO_ENCONTRADO'],
		[422, 'VENDA_INVALIDA'],
	] as const) {
		it(`${codigo} tem texto próprio`, () => {
			expect(mensagemDoErro(new ErroDaApi(status, codigo))).not.toBe(GENERICA)
		})
	}

	/** Task 101, item 5 (A13): o contrato tem o próprio texto para a unidade que mudou. */
	it('UNIDADE_INDISPONIVEL no contrato tem texto próprio', () => {
		expect(mensagemDoContrato(new ErroDaApi(409, 'UNIDADE_INDISPONIVEL'))).not.toBe(GENERICA)
	})

	/** A24: o processo saiu do alcance; recarregar leva à tela de não encontrado, não a outra etapa. */
	it('o processo que saiu do alcance diz que não está mais ao alcance', () => {
		expect(mensagemDoErro(new ErroDaApi(404, 'PROCESSO_NAO_ENCONTRADO'))).toBe(
			'Este processo não está mais ao seu alcance. Atualize a página.',
		)
	})

	/** A25: a venda inválida do contrato fala do valor do imóvel e da comissão, não só da unidade. */
	it('a venda inválida do contrato pede ao Gerente o valor do imóvel e a comissão', () => {
		expect(mensagemDoContrato(new ErroDaApi(422, 'VENDA_INVALIDA'))).toBe(
			'O valor desta venda é inválido. Peça ao Gerente para conferir o valor do imóvel e a comissão, e registre o contrato de novo.',
		)
	})

	/** A10: a entrevista é só da renda informal; a B08 relê junto. */
	it('a entrevista sem renda informal diz por que o processo não a pede', () => {
		expect(mensagemDoErro(new ErroDaApi(422, 'ENTREVISTA_SO_RENDA_INFORMAL'))).toBe(
			'Este cliente não tem renda informal declarada, então o processo não pede entrevista. A tela foi atualizada.',
		)
	})

	/** A11: no mapa comum, o marco é o da entrevista; o do assinado fica no mapa dele. */
	it('a entrevista já registrada diz que a tela foi atualizada', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'MARCO_JA_REGISTRADO'))).toBe(
			'A entrevista já foi registrada neste processo. A tela foi atualizada.',
		)
		expect(mensagemDoErroDoAssinado(new ErroDaApi(409, 'MARCO_JA_REGISTRADO'))).toBe(
			'O formulário assinado já foi registrado. A tela já foi atualizada.',
		)
	})

	/** A12: o formulário liberado sumiu do storage; o botão some da B08. */
	it('o formulário que sumiu pede ao correspondente para liberar de novo', () => {
		expect(mensagemDoErro(new ErroDaApi(404, 'FORMULARIO_INEXISTENTE'))).toBe(
			'O formulário não está mais disponível no Hub. Peça ao correspondente para liberar de novo.',
		)
	})

	/** A13: só no contrato; nos outros usos, o "Escolha outra." de hoje fica. */
	it('a unidade que mudou no contrato pede o Gerente, sem mudar os outros usos', () => {
		expect(mensagemDoContrato(new ErroDaApi(409, 'UNIDADE_INDISPONIVEL'))).toBe(
			'A unidade desta negociação mudou de situação no estoque, e o contrato não foi registrado. Avise o Gerente.',
		)
		expect(mensagemDoErro(new ErroDaApi(409, 'UNIDADE_INDISPONIVEL'))).toBe(
			'Essa unidade não está mais disponível. Escolha outra.',
		)
	})

	it('o contrato usa o mapa comum para o resto, como o PROCESSO_JA_ABERTO', () => {
		expect(mensagemDoContrato(new ErroDaApi(409, 'PROCESSO_JA_ABERTO'))).toBe(
			mensagemDoErro(new ErroDaApi(409, 'PROCESSO_JA_ABERTO')),
		)
		expect(mensagemDoContrato(new ErroDaApi(403, 'NAO_AUTORIZADO'))).toBe(
			'Você não tem permissão para fazer isso.',
		)
	})

	/** Review da #188: a unidade de R$ 0 não assina contrato (a API responde 422 VENDA_INVALIDA). */
	it('o contrato numa unidade de valor inválido pede o Gerente', () => {
		expect(mensagemDoErro(new ErroDaApi(422, 'VENDA_INVALIDA'))).toBe(
			'O valor da unidade é inválido. Peça ao Gerente para corrigir o valor da unidade e registre o contrato de novo.',
		)
	})

	/** Review da #215: depois do "Refazer simulação", o aceite espera a simulação nova (409). */
	it('o aceite depois do Refazer, sem a simulação nova, diz para esperar o correspondente', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'SIMULACAO_NAO_REFEITA'))).toBe(
			'O correspondente refez a simulação. Espere a nova para registrar o aceite do cliente.',
		)
	})

	it('o motivo em branco pede o motivo', () => {
		expect(mensagemDoErro(new ErroDaApi(422, 'MOTIVO_OBRIGATORIO'))).toBe('Escreva o motivo.')
	})
})

/** As telas da negociação chamam `mensagemDoErro` direto, fora do `useAcao`: o 403 precisa valer aqui também. */
describe('hub · sessão e permissão nas ações da negociação', () => {
	it('403 diz que falta permissão', () => {
		expect(mensagemDoErro(new ErroDaApi(403, 'NAO_AUTORIZADO'))).toBe(
			'Você não tem permissão para fazer isso.',
		)
	})

	it('401 diz que a sessão expirou', () => {
		expect(mensagemDoErro(new ErroDaApi(401, 'NAO_AUTENTICADO'))).toBe('A sua sessão expirou. Entre de novo.')
	})
})

describe('hub · erros da entrega do imóvel (task 12 do backlog)', () => {
	it('a negociação que já saiu do contrato assinado pede para atualizar a página', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'TRANSICAO_DE_NEGOCIACAO_INVALIDA'))).toBe(
			'A negociação mudou de etapa. Atualize a página.',
		)
	})
	it('a unidade fora de reserva não deixa entregar, e o Gerente precisa saber', () => {
		expect(mensagemDoErroDaEntrega(new ErroDaApi(409, 'TRANSICAO_DE_UNIDADE_INVALIDA'))).toBe(
			'A unidade desta negociação não está reservada, e a entrega não pode ser registrada. Avise o Gerente.',
		)
	})
	/** O "Escolha outra" do mapa comum pede um seletor que o diálogo da entrega não tem (revisar-pr, seção 4). */
	it('a unidade que sumiu ou mudou por baixo não manda escolher outra', () => {
		expect(mensagemDoErroDaEntrega(new ErroDaApi(409, 'UNIDADE_INDISPONIVEL'))).toBe(
			'A unidade desta negociação não está reservada, e a entrega não pode ser registrada. Avise o Gerente.',
		)
	})
	it('o resto é o mapa comum', () => {
		expect(mensagemDoErroDaEntrega(new ErroDaApi(409, 'NEGOCIACAO_ENCERRADA'))).toBe(
			'A negociação mudou de etapa. Atualize a página.',
		)
	})
	/**
	 * O mapa é de todas as ações: o cancelamento do Gerente e as decisões de pedido também respondem
	 * `TRANSICAO_DE_UNIDADE_INVALIDA`, e não podem falar de entrega (nem mandar o Gerente avisar o Gerente).
	 */
	it('fora da entrega, o erro da unidade não fala de entrega', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'TRANSICAO_DE_UNIDADE_INVALIDA'))).not.toContain('entrega')
	})
})

/** Task 93: a venda sem unidade assina com o valor do prédio; sem ele, a API recusa o contrato. */
describe('erros da negociação sem unidade', () => {
	it('prédio sem valor e troca de unidade numa negociação sem unidade', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'EMPREENDIMENTO_SEM_VALOR'))).toBe(
			'Este empreendimento está sem valor. Peça ao Gerente para informar o valor em Imóveis.',
		)
		expect(mensagemDoErro(new ErroDaApi(409, 'NEGOCIACAO_SEM_UNIDADE'))).toBe(
			'Esta negociação não tem unidade para trocar.',
		)
	})
})

describe('hub · erros do Editar contato (task 29)', () => {
	it('e-mail ou telefone recusado pela API manda conferir os campos', () => {
		expect(mensagemDoErroDoContato(new ErroDaApi(400, 'ENTRADA_INVALIDA'))).toBe(
			'Confira o e-mail e o telefone.',
		)
		expect(mensagemDoErroDoContato(new ErroDaApi(400, null))).toBe('Confira o e-mail e o telefone.')
		expect(mensagemDoErroDoContato(new ErroDaApi(409, 'TELEFONE_DE_OUTRO_LEAD'))).toBe(
			'Este telefone já está em outro lead.',
		)
	})
	it('cliente inexistente ou fora da carteira diz que saiu do alcance', () => {
		expect(mensagemDoErroDoContato(new ErroDaApi(404, 'CLIENTE_NAO_ENCONTRADO'))).toBe(
			'Este cliente não está mais no seu alcance. Atualize a página.',
		)
	})
	it('o resto é o mapa comum', () => {
		expect(mensagemDoErroDoContato(new ErroDaApi(500, null))).toBe(mensagemDoErro(new ErroDaApi(500, null)))
	})
})
