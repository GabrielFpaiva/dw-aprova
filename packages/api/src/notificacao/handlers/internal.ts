import {
	EditarPreferencias,
	ListarNotificacoes,
	MarcarNotificacaoComoLida,
	MarcarTodasComoLidas,
	VerPreferencias,
} from '@notificacao/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * As telas `G02` (central) e `G04` (alertas por e-mail) do Hub. Cada um só vê e mexe no que é
 * seu: o destinatário sai da sessão, nunca da rota.
 *
 * `/notificacoes/lidas` e `/notificacoes/preferencias` se registram antes de `/:id/lida`, pela
 * mesma razão das rotas fixas de `documento`.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/notificacoes', ListarNotificacoes)
	rota.post('/notificacoes/lidas', MarcarTodasComoLidas)
	rota.get('/notificacoes/preferencias', VerPreferencias)
	rota.put('/notificacoes/preferencias', EditarPreferencias)
	rota.patch('/notificacoes/:id/lida', MarcarNotificacaoComoLida, {
		erros: { NOTIFICACAO_NAO_ENCONTRADA: 404 },
	})
}
