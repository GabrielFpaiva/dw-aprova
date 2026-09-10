export type TryCatchResult<T> = { data: T; error: null } | { data: null; error: unknown }

export function tryCatch<T>(fn: () => T): TryCatchResult<T> {
	try {
		return { data: fn(), error: null }
	} catch (error) {
		return { data: null, error }
	}
}

export async function tryCatchAsync<T>(fn: () => Promise<T>): Promise<TryCatchResult<T>> {
	try {
		return { data: await fn(), error: null }
	} catch (error) {
		return { data: null, error }
	}
}
