import { ErroDaApi } from './api'
import { mensagemDaAcao } from './falhas'

const MUDOU_DE_ETAPA = 'A negociação mudou de etapa. Atualize a página.'
const PENDENCIA_TRATADA = 'Esta pendência já foi tratada. Atualize a página.'

/**
 * Os textos das ações da negociação, num lugar só (fase 1E, decisão 12). Os da 1D foram fixados no
 * plano dela (decisões 7 e 14) e o de `DOCUMENTACAO_INCOMPLETA` pela orquestradora, em 24/09.
 */
const MENSAGEM: Record<string, string> = {
	TROCA_COM_FINANCIAMENTO_VIVO: 'Com o processo de financiamento aberto, a troca de unidade não é possível.',
	UNIDADE_INDISPONIVEL: 'Essa unidade não está mais disponível. Escolha outra.',
	TROCA_PELA_MESMA_UNIDADE: 'Escolha uma unidade diferente da atual.',
	// task 93: a negociação sem unidade não troca, e assina com o valor do prédio
	NEGOCIACAO_SEM_UNIDADE: 'Esta negociação não tem unidade para trocar.',
	EMPREENDIMENTO_SEM_VALOR:
		'Este empreendimento está sem valor. Peça ao Gerente para informar o valor em Imóveis.',
	ETAPA_NAO_ADMITE_TROCA: MUDOU_DE_ETAPA,
	ETAPA_NAO_ADMITE_CANCELAMENTO: MUDOU_DE_ETAPA,
	ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA: MUDOU_DE_ETAPA,
	// task 35: o "Manter venda" do Gerente
	ETAPA_NAO_ADMITE_MANTER_VENDA: MUDOU_DE_ETAPA,
	SEM_AVISO_DE_DESISTENCIA: 'O aviso já foi tratado.',
	// review da #250: o corretor avisou de novo com o diálogo aberto; a A06 relê e mostra o aviso novo
	AVISO_DE_DESISTENCIA_MUDOU: 'O corretor mandou um aviso novo. Leia o aviso antes de decidir.',
	NEGOCIACAO_ENCERRADA: MUDOU_DE_ETAPA,
	PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO:
		'O processo de financiamento foi aberto agora. Tente cancelar de novo.',
	FINANCIAMENTO_SO_PELA_SINALIZACAO:
		'O financiamento começa quando o corretor sinaliza a documentação anexada.',
	SEM_CORRESPONDENTE_DISPONIVEL:
		'Nenhum correspondente está disponível agora. A documentação continua anexada e nada foi alterado. Tente de novo mais tarde ou avise o Gerente.',
	/** A primeira leva depende da renda (spec 2026-09-28): identidade, residência e, se formal, dois contracheques. */
	DOCUMENTACAO_INCOMPLETA:
		'Ainda faltam documentos da primeira leva. Veja o que falta em Documentos do cliente.',
	RENDA_NAO_DECLARADA:
		'Declare a renda do cliente em Documentos do cliente: ela define se a primeira leva pede contracheque.',
	/** Task 105: o aceite espera a primeira leva aprovada, e quem aprova é o correspondente. */
	DOCUMENTOS_NAO_APROVADOS:
		'O correspondente ainda não aprovou todos os documentos da primeira leva. O aceite espera a aprovação.',
	/** Fase 1D: o corretor não abre o processo direto; ele nasce da sinalização. */
	USE_A_SINALIZACAO:
		'O processo de financiamento nasce da documentação anexada. Use "Documentação anexada" na negociação.',
	/** As ações do financiamento (fase 1E-b): a B08 estava velha, e a tela recarrega junto. */
	ETAPA_NAO_ADMITE_SINALIZACAO: MUDOU_DE_ETAPA,
	DOCUMENTACAO_JA_SINALIZADA: MUDOU_DE_ETAPA,
	TRANSICAO_DE_PROCESSO_INVALIDA: MUDOU_DE_ETAPA,
	// task 101, A24: o processo saiu do alcance; não é a etapa que mudou
	PROCESSO_NAO_ENCONTRADO: 'Este processo não está mais ao seu alcance. Atualize a página.',
	ENTRADA_INVALIDA: 'Escreva o motivo.',
	/**
	 * Os que as rotas da negociação e do financiamento mapeiam e caíam no "Tente de novo" (anexo B,
	 * P2 do N3): a tela estava velha ou o dado sumiu, e a segunda tentativa falha igual.
	 */
	MOTIVO_OBRIGATORIO: 'Escreva o motivo.',
	NEGOCIACAO_NAO_ENCONTRADA: 'Esta negociação não existe mais. Atualize a página.',
	TRANSICAO_DE_NEGOCIACAO_INVALIDA: MUDOU_DE_ETAPA,
	TRANSICAO_DE_UNIDADE_INVALIDA: 'A unidade mudou de situação. Atualize a página.',
	/** O contrato congela o valor da unidade como VGV, e R$ 0 não é venda (review da #188). */
	VENDA_INVALIDA:
		'O valor da unidade é inválido. Peça ao Gerente para corrigir o valor da unidade e registre o contrato de novo.',
	PROCESSO_JA_ABERTO: 'O processo de financiamento já foi aberto. Atualize a página.',
	RETORNO_NAO_ENCONTRADO: PENDENCIA_TRATADA,
	PENDENCIA_JA_RESOLVIDA: PENDENCIA_TRATADA,
	RETORNO_NAO_ADMITE_RESOLUCAO: PENDENCIA_TRATADA,
	CORRECAO_EM_ABERTO: 'O processo tem uma correção em aberto. Resolva a correção antes de seguir.',
	PDF_DA_SIMULACAO_INEXISTENTE: 'Esta simulação não tem PDF anexado.',
	ARQUIVO_DA_SIMULACAO_NAO_ENCONTRADO: 'O PDF desta simulação não foi encontrado. Avise o correspondente.',
	/** O aceite depois do "Refazer simulação" sem a simulação nova (task 87, review da #215). */
	SIMULACAO_NAO_REFEITA:
		'O correspondente refez a simulação. Espere a nova para registrar o aceite do cliente.',
	/** O print da análise de crédito (task 96) sumiu do storage. */
	PRINT_INEXISTENTE: 'O print desta análise não foi encontrado. Avise o correspondente.',
	/** A entrevista é só da renda informal (task 101, A10): a B08 relê neste código. */
	ENTREVISTA_SO_RENDA_INFORMAL:
		'Este cliente não tem renda informal declarada, então o processo não pede entrevista. A tela foi atualizada.',
	/** O marco da entrevista (A11); o do formulário assinado tem texto no `MENSAGEM_DO_ASSINADO`. */
	MARCO_JA_REGISTRADO: 'A entrevista já foi registrada neste processo. A tela foi atualizada.',
	/** O formulário liberado sumiu do storage (A12): a B08 tira o botão, como a C02 com o assinado. */
	FORMULARIO_INEXISTENTE:
		'O formulário não está mais disponível no Hub. Peça ao correspondente para liberar de novo.',
}

