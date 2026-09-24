import { data, dataDigitada } from './formatar'

/**
 * O `recebidoEm` que o A15.1 manda à API, a partir da data digitada.
 *
 * `dataDigitada` devolve o meio-dia de Fortaleza daquele dia. Para um pedido de **hoje** registrado
 * de manhã, esse meio-dia ainda é futuro, e a API recusaria com `RECEBIDO_EM_NO_FUTURO` — o caso
 * mais comum do registro. Então hoje não vai: sem o campo, a API usa o instante do registro. Outro
 * dia vai como o meio-dia dele, longe da virada em qualquer fuso do país.
 *
 * `null` quando o texto não é uma data válida.
 */
export function recebidoEmParaApi(texto: string, agora = new Date()): { recebidoEm?: string } | null {
	const dia = dataDigitada(texto)
	if (!dia) return null
	if (data(dia) === data(agora)) return {}
	return { recebidoEm: dia.toISOString() }
}
