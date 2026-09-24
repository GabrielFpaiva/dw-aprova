/** A promessa não respondeu dentro do limite. Classe própria para quem chama saber que foi o relógio. */
export class TempoEsgotado extends Error {
	constructor(ms: number) {
		super(`sem resposta em ${ms} ms`)
		this.name = 'TempoEsgotado'
	}
}

/**
 * A promessa, ou `TempoEsgotado` se ela não terminar a tempo. Para chamada externa sem timeout
 * próprio (`fetch`) feita dentro de uma requisição que alguém está esperando.
 */
export function comLimite<T>(promessa: Promise<T>, ms: number): Promise<T> {
	let relogio: ReturnType<typeof setTimeout> | undefined
	const esgotou = new Promise<never>((_, rejeitar) => {
		relogio = setTimeout(() => rejeitar(new TempoEsgotado(ms)), ms)
	})
	return Promise.race([promessa, esgotou]).finally(() => clearTimeout(relogio))
}
