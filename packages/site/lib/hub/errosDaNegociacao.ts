import { ErroDaApi } from './api'

const MUDOU_DE_ETAPA = 'A negociação mudou de etapa. Atualize a página.'

/**
 * Os textos das ações da negociação, num lugar só (fase 1E, decisão 12). Os da 1D foram fixados no
 * plano dela (decisões 7 e 14) e o de `DOCUMENTACAO_INCOMPLETA` pela orquestradora, em 24/09.
 */
const MENSAGEM: Record<string, string> = {
	TROCA_COM_FINANCIAMENTO_VIVO: 'Com o processo de financiamento aberto, a troca de unidade não é possível.',
	UNIDADE_INDISPONIVEL: 'Essa unidade não está mais disponível. Escolha outra.',
	TROCA_PELA_MESMA_UNIDADE: 'Escolha uma unidade diferente da atual.',
	ETAPA_NAO_ADMITE_TROCA: MUDOU_DE_ETAPA,
	ETAPA_NAO_ADMITE_CANCELAMENTO: MUDOU_DE_ETAPA,
	ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA: MUDOU_DE_ETAPA,
	NEGOCIACAO_ENCERRADA: MUDOU_DE_ETAPA,
	PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO:
		'O processo de financiamento foi aberto agora. Tente cancelar de novo.',
	FINANCIAMENTO_SO_PELA_SINALIZACAO:
		'O financiamento começa quando o corretor sinaliza a documentação anexada.',
	SEM_CORRESPONDENTE_DISPONIVEL:
		'Nenhum correspondente está disponível agora. A documentação continua anexada e nada foi alterado. Tente de novo mais tarde ou avise o Dono.',
	/** A primeira leva depende da renda (spec 2026-09-28): identidade, residência e, se formal, dois contracheques. */
	DOCUMENTACAO_INCOMPLETA:
		'Ainda faltam documentos da primeira leva. Veja o que falta em Documentos do cliente.',
	RENDA_NAO_DECLARADA:
		'Declare a renda do cliente em Documentos do cliente: ela define se a primeira leva pede contracheque.',
	/** Fase 1D: o corretor não abre o processo direto; ele nasce da sinalização. */
	USE_A_SINALIZACAO:
		'O processo de financiamento nasce da documentação anexada. Use "Documentação anexada" na negociação.',
	/** As ações do financiamento (fase 1E-b): a B08 estava velha, e a tela recarrega junto. */
	ETAPA_NAO_ADMITE_SINALIZACAO: MUDOU_DE_ETAPA,
	DOCUMENTACAO_JA_SINALIZADA: MUDOU_DE_ETAPA,
	TRANSICAO_DE_PROCESSO_INVALIDA: MUDOU_DE_ETAPA,
	PROCESSO_NAO_ENCONTRADO: MUDOU_DE_ETAPA,
	ENTRADA_INVALIDA: 'Escreva o motivo.',
	/** A entrega (task 12): a negociação já saiu do contrato assinado por baixo da tela. */
	TRANSICAO_DE_NEGOCIACAO_INVALIDA: MUDOU_DE_ETAPA,
}

const GENERICA = 'Não foi possível concluir. Tente de novo.'

/** O texto que a tela mostra para o erro de uma ação da negociação. */
export function mensagemDoErro(erro: unknown): string {
	return erro instanceof ErroDaApi && erro.codigo ? (MENSAGEM[erro.codigo] ?? GENERICA) : GENERICA
}

/** A entrega vende a unidade, que precisa estar reservada; fora disso é com o Dono. */
const UNIDADE_NA_ENTREGA =
	'A unidade desta negociação não está reservada, e a entrega não pode ser registrada. Avise o Dono.'

/**
 * O texto do erro da entrega do imóvel (task 12). Os códigos da unidade são de várias ações — o
 * cancelamento do Dono e as decisões de pedido também respondem `TRANSICAO_DE_UNIDADE_INVALIDA` —,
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
