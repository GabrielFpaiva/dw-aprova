import { erroParaOLog } from '@shared/log/erroParaOLog'
import { BaseError } from '@shared/types/BaseError'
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
	/**
	 * Rotas fora do `Router`, montadas antes do CORS e da autenticação: o webhook da Meta, que confere a assinatura do
	 * corpo cru e não tem sessão.
	 */
	rotasCruas?: ((app: Hono<HonoEnv>) => void)[]
}

export function createApp(registrars: RouteRegistrar[], opcoes: AppOptions = {}): Hono<HonoEnv> {
	const app = new Hono<HonoEnv>()

	for (const montar of opcoes.rotasCruas ?? []) montar(app)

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

	/**
	 * O que não passa pelo `Router` (os middlewares, o `/version`): ele devolve a resposta de erro por
	 * conta própria, então o que chega aqui é o resto. O log segue o formato do `Router` (uma busca só no
	 * Render) e o mesmo filtro (task 49): sem o caminho real, que leva o id, e sem o erro cru, que traz os
	 * `params` da query e a causa com o dado da pessoa.
	 */
	app.onError((error, c) => {
		const codigo = error instanceof BaseError ? error.code : 'ERRO_INESPERADO'
		console.error(`[api] 500 ${c.req.method} (fora do Router) ${codigo}\n${erroParaOLog(error)}`)
		return c.json({ error: 'ERRO_INESPERADO' }, 500)
	})

	return app
}
