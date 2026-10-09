import type { ApiProbe } from './release'

export class HttpApiProbe implements ApiProbe {
	private base: string

	constructor(
		baseUrl: string,
		private fetchFn: typeof fetch = fetch,
	) {
		this.base = baseUrl.replace(/\/+$/, '')
	}

	async healthy(): Promise<boolean> {
		const res = await this.fetchFn(`${this.base}/health`, { signal: AbortSignal.timeout(10_000) })
		return res.ok
	}

	async version(): Promise<{ commit: string | null; migrations: number }> {
		const res = await this.fetchFn(`${this.base}/version`, { signal: AbortSignal.timeout(10_000) })
		if (!res.ok) throw new Error(`/version respondeu ${res.status}`)
		return (await res.json()) as { commit: string | null; migrations: number }
	}
}
