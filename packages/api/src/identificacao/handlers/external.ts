import {
	EncerrarSessao,
	IdentificarCliente,
	InformarContato,
	ReenviarCodigo,
	RenovarSessao,
	VerificarCodigo,
} from '@identificacao/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { portaDoApp } from '@shared/http/middlewares/PortaDoApp'
import { criarRateLimit } from '@shared/http/middlewares/RateLimit'

/**
 * A porta do app do cliente (task 29, frente 1): CPF → desafio → código → token. Duas instâncias de rate
 * limit por IP: uma para as quatro rotas da identificação e outra, abaixo, para a renovação (o que o limite segura
 * e o que não segura está em `RateLimit.ts`). Fechadas enquanto não há app (`portaDoApp`, task 52).
 *
 * O Router não abre transação em volta dos handlers: `VerificarCodigo` e `RenovarSessao` gravam a tentativa
 * errada / a revogação e só depois lançam o erro, e uma transação externa desfaria isso no rollback.
 */
const limite = criarRateLimit()
const middlewares = [portaDoApp, limite]

/**
 * A renovação tem contador próprio e teto maior: ela roda com o app já logado, e um 429 ali devolve a pessoa à
 * tela de CPF. Atrás de NAT compartilhado, os logins dos outros comeriam o orçamento dela se dividissem a janela.
 */
const limiteDaRenovacao = criarRateLimit({ limite: 30 })

/**
 * O "Sair" (task 31) com contador próprio (review da #289): no da renovação, 30 renovações de outros clientes atrás do
 * mesmo NAT davam 429 ao "Sair", o app apagava o cofre e seguia, e a sessão continuava válida na API por 30 dias.
 */
const limiteDoEncerramento = criarRateLimit({ limite: 30 })

const ERROS_DO_DESAFIO = {
	IDENTIFICACAO_EM_EXCESSO: 429,
	DESAFIO_INVALIDO: 404,
	DESAFIO_EXPIRADO: 410,
	CODIGO_INVALIDO: 422,
	ENVIO_INDISPONIVEL: 503,
} as const

export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/clientes/identificacao', IdentificarCliente, {
		middlewares,
		status: 202,
		erros: { ...ERROS_DO_DESAFIO, TERMOS_DESATUALIZADOS: 422 },
	})
	rota.post('/clientes/identificacao/contato', InformarContato, {
		middlewares,
		status: 202,
		erros: ERROS_DO_DESAFIO,
	})
	rota.post('/clientes/identificacao/reenviar', ReenviarCodigo, {
		middlewares,
		status: 202,
		erros: ERROS_DO_DESAFIO,
	})
	rota.post('/clientes/identificacao/codigo', VerificarCodigo, {
		middlewares,
		erros: { ...ERROS_DO_DESAFIO, TERMOS_DESATUALIZADOS: 422 },
	})
	rota.post('/clientes/sessao/renovar', RenovarSessao, {
		middlewares: [portaDoApp, limiteDaRenovacao],
		erros: { SESSAO_INVALIDA: 401 },
	})
	rota.post('/clientes/sessao/encerrar', EncerrarSessao, {
		middlewares: [portaDoApp, limiteDoEncerramento],
		erros: { SESSAO_INVALIDA: 401 },
	})
}
