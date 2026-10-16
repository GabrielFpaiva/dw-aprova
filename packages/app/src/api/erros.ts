/** Resposta da API com status de erro. `codigo` é o `error` do corpo; `extras`, o resto (ex.: `tentativasRestantes`). */
export class ErroDaApi extends Error {
	constructor(
		readonly status: number,
		readonly codigo: string,
		readonly extras: Record<string, unknown> = {},
	) {
		super(codigo)
		this.name = 'ErroDaApi'
	}
}

/** O pedido nem chegou: sem rede, DNS, CORS. Nunca apaga a sessão. */
export class ErroDeRede extends Error {
	constructor() {
		super('rede')
		this.name = 'ErroDeRede'
	}
}
