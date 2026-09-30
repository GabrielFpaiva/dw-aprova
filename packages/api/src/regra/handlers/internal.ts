import { EditarRegrasOperacionais, VerRegrasOperacionais } from '@regra/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** A tela `G05` do Hub. A permissão (só o administrador geral) mora no usecase, não aqui. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/regras-operacionais', VerRegrasOperacionais)
	rota.put('/regras-operacionais', EditarRegrasOperacionais, {
		erros: {
			REGRA_FORA_DO_INTERVALO: 422,
			REGRAS_SEM_MUDANCA: 422,
			REGRAS_ALTERADAS_POR_OUTRO: 409,
			// O limite não chegou a um bucket que falta no storage (`DrizzleLimiteDoBucket`): é o
			// ambiente, não a pessoa. A regra volta junto, e a G05 diz o que houve (task 74).
			BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO: 503,
			BUCKET_DE_FOTOS_NAO_ENCONTRADO: 503,
		},
	})
}
