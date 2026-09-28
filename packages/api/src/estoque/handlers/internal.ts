import {
	BloquearUnidade,
	CriarEmpreendimento,
	CriarUnidade,
	EditarEmpreendimento,
	EditarUnidade,
	IniciarEnvioDaGaleria,
	LiberarUnidade,
	ListarEmpreendimentos,
	ListarUnidades,
	ObterEmpreendimento,
	ObterHistoricoDaUnidade,
	PublicarEmpreendimento,
} from '@estoque/usecases'
import type { RouteRegistrar } from '@shared/http/App'

export const rotasInternas: RouteRegistrar = rota => {
	const erros = {
		EMPREENDIMENTO_NAO_ENCONTRADO: 404,
		UNIDADE_NAO_ENCONTRADA: 404,
		UNIDADE_DUPLICADA: 409,
		MOTIVO_DE_BLOQUEIO_OBRIGATORIO: 422,
		TRANSICAO_DE_UNIDADE_INVALIDA: 409,
	}
	rota.post('/empreendimentos', CriarEmpreendimento, { status: 201 })
	rota.put('/empreendimentos/:id', EditarEmpreendimento, { erros })
	rota.patch('/empreendimentos/:id/publicacao', PublicarEmpreendimento, { erros })
	rota.post('/empreendimentos/galeria', IniciarEnvioDaGaleria, {
		status: 201,
		erros: { ARQUIVO_ACIMA_DO_LIMITE: 422 },
	})
	rota.get('/empreendimentos-admin', ListarEmpreendimentos)
	rota.get('/empreendimentos-admin/:id', ObterEmpreendimento, { erros })
	rota.post('/unidades', CriarUnidade, { status: 201, erros })
	rota.put('/unidades/:id', EditarUnidade, { erros })
	rota.get('/empreendimentos-admin/:empreendimentoId/unidades', ListarUnidades, { erros })
	rota.patch('/unidades/:id/bloqueio', BloquearUnidade, { erros })
	rota.patch('/unidades/:id/liberacao', LiberarUnidade, { erros })
	rota.get('/unidades/:id/historico', ObterHistoricoDaUnidade, { erros })
}
