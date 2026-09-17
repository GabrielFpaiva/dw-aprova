import { ConfirmarAnexo, IniciarAnexo } from '@documento/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o Hub chama. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/documentos', IniciarAnexo, {
		status: 201,
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			DOCUMENTO_JA_ANEXADO: 409,
			TIPO_NAO_EXIGIDO: 409,
		},
	})
	rota.post('/documentos/:id/confirmar', ConfirmarAnexo, {
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			DOCUMENTO_NAO_ENVIADO: 409,
		},
	})
}
