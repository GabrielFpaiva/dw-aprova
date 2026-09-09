import {
	AceitarConvite,
	ConvidarUsuario,
	DefinirDisponibilidade,
	DesativarUsuario,
	EditarPermissoes,
	ListarEquipe,
	RedistribuirProcessos,
} from '@equipe/usecases'
import type { RouteRegistrar } from '@shared/http/App'

const NAO_ENCONTRADO = { USUARIO_NAO_ENCONTRADO: 404 }

/**
 * As telas A11 e C06 do Hub.
 *
 * `EscolherCorrespondente` não aparece aqui, e é a única exceção: ele é chamado pelo usecase
 * da negociação, não por uma tela. Dar rota a ele permitiria atribuir correspondente sem
 * negociação nenhuma acontecer.
 *
 * `POST /equipe/convites/:token/aceitar` é a única rota pública do módulo: quem aceita ainda
 * não tem conta para se autenticar. Quem autoriza é o token no caminho.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/equipe/convites', ConvidarUsuario, {
		status: 201,
		erros: { EMAIL_JA_CADASTRADO: 409, EMAIL_JA_CONVIDADO: 409 },
	})
	rota.post('/equipe/convites/:token/aceitar', AceitarConvite, {
		erros: {
			CONVITE_NAO_ENCONTRADO: 404,
			CONVITE_EXPIRADO: 410,
			CONVITE_JA_UTILIZADO: 409,
			EMAIL_JA_CADASTRADO: 409,
			FALHA_NA_CONTA_DE_ACESSO: 502,
		},
	})
	rota.get('/equipe', ListarEquipe)
	rota.patch('/equipe/:id/ativo', DesativarUsuario, {
		erros: { ...NAO_ENCONTRADO, ULTIMO_ADMIN_GERAL: 409, NAO_PODE_DESATIVAR_A_SI_MESMO: 422 },
	})
	rota.patch('/equipe/:id/papel', EditarPermissoes, {
		erros: { ...NAO_ENCONTRADO, ULTIMO_ADMIN_GERAL: 409 },
	})
	rota.patch('/equipe/:id/disponibilidade', DefinirDisponibilidade, {
		erros: { ...NAO_ENCONTRADO, DISPONIBILIDADE_NAO_SE_APLICA: 422 },
	})
	rota.post('/equipe/redistribuicao', RedistribuirProcessos, {
		erros: { ...NAO_ENCONTRADO, PROCESSO_NAO_ENCONTRADO: 404, DESTINO_INVALIDO: 422 },
	})
}
