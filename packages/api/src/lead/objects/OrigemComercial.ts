import type { OrigemDoLead } from '@lead/enums'
import { Id } from '@shared/objects'

/** Texto opcional: em branco não é valor. */
export const textoOuNulo = (texto: string | null | undefined): string | null => {
	const limpo = texto?.trim() ?? ''
	return limpo.length > 0 ? limpo : null
}

export interface DadosDaOrigemComercial {
	origem?: OrigemDoLead | null
	/** `utm_campaign`. */
	campanha?: string | null
	/** `utm_content`: o anúncio, o post ou o criativo. */
	anuncio?: string | null
	/** A URL inteira por onde a pessoa chegou, com a UTM. */
	link?: string | null
	/** O corretor do link (`corretor=` na captura, o código no app) ou quem cadastrou no Hub. */
	corretorOrigemId?: string | null
}

/**
 * De onde o lead veio, gravado uma vez no nascimento e nunca mais (decisão 4 da supertask de 29/09,
 * task 60). A `origem` é o canal (a lista de `OrigemDoLead`, da task 18), sem uma segunda coluna de
 * origem; a captura (task 61) a deduz do `utm_source`.
 *
 * O `corretorOrigemId` não é o responsável: o responsável é o `cliente.corretor_id`, que a atribuição
 * (task 63) e a redistribuição mudam. O de origem fica, e é a quem o follow-up (task 71) volta.
 */
export class OrigemComercial {
	private constructor(
		readonly origem: OrigemDoLead | null,
		readonly campanha: string | null,
		readonly anuncio: string | null,
		readonly link: string | null,
		readonly corretorOrigemId: Id | null,
	) {}

	static criar(dados: DadosDaOrigemComercial = {}): OrigemComercial {
		return new OrigemComercial(
			dados.origem ?? null,
			textoOuNulo(dados.campanha),
			textoOuNulo(dados.anuncio),
			textoOuNulo(dados.link),
			dados.corretorOrigemId ? new Id(dados.corretorOrigemId) : null,
		)
	}
}
