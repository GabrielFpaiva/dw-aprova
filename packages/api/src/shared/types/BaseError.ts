export class BaseError<TCode extends string = string> extends Error {
	constructor(
		readonly code: TCode,
		/** Contexto interno, para quem depura (papel, etapa, ids). Nunca vai para a resposta HTTP. */
		readonly details?: unknown,
		/**
		 * O que a resposta HTTP leva junto do código, quando a rota mapeia o erro (`toHttpResponse`).
		 *
		 * Separado de `details` de propósito: expor é uma escolha de quem lança, feita no ponto em que
		 * se sabe que o dado pode sair. O primeiro uso é o `clienteId` do 409 do cadastro manual, que
		 * só vai quando o cliente está no alcance de quem cadastra (`CadastrarCliente`, fase 1C da
		 * spec `2026-09-23-hub-sem-admin-design.md`).
		 */
		readonly publicDetails?: Readonly<Record<string, string>>,
	) {
		super(code)
		this.name = 'BaseError'
	}
}
