import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { HonoEnv } from './HonoEnv'
import { authentication } from './middlewares/Authentication'
import { identidadeDeCliente } from './middlewares/IdentidadeDeCliente'
import { createRouter, type Router } from './Router'
import type { LerVersao } from './versao'

/** Cada agregado expõe uma função dessas, em `handlers/external.ts` ou `handlers/internal.ts`. */
export type RouteRegistrar = (rota: Router) => void

export interface AppOptions {
	/** Origens liberadas no CORS. Sem isso, só chamada servidor a servidor. */
	origens?: string[]
	/** Quando passado, expõe `GET /version`. O `/health` não muda: o Render o usa para decidir se a instância serve. */
	versao?: LerVersao
}

export function createApp(registrars: RouteRegistrar[], opcoes: AppOptions = {}): Hono<HonoEnv> {
	const app = new Hono<HonoEnv>()

	if (opcoes.origens?.length) {
		app.use('*', cors({ origin: opcoes.origens, credentials: true }))
	}

	app.use('*', authentication)
	app.use('*', identidadeDeCliente)

	app.get('/health', c => c.json({ status: 'ok' }))

	if (opcoes.versao) {
		const versao = opcoes.versao
		app.get('/version', async c => c.json(await versao()))
	}

	const rota = createRouter(app)
	for (const registrar of registrars) {
		registrar(rota)
	}

	app.notFound(c => c.json({ error: 'ROTA_NAO_ENCONTRADA' }, 404))

	app.onError((error, c) => {
		console.error(error)
		return c.json({ error: 'ERRO_INESPERADO' }, 500)
	})

	return app
}
