import { AtribuirPreAnalise } from '@pre-analise/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * Rotas que o Hub chama. A atribuição da órfã (E-3b) é do Gerente (o `papeis` do usecase). As recusas de estado e de
 * destino são 409: a B16 estava velha, relê e mostra o texto.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.put('/pre-analises/:id/correspondente', AtribuirPreAnalise, {
		erros: {
			PRE_ANALISE_NAO_ENCONTRADA: 404,
			PRE_ANALISE_JA_ATRIBUIDA: 409,
			PRE_ANALISE_ENCERRADA: 409,
			CORRESPONDENTE_INVALIDO: 409,
		},
	})
}