const GENERICA = 'Não foi possível concluir. Tente de novo.'

/**
 * O texto que a tela mostra para o erro de uma ação da negociação. Sessão expirada e falta de
 * permissão vêm antes do mapa (`mensagemDaAcao`): as telas da negociação chamam isto direto, fora do
 * `useAcao`.
 */
export function mensagemDoErro(erro: unknown): string {
	return mensagemDaAcao(erro, e =>
		e instanceof ErroDaApi && e.codigo ? (MENSAGEM[e.codigo] ?? GENERICA) : GENERICA,
	)
}

/**
 * O formulário assinado que o corretor sobe (task 88): o marco é um só, e o arquivo é PDF. Fora do mapa
 * comum porque `MARCO_JA_REGISTRADO` também é a recusa da entrevista da renda informal, e lá o texto não
 * pode falar do formulário assinado (review da #219), como os da entrega em `mensagemDoErroDaEntrega`.
 */
const MENSAGEM_DO_ASSINADO: Record<string, string> = {
	MARCO_JA_REGISTRADO: 'O formulário assinado já foi registrado. A tela já foi atualizada.',
	FORMULARIO_NAO_LIBERADO: 'O correspondente ainda não liberou o formulário. A tela já foi atualizada.',
	FORMULARIO_INVALIDO: 'O arquivo não é um PDF válido. Escolha o PDF do formulário assinado.',
	FORMULARIO_NAO_ENVIADO: 'O PDF não chegou ao Hub. Tente de novo.',
	ARQUIVO_ACIMA_DO_LIMITE: 'O PDF passa do limite de tamanho de arquivo. Escolha um arquivo menor.',
	ASSINADO_SEM_ARQUIVO: 'Escolha o PDF do formulário assinado.',
}

