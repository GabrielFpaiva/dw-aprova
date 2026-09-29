import { ErroDaApi } from './api'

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

const GENERICA = 'Não foi possível registrar: o processo pode ter mudado de etapa. Recarregue e confira.'

const MENSAGEM: Record<string, string> = {
	CORRECAO_EM_ABERTO: CONFORMIDADE_ESPERA_O_CORRETOR,
}

/** O texto que a C05 mostra para o erro do registro. */
export function mensagemDoErroDoRetorno(erro: unknown): string {
	return erro instanceof ErroDaApi && erro.codigo ? (MENSAGEM[erro.codigo] ?? GENERICA) : GENERICA
}
