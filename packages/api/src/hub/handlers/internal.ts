import { FilaDeLeads, VisaoGeralAdmin } from '@hub/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** As leituras das telas do administrador (A01–A12). Todas GET, todas `somente-leitura`. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/hub/admin/visao-geral', VisaoGeralAdmin)
	rota.get('/hub/admin/leads', FilaDeLeads)
}
