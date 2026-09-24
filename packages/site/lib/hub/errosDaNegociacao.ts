import { ErroDaApi } from './api'

const MUDOU_DE_ETAPA = 'A negociação mudou de etapa. Atualize a página.'

/**
 * Os textos das ações da negociação, num lugar só (fase 1E, decisão 12). Os da 1D foram fixados no
 * plano dela (decisões 7 e 14) e o de `DOCUMENTACAO_INCOMPLETA` pela orquestradora, em 24/09.
 */
const MENSAGEM: Record<string, string> = {
	PEDIDO_ANTIGO_PENDENTE:
		'Há um pedido antigo desta negociação esperando o administrador. Ele precisa decidi-lo antes.',
	TROCA_COM_FINANCIAMENTO_VIVO: 'Com o processo aberto na Caixa, a troca de unidade não é possível.',
	UNIDADE_INDISPONIVEL: 'Essa unidade não está mais disponível. Escolha outra.',
	TROCA_PELA_MESMA_UNIDADE: 'Escolha uma unidade diferente da atual.',
	ETAPA_NAO_ADMITE_TROCA: MUDOU_DE_ETAPA,
	ETAPA_NAO_ADMITE_CANCELAMENTO: MUDOU_DE_ETAPA,
	ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA: MUDOU_DE_ETAPA,
	NEGOCIACAO_ENCERRADA: MUDOU_DE_ETAPA,
	PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO: 'O processo na Caixa foi aberto agora. Tente cancelar de novo.',
	FINANCIAMENTO_SO_PELA_SINALIZACAO:
		'O financiamento começa quando o corretor sinaliza a documentação anexada.',
	SEM_CORRESPONDENTE_DISPONIVEL:
		'Nenhum correspondente está disponível agora. A documentação continua anexada e nada foi alterado. Tente de novo mais tarde ou avise o administrador.',
	DOCUMENTACAO_INCOMPLETA:
		'Ainda faltam documentos obrigatórios (RG/CPF e comprovante de residência). Veja o que falta em Documentos do cliente.',
	/** Fase 1D: o corretor não abre o processo direto; ele nasce da sinalização. */
	USE_A_SINALIZACAO:
		'O processo na Caixa nasce da documentação anexada. Use "Documentação anexada" na negociação.',
	/** As ações do financiamento (fase 1E-b): a B08 estava velha, e a tela recarrega junto. */
	ETAPA_NAO_ADMITE_SINALIZACAO: MUDOU_DE_ETAPA,
	DOCUMENTACAO_JA_SINALIZADA: MUDOU_DE_ETAPA,
	TRANSICAO_DE_PROCESSO_INVALIDA: MUDOU_DE_ETAPA,
	PROCESSO_NAO_ENCONTRADO: MUDOU_DE_ETAPA,
	ENTRADA_INVALIDA: 'Escreva o motivo.',
}

const GENERICA = 'Não foi possível concluir. Tente de novo.'

/** O texto que a tela mostra para o erro de uma ação da negociação. */
export function mensagemDoErro(erro: unknown): string {
	return erro instanceof ErroDaApi && erro.codigo ? (MENSAGEM[erro.codigo] ?? GENERICA) : GENERICA
}
