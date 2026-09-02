export class BaseError<TCode extends string = string> extends Error {
	constructor(
		readonly code: TCode,
		readonly details?: unknown,
	) {
		super(code)
		this.name = 'BaseError'
	}
}
