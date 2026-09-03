import { auth } from '@shared/auth/Auth'
import { isPapel } from '@shared/auth/Papel'
import { createMiddleware } from 'hono/factory'
import type { HonoEnv } from '../HonoEnv'

/**
 * Coloca o usuário no contexto quando a requisição trouxer sessão válida.
 *
 * Não barra ninguém: sem sessão a requisição segue anônima e quem recusa é o Handler, que
 * é o único lugar que sabe se aquele usecase é público. Assim o mesmo middleware serve
 * para as rotas do onboarding e para as do Hub.
 *
 * A sessão é conferida no banco a cada requisição, e não a partir de um token assinado.
 * Custa uma consulta, e em troca desativar alguém pela tela da equipe tem efeito na
 * requisição seguinte, sem esperar token expirar.
 */
export const authentication = createMiddleware<HonoEnv>(async (c, next) => {
	const sessao = await auth.api.getSession({ headers: c.req.raw.headers })

	if (sessao?.user && isPapel(sessao.user.papel)) {
		c.set('usuario', {
			id: sessao.user.id,
			email: sessao.user.email,
			papel: sessao.user.papel,
		})
	}

	await next()
})
