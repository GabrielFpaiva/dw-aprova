import { auth } from '@shared/auth/Auth'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { HonoEnv } from './HonoEnv'
import { authentication } from './middlewares/Authentication'
import { createRouter, type Router } from './Router'

/** Cada agregado expõe uma função dessas, em `handlers/external.ts` ou `handlers/internal.ts`. */
export type RouteRegistrar = (rota: Router) => void

export interface AppOptions {
	/** Origens liberadas no CORS. Sem isso, só chamada servidor a servidor. */
	origens?: string[]
}

export function createApp(registrars: RouteRegistrar[], opcoes: AppOptions = {}): Hono<HonoEnv> {
	const app = new Hono<HonoEnv>()

	if (opcoes.origens?.length) {
		app.use('*', cors({ origin: opcoes.origens, credentials: true }))
	}

	/** O Better Auth responde por conta própria: login, 2FA, convite, sessão. */
	app.on(['GET', 'POST'], '/api/auth/*', c => auth.handler(c.req.raw))

	app.use('*', authentication)

	app.get('/health', c => c.json({ status: 'ok' }))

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
