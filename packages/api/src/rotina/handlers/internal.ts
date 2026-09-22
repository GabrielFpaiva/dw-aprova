import { RodarReenvio, RodarRotinaDiaria } from '@rotina/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { exigirTokenDeRotina } from './token'

/**
 * As chamadas do `pg_cron` (migration 0017): a rotina das 8 h e o reenvio a cada 15 minutos. Não
 * há sessão — o que protege é o token. Os usecases declaram `sistema`, então nem uma sessão válida
 * do Hub os executa sem ele.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/rotinas/diaria', RodarRotinaDiaria, { middlewares: [exigirTokenDeRotina] })
	rota.post('/rotinas/reenvio', RodarReenvio, { middlewares: [exigirTokenDeRotina] })
}
