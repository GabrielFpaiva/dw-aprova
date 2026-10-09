export type DeployStatus =
	| 'created'
	| 'queued'
	| 'build_in_progress'
	| 'update_in_progress'
	| 'live'
	| 'deactivated'
	| 'build_failed'
	| 'update_failed'
	| 'canceled'
	| 'pre_deploy_in_progress'
	| 'pre_deploy_failed'

/** Estados em que o deploy não muda mais. Qualquer outro, inclusive um valor novo do Render, é "em andamento". */
export const TERMINAL_STATUSES: readonly DeployStatus[] = [
	'live',
	'deactivated',
	'build_failed',
	'update_failed',
	'canceled',
	'pre_deploy_failed',
]

export interface Render {
	liveDeployId(): Promise<string | null>
	createDeploy(commit: string): Promise<string>
	deployStatus(deployId: string): Promise<DeployStatus>
	rollback(deployId: string): Promise<string>
	/** Melhor esforço: cancela um deploy que ficou preso, para não terminar depois do rollback. */
	cancelDeploy(deployId: string): Promise<void>
}

const BASE_URL = 'https://api.render.com/v1'

export class RenderClient implements Render {
	constructor(
		private cfg: {
			apiKey: string
			serviceId: string
			baseUrl?: string
			fetchFn?: typeof fetch
			/** Espera entre as consultas à lista quando o deploy aceito na fila ainda não apareceu. */
			retryMs?: number
		},
	) {}

	private async call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
		const f = this.cfg.fetchFn ?? fetch
		const method = init.method ?? 'GET'
		const res = await f(`${this.cfg.baseUrl ?? BASE_URL}/services/${this.cfg.serviceId}${path}`, {
			method,
			signal: AbortSignal.timeout(30_000),
			headers: {
				authorization: `Bearer ${this.cfg.apiKey}`,
				accept: 'application/json',
				...(init.body ? { 'content-type': 'application/json' } : {}),
			},
			body: init.body ? JSON.stringify(init.body) : undefined,
		})
		if (!res.ok) {
			const detail = await res.text().catch(() => '')
			throw new Error(`render ${res.status} em ${method} ${path}${detail ? `: ${detail.slice(0, 200)}` : ''}`)
		}
		// O Render responde 202 "na fila" sem corpo: corpo vazio é uma resposta válida, não um erro de JSON.
		const text = await res.text()
		return (text ? JSON.parse(text) : {}) as T
	}

	async liveDeployId(): Promise<string | null> {
		const items = await this.call<{ deploy: { id: string } }[]>('/deploys?limit=1&status=live')
		return items[0]?.deploy.id ?? null
	}

	async createDeploy(commit: string): Promise<string> {
		// Os deploys que já existiam antes deste pedido. Se o Render responder "na fila" sem id, só vale um deploy novo:
		// repetir o mesmo commit deixa deploys antigos com o mesmo sha na lista. Se esta consulta falhar, nada foi pedido.
		const existing = new Set((await this.listDeploys()).map(item => item.deploy.id))
		const deploy = await this.call<{ id?: string }>('/deploys', {
			method: 'POST',
			body: { commitId: commit, clearCache: 'do_not_clear' },
		})
		if (deploy.id) return deploy.id
		return this.findDeployOf(commit, existing)
	}

	private async listDeploys(): Promise<{ deploy: { id: string; commit?: { id?: string } } }[]> {
		const items = await this.call<{ deploy: { id: string; commit?: { id?: string } } }[]>('/deploys?limit=10')
		return Array.isArray(items) ? items : []
	}

	/** Deploy aceito na fila (202 sem id): acha, na lista, o deploy do commit pedido para poder acompanhá-lo. */
	private async findDeployOf(commit: string, existing: Set<string>): Promise<string> {
		const attempts = 5
		let lastError = ''
		for (let attempt = 0; attempt < attempts; attempt++) {
			try {
				const found = (await this.listDeploys()).find(
					item => item.deploy.commit?.id === commit && !existing.has(item.deploy.id),
				)
				if (found) return found.deploy.id
			} catch (error) {
				// 429, 5xx ou rede depois que o Render já aceitou o pedido: o deploy existe, então insiste.
				lastError = error instanceof Error ? error.message : String(error)
			}
			if (attempt < attempts - 1) await new Promise(resolve => setTimeout(resolve, this.cfg.retryMs ?? 2000))
		}
		throw new Error(
			`o Render aceitou o deploy na fila, mas não achei na lista o deploy do commit ${commit.slice(0, 7)}${lastError ? ` (último erro: ${lastError})` : ''}`,
		)
	}

	async deployStatus(deployId: string): Promise<DeployStatus> {
		const deploy = await this.call<{ status: DeployStatus }>(`/deploys/${deployId}`)
		return deploy.status
	}

	async cancelDeploy(deployId: string): Promise<void> {
		await this.call(`/deploys/${deployId}/cancel`, { method: 'POST' })
	}

	async rollback(deployId: string): Promise<string> {
		const deploy = await this.call<{ id?: string }>('/rollback', { method: 'POST', body: { deployId } })
		if (!deploy.id) throw new Error('o Render não devolveu o id do deploy do rollback')
		return deploy.id
	}
}
