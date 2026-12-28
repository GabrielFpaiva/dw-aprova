import { MudarChaveDaDuda, ResolverChamado } from '@atendimento/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** As ações da aba Duda no Hub (task 130.5). A leitura é do `hub`. Só a Gerente: a permissão mora nos usecases. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.put('/atendimento/duda/chave', MudarChaveDaDuda, { erros: { ATENDIMENTO_DESLIGADO: 409 } })
	rota.post('/atendimento/conversas/:conversaId/resolver', ResolverChamado, {
		erros: { CONVERSA_NAO_ENCONTRADA: 404 },
	})
}
