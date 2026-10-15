import { IdentificarCliente } from '@identificacao/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { portaDoApp } from '@shared/http/middlewares/PortaDoApp'
import { criarRateLimit } from '@shared/http/middlewares/RateLimit'

/**
 * Instância própria, e aplicada só nesta rota.
 *
 * `POST /clientes/identificacao` é a única rota pública de **escrita** da API: sem sessão,
 * sem token, e cria uma linha durável em `cliente`. CPF válido se gera com o algoritmo
 * publicado dos dígitos verificadores, então sem limite nenhum dá para encher a tabela de
 * fora. `GET /jornada` também é pública, mas exige o token curto; o resto do Hub exige
 * sessão — nenhuma das duas precisa disto, e um limite global castigaria o corretor
 * trabalhando pelo que um anônimo fez.
 *
 * O que este limite alcança e o que não alcança está escrito em `RateLimit.ts`. O resumo:
 * segura uma origem só martelando, não segura atacante distribuído, e não substitui a prova
 * de posse (código por SMS ou e-mail) que o onboarding do app tem que exigir antes de emitir
 * o token.
 */
const limiteDeIdentificacao = criarRateLimit()

/** Rotas que o app do cliente chama. Fechadas enquanto não há app (`portaDoApp`, task 52). */
export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/clientes/identificacao', IdentificarCliente, {
		middlewares: [portaDoApp, limiteDeIdentificacao],
		// task 52, camada 2: o mesmo CPF demais na hora, ou o teto de clientes novos pelo app
		erros: { IDENTIFICACAO_EM_EXCESSO: 429 },
	})
}
