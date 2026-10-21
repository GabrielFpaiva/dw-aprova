import { aAcaoPodeTerAcontecido, desativouAConta, ErroDaApi } from './api'

/**
 * Por que uma chamada à API falhou, do ponto de vista de quem está na tela (anexo B, item 44).
 *
 * Só a `falha` (5xx, rede, API fora) passa com uma nova tentativa. As outras não: oferecer "Tentar de
 * novo" num 403 ou num 404 era um laço — a pessoa clicava, recarregava e caía no mesmo lugar. O 401
 * nem chega a ser lido pela tela: `chamarApi` já mandou a pessoa ao login. A conta desativada (403
 * `CONTA_DESATIVADA`, task 106.9) também não: `chamarApi` a leva ao aviso, e o texto só aparece no
 * instante antes de a página trocar.
 */
export type MotivoDaFalha = 'sessao' | 'conta-desativada' | 'sem-permissao' | 'nao-encontrado' | 'falha'

export function motivoDaFalha(erro: unknown): MotivoDaFalha {
	if (!(erro instanceof ErroDaApi)) return 'falha'
	if (erro.status === 401) return 'sessao'
	if (desativouAConta(erro.status, erro.codigo)) return 'conta-desativada'
	if (erro.status === 403) return 'sem-permissao'
	if (erro.status === 404) return 'nao-encontrado'
	return 'falha'
}

const TEXTO_DA_LEITURA: Record<MotivoDaFalha, string> = {
	sessao: 'A sua sessão expirou. Entre de novo.',
	'conta-desativada': 'Sua conta está desativada. Fale com o gerente para reativar.',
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
	return textoGeralDaAcao(erro) ?? mensagem(erro)
}

/**
 * O texto que vale para qualquer ação, antes do mapa da tela: o 401, o 403 e a falha depois do commit;
 * `null` para o resto. Todo mapa de erro de ação começa por ele (task 48): as ações com `try/catch`
 * próprio chamam o mapa direto, sem o `useAcao`, e o 403 caía no "Tente de novo".
 */
export function textoGeralDaAcao(erro: unknown): string | null {
	// task 101, A14: o 422 de toda rota de `/processos-caixa`; repetir devolve o mesmo dado
	if (erro instanceof ErroDaApi && erro.codigo === 'PROCESSO_CORROMPIDO')
		return 'Este processo tem um dado inconsistente, e tentar de novo não resolve. Avise o suporte técnico.'
	const motivo = motivoDaFalha(erro)
	if (motivo === 'sessao' || motivo === 'conta-desativada') return TEXTO_DA_LEITURA[motivo]
	// o 403 de papel; o 403 com código de domínio ("só quem pediu cancela", task 97) é o mapa quem explica
	if (motivo === 'sem-permissao' && !comCodigoDeDominio(erro))
		return 'Você não tem permissão para fazer isso.'
	// falhou depois do commit: "Tente de novo" duplicaria a ação
	if (aAcaoPodeTerAcontecido(erro)) {
		return 'O pedido chegou ao servidor e pode já ter sido concluído. Confira a tela antes de tentar de novo.'
	}
	return null
}

/** O 403 que diz mais que "sem permissão": `PEDIDO_DE_OUTRA_PESSOA`, `ACESSO_AO_DOCUMENTO_EXPIRADO`. */
function comCodigoDeDominio(erro: unknown): boolean {
	return erro instanceof ErroDaApi && !!erro.codigo && erro.codigo !== 'NAO_AUTORIZADO'
}

/**
 * O texto de um "salvar" de preferência (Alertas, Disponibilidade). As duas telas usavam o mapa da
 * negociação, e uma entrada inválida pedia "Escreva o motivo" numa tela sem motivo nenhum.
 */
export function mensagemAoSalvar(erro: unknown): string {
	return mensagemDaAcao(erro, () => 'Não foi possível salvar. Tente de novo.')
}
