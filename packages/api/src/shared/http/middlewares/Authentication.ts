import { createMiddleware } from 'hono/factory'
import type { HonoEnv } from '../HonoEnv'

/**
 * Coloca o usuário autenticado no contexto.
 *
 * Ainda não há de onde tirar esse usuário: a autenticação passa a ser do Supabase Auth, e
 * o verificador de sessão entra junto com o agregado de equipe. Até lá toda requisição
 * segue anônima, o que na prática significa 401 em tudo que não seja `publico`.
 *
 * O middleware nunca barra ninguém por conta própria. Quem recusa é o Handler, que é o
 * único lugar que sabe se aquele usecase é público — por isso o mesmo middleware serve
 * para as rotas do onboarding e para as do Hub.
 */
export const authentication = createMiddleware<HonoEnv>(async (_c, next) => {
	await next()
})
