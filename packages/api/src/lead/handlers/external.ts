import { CapturarLead } from '@lead/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { criarRateLimit } from '@shared/http/middlewares/RateLimit'

/**
 * Instância própria, como a do `POST /clientes/identificacao` (`cliente/handlers/external.ts`), e pelo
 * mesmo motivo: é rota pública de **escrita**, sem sessão, que grava uma linha durável. Sem limite, dava
 * para encher a fila do Gerente de fora. O que o limite alcança e o que não alcança está em
 * `RateLimit.ts`: segura uma origem martelando, não um atacante distribuído.
 */
const limiteDeCaptura = criarRateLimit()

/** Rotas que a página de captura do site chama (task 61). */
export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/leads/captura', CapturarLead, {
		status: 201,
		middlewares: [limiteDeCaptura],
	})
}
