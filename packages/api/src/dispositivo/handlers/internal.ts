import { RegistrarDispositivoDaEquipe, RemoverDispositivoDaEquipe } from '@dispositivo/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * Rotas do Hub para o aparelho de push de quem está na sessão. A remoção é `POST`, e não `DELETE`,
 * pelo mesmo motivo de `external.ts`: o `Router` não lê corpo em `DELETE`, e token de push em URL
 * fica em log de acesso.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/dispositivos-da-equipe', RegistrarDispositivoDaEquipe)
	rota.post('/dispositivos-da-equipe/remocao', RemoverDispositivoDaEquipe, {
		erros: { DISPOSITIVO_NAO_ENCONTRADO: 404 },
	})
}
