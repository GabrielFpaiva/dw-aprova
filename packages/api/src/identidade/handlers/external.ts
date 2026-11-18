import { LIMITE_POR_IP_DA_IDENTIDADE } from '@identidade/objects'
import { RegistrarIdentidade } from '@identidade/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { portaDoApp } from '@shared/http/middlewares/PortaDoApp'
import { criarRateLimit } from '@shared/http/middlewares/RateLimit'

/** A identidade do app (task 29, frente 4). Contador de IP próprio: não divide a janela com a identificação. */
const limite = criarRateLimit({ limite: LIMITE_POR_IP_DA_IDENTIDADE })

export const rotasExternas: RouteRegistrar = rota => {
	/** O resultado da conferência no celular (spec de 17/11) e as fotos do documento; a selfie não vem. */
	rota.post('/identidade', RegistrarIdentidade, {
		middlewares: [portaDoApp, limite],
		erros: {
			PROVA_DE_VIDA_NAO_CONFIGURADA: 404,
			JORNADA_NAO_ENCONTRADA: 404,
			TRANSICAO_INVALIDA: 409,
			TERMOS_DESATUALIZADOS: 422,
			FALHA_NO_ARMAZENAMENTO: 503,
			ARQUIVO_NAO_ENCONTRADO: 503,
			BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO: 503,
			CHAVE_INVALIDA: 503,
		},
	})
}
