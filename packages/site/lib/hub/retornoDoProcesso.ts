import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/**
 * A C05 (registrar conformidade) e o que a C02 oferece dela. A API decide (`acoes` da leitura do
 * processo); aqui só se lê o que ela decidiu e se escolhe o texto.
 */

/** O texto de quando a conformidade espera o corretor marcar "Corrigido". */
export const CONFORMIDADE_ESPERA_O_CORRETOR =
	'A correção pedida ao corretor ainda está em aberto: registre a conformidade depois que ele marcar "Corrigido".'

/**
 * Com a correção passada ao corretor ainda aberta, a API recusa a conformidade (CORRECAO_EM_ABERTO)
 * e a tira das `acoes`, deixando só outra inconformidade (anexo B, item 35).
 */
export function correcaoComOCorretor(acoes: readonly string[]): boolean {
	return acoes.includes('REGISTRAR_INCONFORMIDADE') && !acoes.includes('REGISTRAR_CONFORMIDADE')
}

const GENERICA = 'Não foi possível registrar. Tente de novo.'

/** O que a C05 diz de cada recusa da API; o resto fica com a genérica. */
const MENSAGEM: Record<string, string> = {
	CORRECAO_EM_ABERTO: CONFORMIDADE_ESPERA_O_CORRETOR,
	TRANSICAO_DE_PROCESSO_INVALIDA: 'O processo não está mais em análise. Volte ao processo e confira a etapa.',
	NEGOCIACAO_ENCERRADA: 'A negociação deste processo foi encerrada: não há mais o que registrar nele.',
	PROCESSO_NAO_ENCONTRADO: 'Este processo não está mais com você. Volte para a lista de financiamentos.',
}

/** O texto que a C05 mostra para o erro do registro. */
export function mensagemDoErroDoRetorno(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	return erro instanceof ErroDaApi && erro.codigo ? (MENSAGEM[erro.codigo] ?? GENERICA) : GENERICA
}

export type TipoDoRetorno = 'CONFORMIDADE' | 'INCONFORMIDADE'

/**
 * A C05 registra? Inconformidade precisa dizer o que não está em conformidade; conformidade não
 * pede observação. Vale para o botão lateral e para o da navbar (anexo B, item 34).
 */
export function retornoRegistravel(tipo: TipoDoRetorno, descricao: string): boolean {
	return tipo === 'CONFORMIDADE' || descricao.trim().length > 0
}

/**
 * O corpo de `POST /processos-caixa/:id/retornos`, ou `null` se a C05 não registra. A API exige
 * descrição: a conformidade sem observação vai como "Em conformidade", e só ela.
 */
export function corpoDoRetorno(r: {
	tipo: TipoDoRetorno
	paraOCorretor: boolean
	descricao: string
	recebidoEm: Date
}): { tipo: TipoDoRetorno; abrePendencia: boolean; descricao: string; recebidoEm: Date } | null {
	if (!retornoRegistravel(r.tipo, r.descricao)) return null
	return {
		tipo: r.tipo,
		abrePendencia: r.tipo === 'INCONFORMIDADE' && r.paraOCorretor,
		descricao: r.descricao.trim() || 'Em conformidade',
		recebidoEm: r.recebidoEm,
	}
}
