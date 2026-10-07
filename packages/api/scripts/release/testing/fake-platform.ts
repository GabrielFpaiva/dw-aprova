const OLD_COMMIT = '0'.repeat(40)

export interface FakePlatformOptions {
	/** Como o deploy novo termina. Por padrão, `live`. */
	outcome?: 'live' | 'build_failed' | 'stuck'
	/** Quando o deploy novo fica no ar, a API de mentira diz estar neste commit (simula versão errada). */
	wrongCommit?: string
	/** Quantas migrations o banco registra: lê do Postgres de verdade. */
	countMigrations: () => Promise<number>
}

interface Deploy {
	status: string
	commit: string
	polls: number
}

/**
 * Imita, por HTTP, os endpoints do Render que o release usa (`/v1/services/:id/deploys`, `/deploys/:id`,
 * `/rollback`) e a API do app (`/health`, `/version`). Só existe para o ensaio: nada aqui fala com a rede.
 */
export class FakePlatform {
	readonly requests: string[] = []
	private server?: ReturnType<typeof Bun.serve>
	private deploys = new Map<string, Deploy>([['dep-old', { status: 'live', commit: OLD_COMMIT, polls: 0 }]])
	private live = 'dep-old'

	constructor(private opts: FakePlatformOptions) {}

	liveCommit(): string {
		return this.deploys.get(this.live)?.commit ?? OLD_COMMIT
	}

	start(): string {
		this.server = Bun.serve({ port: 0, fetch: req => this.handle(req) })
		return `http://127.0.0.1:${this.server.port}`
	}

	stop(): void {
		this.server?.stop(true)
	}

	private async handle(req: Request): Promise<Response> {
		const url = new URL(req.url)
		this.requests.push(`${req.method} ${url.pathname}`)
		const json = (body: unknown, status = 200) => Response.json(body, { status })

		if (url.pathname === '/health') return json({ status: 'ok' })
		if (url.pathname === '/version') {
			const reported =
				this.live === 'dep-new' && this.opts.wrongCommit ? this.opts.wrongCommit : this.liveCommit()
			return json({ commit: reported, migrations: await this.opts.countMigrations() })
		}

		const base = '/v1/services/srv-test'
		if (req.method === 'GET' && url.pathname === `${base}/deploys`) {
			return json([{ deploy: { id: this.live, status: 'live' }, cursor: 'c' }])
		}
		if (req.method === 'POST' && url.pathname === `${base}/deploys`) {
			const body = (await req.json()) as { commitId: string }
			this.deploys.set('dep-new', { status: 'build_in_progress', commit: body.commitId, polls: 0 })
			return json({ id: 'dep-new', status: 'created' }, 201)
		}
		const cancel = url.pathname.match(/^\/v1\/services\/srv-test\/deploys\/([\w-]+)\/cancel$/)
		if (req.method === 'POST' && cancel?.[1]) {
			const deploy = this.deploys.get(cancel[1])
			if (!deploy) return json({ message: 'not found' }, 404)
			if (deploy.status === 'build_in_progress') deploy.status = 'canceled'
			return json({ id: cancel[1], status: deploy.status })
		}
		if (req.method === 'POST' && url.pathname === `${base}/rollback`) {
			const body = (await req.json()) as { deployId: string }
			const target = this.deploys.get(body.deployId)
			this.deploys.set('dep-rollback', {
				status: 'build_in_progress',
				commit: target?.commit ?? OLD_COMMIT,
				polls: 0,
			})
			return json({ id: 'dep-rollback', status: 'created' }, 201)
		}
		const match = url.pathname.match(/^\/v1\/services\/srv-test\/deploys\/([\w-]+)$/)
		if (req.method === 'GET' && match?.[1]) {
			const id = match[1]
			const deploy = this.deploys.get(id)
			if (!deploy) return json({ message: 'not found' }, 404)
			deploy.polls += 1
			// O primeiro acompanhamento ainda vê "em andamento"; o segundo já vê o desfecho.
			const stuck = id === 'dep-new' && this.opts.outcome === 'stuck'
			if (!stuck && deploy.polls >= 2 && deploy.status === 'build_in_progress') {
				deploy.status = id === 'dep-new' ? (this.opts.outcome ?? 'live') : 'live'
				if (deploy.status === 'live') this.live = id
			}
			return json({ id, status: deploy.status })
		}
		return json({ message: `rota não prevista: ${req.method} ${url.pathname}` }, 404)
	}
}
