import { avisoDaDidit } from '@identidade/middlewares'
import { LIMITE_POR_IP_DA_IDENTIDADE } from '@identidade/objects'
import {
	AbrirSessaoDeIdentidade,
	ConsultarSessaoDeIdentidade,
	ReceberAvisoDaDidit,
} from '@identidade/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { portaDoApp } from '@shared/http/middlewares/PortaDoApp'
import { criarRateLimit } from '@shared/http/middlewares/RateLimit'

/** A identidade do app (task 29, frente 4). Contador de IP próprio: não divide a janela com a identificação. */
const limite = criarRateLimit({ limite: LIMITE_POR_IP_DA_IDENTIDADE })

export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/identidade/sessao', AbrirSessaoDeIdentidade, {
		middlewares: [portaDoApp, limite],
		erros: {
			PROVA_DE_VIDA_NAO_CONFIGURADA: 404,
			JORNADA_NAO_ENCONTRADA: 404,
			TRANSICAO_INVALIDA: 409,
			TERMOS_DESATUALIZADOS: 422,
			PROVA_DE_VIDA_EM_EXCESSO: 429,
			PROVA_DE_VIDA_INDISPONIVEL: 503,
		},
	})
	rota.get('/identidade/sessao', ConsultarSessaoDeIdentidade, {
		middlewares: [portaDoApp],
		erros: { SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA: 404 },
	})
	/** Sem `portaDoApp`: o aviso vem da Didit, não do app. A assinatura é a porta (`avisoDaDidit`). */
	rota.post('/webhooks/didit', ReceberAvisoDaDidit, {
		middlewares: [avisoDaDidit],
		erros: { PROVA_DE_VIDA_INDISPONIVEL: 503 },
	})
}