/** O texto do erro do "Enviar formulário assinado" da B08; o que não é dele, pelo mapa comum. */
export function mensagemDoErroDoAssinado(erro: unknown): string {
	return mensagemDaAcao(erro, e => {
		const proprio = e instanceof ErroDaApi && e.codigo ? MENSAGEM_DO_ASSINADO[e.codigo] : undefined
		return proprio ?? mensagemDoErro(e)
	})
}

/**
 * O texto do erro do "Contrato assinado" (B08 e B16, task 101, A13). `UNIDADE_INDISPONIVEL` aqui é a
 * unidade que mudou no estoque: o "Escolha outra" do mapa comum pede um seletor que o contrato não tem.
 * O resto, pelo mapa comum.
 */
export function mensagemDoContrato(erro: unknown): string {
	return mensagemDaAcao(erro, e => {
		const codigo = e instanceof ErroDaApi ? e.codigo : null
		if (codigo === 'UNIDADE_INDISPONIVEL')
			return 'A unidade desta negociação mudou de situação no estoque, e o contrato não foi registrado. Avise o Gerente.'
		// A25: o valor do imóvel e a comissão são os dois que o contrato congela. Quem registra o contrato é
		// sempre o corretor (B08 e B16), então o texto pede ao Gerente.
		if (codigo === 'VENDA_INVALIDA')
			return 'O valor desta venda é inválido. Peça ao Gerente para conferir o valor do imóvel e a comissão, e registre o contrato de novo.'
		return mensagemDoErro(e)
	})
}

/** A entrega vende a unidade, que precisa estar reservada; fora disso é com o Gerente. */
const UNIDADE_NA_ENTREGA =
	'A unidade desta negociação não está reservada, e a entrega não pode ser registrada. Avise o Gerente.'

/**
 * O texto do erro da entrega do imóvel (task 12). Os códigos da unidade são de várias ações — o
 * cancelamento do Gerente e as decisões de pedido também respondem `TRANSICAO_DE_UNIDADE_INVALIDA` —,
 * então o texto que fala de entrega fica só aqui, e não no mapa comum. `UNIDADE_INDISPONIVEL` também:
 * o "Escolha outra" do mapa comum pede um seletor que o diálogo da entrega não tem.
 */
export function mensagemDoErroDaEntrega(erro: unknown): string {
	if (
		erro instanceof ErroDaApi &&
		(erro.codigo === 'TRANSICAO_DE_UNIDADE_INVALIDA' || erro.codigo === 'UNIDADE_INDISPONIVEL')
	)
		return UNIDADE_NA_ENTREGA
	return mensagemDoErro(erro)
}

/**
 * O texto do erro do "Editar contato" (task 29). O 400 é e-mail ou telefone que o schema da API recusou
 * (qualquer código: o texto não depende dele); o 404 vale para o cliente que não existe e para o que a
 * carteira do corretor não alcança. O resto, pelo mapa comum.
 */
export function mensagemDoErroDoContato(erro: unknown): string {
	if (erro instanceof ErroDaApi && erro.status === 400) return 'Confira o e-mail e o telefone.'
	if (erro instanceof ErroDaApi && erro.codigo === 'TELEFONE_DE_OUTRO_LEAD')
		return 'Este telefone já está em outro lead.'
	if (erro instanceof ErroDaApi && erro.status === 404)
		return 'Este cliente não está mais no seu alcance. Atualize a página.'
	return mensagemDoErro(erro)
}
