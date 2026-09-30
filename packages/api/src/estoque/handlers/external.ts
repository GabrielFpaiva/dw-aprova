import {
	ListarEmpreendimentos,
	ListarUnidades,
	ObterEmpreendimento,
	VitrineDeEmpreendimentos,
} from '@estoque/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import type { HonoEnv } from '@shared/http/HonoEnv'
import type { MiddlewareHandler } from 'hono'

/**
 * A vitrine é anônima e sem limite de taxa: um minuto de cache público deixa o navegador e um
 * proxy/CDN no caminho responderem a repetição, e a landing já relê de 5 em 5 minutos. Só na
 * resposta de sucesso — erro não fica guardado (review da #178).
 */
const cacheCurtoNaResposta: MiddlewareHandler<HonoEnv> = async (c, next) => {
	await next()
	if (c.res.status === 200) c.header('cache-control', 'public, max-age=60')
}

export const rotasExternas: RouteRegistrar = rota => {
	rota.get('/empreendimentos', ListarEmpreendimentos)
	rota.get('/empreendimentos/:id', ObterEmpreendimento, { erros: { EMPREENDIMENTO_NAO_ENCONTRADO: 404 } })
	rota.get('/empreendimentos/:empreendimentoId/unidades', ListarUnidades, {
		erros: { EMPREENDIMENTO_NAO_ENCONTRADO: 404 },
	})
	/** A landing: sem conta e sem token, só o publicado (task 74). */
	rota.get('/vitrine/empreendimentos', VitrineDeEmpreendimentos, { middlewares: [cacheCurtoNaResposta] })
}
