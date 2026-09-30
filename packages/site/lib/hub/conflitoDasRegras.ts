import { percentual } from './formatar'

/** "5,5" para o "5.50" da API; vazio sem percentual. */
export const textoDoPercentual = (lido: string | null | undefined) =>
	lido ? percentual(lido).replace('%', '') : ''

/**
 * O formulário da G05 depois do 409 (`REGRAS_ALTERADAS_POR_OUTRO`), com o que o outro gravou já relido.
 * O que a pessoa mudou fica como ela digitou, marcado com o que ficou salvo: ela decide. O que ela não
 * mudou passa a ser o gravado — mantido o texto velho, ele parece mudado contra a leitura nova, e o
 * Salvar seguinte devolve o valor velho por cima do outro (review da #188, a comissão de B apagada
 * pelo prazo de A).
 */
export function formularioDepoisDoConflito<C extends string>(entrada: {
	campos: readonly C[]
	/** A leitura com que a pessoa começou, como texto. */
	lidos: Record<C, string>
	digitados: Record<C, string>
	/** A leitura nova, como texto. */
	atuais: Record<C, string>
	comissao: { mudou: boolean; digitada: string; atual: string | null | undefined }
}): {
	valores: Record<C, string>
	emConflito: Partial<Record<C, string>>
	comissao: string
	conflitoDaComissao?: string
} {
	const { campos, lidos, digitados, atuais, comissao } = entrada
	const mudados = campos.filter(c => digitados[c] !== lidos[c])
	const valores = Object.fromEntries(
		campos.map(c => [c, mudados.includes(c) ? digitados[c] : atuais[c]]),
	) as Record<C, string>
	const emConflito = Object.fromEntries(
		mudados.map(c => [c, `Você tentou salvar ${digitados[c]}; está salvo ${atuais[c]}.`]),
	) as Partial<Record<C, string>>
	if (!comissao.mudou) return { valores, emConflito, comissao: textoDoPercentual(comissao.atual) }
	const salvo = comissao.atual ? percentual(comissao.atual) : 'sem percentual'
	return {
		valores,
		emConflito,
		comissao: comissao.digitada,
		conflitoDaComissao: `Você tentou salvar ${comissao.digitada || 'sem percentual'}; está salvo ${salvo}.`,
	}
}
