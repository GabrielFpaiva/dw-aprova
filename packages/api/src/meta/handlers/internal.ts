import { DefinirMeta } from '@meta/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** A meta de vendas que o Gerente define no painel de desempenho (task 73). A leitura mora no Hub. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.put('/metas/:corretorId/:mes', DefinirMeta, {
		erros: {
			CORRETOR_NAO_ENCONTRADO: 404,
			CORRETOR_INATIVO: 409,
			META_ALTERADA_POR_OUTRO: 409,
			META_DE_MES_ENCERRADO: 422,
			META_SEM_MUDANCA: 422,
			/** O schema já recusa antes; fica mapeado para quem chegar à entidade por outro caminho. */
			META_INVALIDA: 400,
		},
	})
}
