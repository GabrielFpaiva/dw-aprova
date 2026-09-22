import { timingSafeEqual } from 'node:crypto'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createMiddleware } from 'hono/factory'

/**
 * A porta das rotinas: quem chama é o `pg_cron`, pelo `pg_net`, com o cabeçalho `x-rotinas-token`
 * que ele lê do Vault. Confere o token contra `ROTINAS_TOKEN` e, só então, marca a chamada como
 * de sistema — é o único lugar que põe `sistema` no contexto.
 *
 * Sem `ROTINAS_TOKEN` configurado a rota fica fechada (503), em vez de aberta para qualquer um.
 * A comparação é em tempo constante; tamanho diferente é recusado antes, porque `timingSafeEqual`
 * exige buffers do mesmo tamanho.
 */
export const exigirTokenDeRotina = createMiddleware<HonoEnv>(async (c, next) => {
	const esperado = process.env.ROTINAS_TOKEN
	if (!esperado) return c.json({ error: 'ROTINAS_DESLIGADAS' }, 503)

	const recebido = Buffer.from(c.req.header('x-rotinas-token') ?? '')
	const segredo = Buffer.from(esperado)
	if (recebido.length !== segredo.length || !timingSafeEqual(recebido, segredo)) {
		return c.json({ error: 'NAO_AUTENTICADO' }, 401)
	}

	c.set('sistema', true)
	return next()
})
