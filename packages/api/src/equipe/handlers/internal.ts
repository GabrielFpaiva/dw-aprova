import {
	AceitarConvite,
	ConvidarUsuario,
	DefinirDisponibilidade,
	DefinirMeuWhatsapp,
	DesativarUsuario,
	EditarPermissoes,
	ListarEquipe,
	MeuPerfil,
	RedistribuirProcessos,
	ReenviarConvite,
	TransferirCarteira,
} from '@equipe/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { criarRateLimit } from '@shared/http/middlewares/RateLimit'

const NAO_ENCONTRADO = { USUARIO_NAO_ENCONTRADO: 404 }

/**
 * Instância própria, só para o aceite — mesma decisão de `identificacao/handlers/external.ts`.
 *
 * É a única rota de escrita do módulo sem sessão, e o que a protege é um token de 32 bytes.
 * Sem limite, um anônimo tem orçamento ilimitado para chutar token e uma consulta ao banco
 * por chute. O limite não substitui a entropia do token; ele tira o martelo da mão.
 */
const limiteDoAceite = criarRateLimit()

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
		erros: {
			EMAIL_JA_CADASTRADO: 409,
			EMAIL_JA_CONVIDADO: 409,
		},
	})
	rota.post('/equipe/convites/:id/reenvio', ReenviarConvite, {
		erros: { CONVITE_NAO_ENCONTRADO: 404, CONVITE_JA_UTILIZADO: 409 },
	})
	rota.post('/equipe/convites/:token/aceitar', AceitarConvite, {
		middlewares: [limiteDoAceite],
		erros: {
			CONVITE_NAO_ENCONTRADO: 404,
			CONVITE_EXPIRADO: 410,
			CONVITE_JA_UTILIZADO: 409,
			EMAIL_JA_CADASTRADO: 409,
			// o corretor aceita sem CRECI, WhatsApp e CPF (informados no aceite desde 06/10)
			DADOS_DO_CORRETOR_OBRIGATORIOS: 422,
			// todo papel informa o WhatsApp no aceite (task 92)
			WHATSAPP_OBRIGATORIO: 422,
			FALHA_NA_CONTA_DE_ACESSO: 502,
		},
	})
	rota.get('/equipe', ListarEquipe)
	rota.get('/equipe/me', MeuPerfil, { erros: { USUARIO_NAO_ENCONTRADO: 404 } })
	// o próprio WhatsApp, do perfil (task 92): todo papel interno, só o de quem chama
	rota.patch('/equipe/me/whatsapp', DefinirMeuWhatsapp, { erros: { USUARIO_NAO_ENCONTRADO: 404 } })
	rota.patch('/equipe/:id/ativo', DesativarUsuario, {
		erros: {
			...NAO_ENCONTRADO,
			ULTIMO_GERENTE: 409,
			NAO_PODE_DESATIVAR_A_SI_MESMO: 422,
			PAPEL_SEM_USO: 409,
			CARTEIRA_SEM_DESTINO: 422,
			PROCESSOS_SEM_DESTINO: 422,
			DESTINO_INVALIDO: 422,
			ORIGEM_INVALIDA: 422,
		},
	})
	rota.patch('/equipe/:id/papel', EditarPermissoes, {
		erros: {
			...NAO_ENCONTRADO,
			ULTIMO_GERENTE: 409,
			CARTEIRA_NAO_VAZIA: 409,
			PROCESSOS_NAO_VAZIOS: 409,
			PAPEL_SEM_MUDANCA: 409,
		},
	})
	rota.patch('/equipe/:id/disponibilidade', DefinirDisponibilidade, {
		erros: { ...NAO_ENCONTRADO, DISPONIBILIDADE_NAO_SE_APLICA: 422 },
	})
	rota.post('/equipe/redistribuicao', RedistribuirProcessos, {
		erros: {
			...NAO_ENCONTRADO,
			PROCESSO_NAO_ENCONTRADO: 404,
			DESTINO_INVALIDO: 422,
			ORIGEM_INVALIDA: 422,
			SEM_PROCESSOS_ABERTOS: 409,
			CORRESPONDENTE_MUDOU: 409,
		},
	})
	rota.post('/equipe/:id/carteira', TransferirCarteira, {
		erros: { ...NAO_ENCONTRADO, DESTINO_INVALIDO: 422, ORIGEM_INVALIDA: 422, CARTEIRA_VAZIA: 409 },
	})
}
