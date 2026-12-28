import {
	ReconsultarCreditoPendente,
	RodarDistribuicao,
	RodarLembretes,
	RodarReenvio,
	RodarRotinaDiaria,
} from '@rotina/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { GuardarLeituraDaMeta } from '@trafego/usecases'
import { exigirTokenDeRotina } from './token'

/**
 * As chamadas do `pg_cron`: a rotina das 8 h e o reenvio a cada 15 minutos (migration 0017), os
 * avisos de visita a cada 10 (migration 0021), a reconsulta de crédito a cada 30 (migration 0030), a
 * distribuição automática dos leads a cada minuto, só ligada (migration 0087), e a leitura da conta de
 * anúncios da Meta de hora em hora (migration 0090). Não há sessão — o que protege é o token. Os usecases
 * declaram `sistema`, então nem uma sessão válida do Hub os executa sem ele.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/rotinas/diaria', RodarRotinaDiaria, { middlewares: [exigirTokenDeRotina] })
	rota.post('/rotinas/reenvio', RodarReenvio, { middlewares: [exigirTokenDeRotina] })
	rota.post('/rotinas/lembretes', RodarLembretes, { middlewares: [exigirTokenDeRotina] })
	rota.post('/rotinas/distribuicao', RodarDistribuicao, { middlewares: [exigirTokenDeRotina] })
	rota.post('/rotinas/leitura-da-meta', GuardarLeituraDaMeta, { middlewares: [exigirTokenDeRotina] })
	/** Sem efeito desde a task 58: atende o job da 0030 até ele sair do pg_cron à mão. */
	rota.post('/rotinas/reconsulta-de-credito', ReconsultarCreditoPendente, {
		middlewares: [exigirTokenDeRotina],
	})
}
