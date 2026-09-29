import { aAcaoPodeTerAcontecido, ErroDaApi } from './api'

/**
 * Por que uma chamada à API falhou, do ponto de vista de quem está na tela (anexo B, item 44).
 *
 * Só a `falha` (5xx, rede, API fora) passa com uma nova tentativa. As outras não: oferecer "Tentar de
 * novo" num 403 ou num 404 era um laço — a pessoa clicava, recarregava e caía no mesmo lugar. O 401
 * nem chega a ser lido pela tela: `chamarApi` já mandou a pessoa ao login.
 */
export type MotivoDaFalha = 'sessao' | 'sem-permissao' | 'nao-encontrado' | 'falha'

export function motivoDaFalha(erro: unknown): MotivoDaFalha {
	if (!(erro instanceof ErroDaApi)) return 'falha'
	if (erro.status === 401) return 'sessao'
	if (erro.status === 403) return 'sem-permissao'
	if (erro.status === 404) return 'nao-encontrado'
	return 'falha'
}

const TEXTO_DA_LEITURA: Record<MotivoDaFalha, string> = {
	sessao: 'A sua sessão expirou. Entre de novo.',
	'sem-permissao': 'Você não tem permissão para ver esta tela.',
	'nao-encontrado': 'Não encontramos o que você procura. Pode ter sido removido.',
	falha: 'Não foi possível carregar esta tela.',
}

/** O texto do erro de leitura de uma tela, e se ela oferece "Tentar de novo". */
export function textoDaFalhaDeLeitura(motivo: MotivoDaFalha): { texto: string; tentarDeNovo: boolean } {
	return { texto: TEXTO_DA_LEITURA[motivo], tentarDeNovo: motivo === 'falha' }
}

/**
 * O texto do erro de uma ação (`useAcao`). O 401, o 403 e a falha depois do commit valem para qualquer
 * tela e vêm antes do mapa dela: nenhum mapa conhece `NAO_AUTORIZADO` nem `SAIDA_INVALIDA`, e eles
 * caíam no "Tente de novo", que não resolve — e, no segundo, duplica a ação.
 */
export function mensagemDaAcao(erro: unknown, mensagem: (erro: unknown) => string): string {
	const motivo = motivoDaFalha(erro)
	if (motivo === 'sessao') return TEXTO_DA_LEITURA.sessao
	if (motivo === 'sem-permissao') return 'Você não tem permissão para fazer isso.'
	// falhou depois do commit: "Tente de novo" duplicaria a ação
	if (aAcaoPodeTerAcontecido(erro)) {
		return 'O pedido chegou ao servidor e pode já ter sido concluído. Confira a tela antes de tentar de novo.'
	}
	return mensagem(erro)
}

/**
 * O texto de um "salvar" de preferência (Alertas, Disponibilidade). As duas telas usavam o mapa da
 * negociação, e uma entrada inválida pedia "Escreva o motivo" numa tela sem motivo nenhum.
 */
export function mensagemAoSalvar(erro: unknown): string {
	return mensagemDaAcao(erro, () => 'Não foi possível salvar. Tente de novo.')
}
