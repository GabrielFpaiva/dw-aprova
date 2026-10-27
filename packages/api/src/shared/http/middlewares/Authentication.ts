import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import { buscarPerfilNoBanco } from '@shared/auth/buscarPerfilNoBanco'
import { PAPEIS_INTERNOS, type Papel } from '@shared/auth/Papel'
import { papelEfetivo } from '@shared/auth/papelEfetivo'
import type { BuscarPerfilDeAcesso } from '@shared/auth/PerfilDeAcesso'
import { verifyToken } from '@shared/auth/verifyToken'
import { BaseError } from '@shared/types/BaseError'
import type { ContaDesativada } from '@shared/types/ExecutionContext'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { createMiddleware } from 'hono/factory'
import type { HonoEnv } from '../HonoEnv'

export interface AutenticacaoOptions {
	/** Trocável no teste para não precisar assinar token de verdade. */
	verificar?: (token: string) => Promise<AuthenticatedUser>
	buscarPerfil?: BuscarPerfilDeAcesso
}

/** O cabeçalho com que o site pede o modo corretor da gerente (`papelEfetivo`). */
export const CABECALHO_DO_MODO = 'x-hub-modo'

function tokenDoHeader(header: string | undefined): string | null {
	if (!header) return null

	const [esquema, valor] = header.split(' ')
	if (!valor || esquema?.toLowerCase() !== 'bearer') return null

	return valor
}

/**
 * Task 101-F: só `AUTH_EXIGIR_AAL2=true` exige o segundo fator da sessão do Hub; ausente ou qualquer outro
 * valor, como antes. Lido a cada requisição, e não no boot, para o teste de rota trocar sem remontar o app.
 */
function exigeAal2(ambiente: Record<string, string | undefined> = process.env): boolean {
	return ambiente.AUTH_EXIGIR_AAL2 === 'true'
}

function operaOHub(papel: Papel): boolean {
	return (PAPEIS_INTERNOS as readonly Papel[]).includes(papel)
}

/** O que a sessão válida deixa no contexto: quem entra, a marca da conta desativada, ou nada. */
type Identificacao = { usuario: AuthenticatedUser } | { contaDesativada: ContaDesativada } | null

/**
 * Coloca o usuário autenticado no contexto.
 *
 * São duas perguntas, e as duas precisam de resposta a cada requisição: o token diz quem é
 * (assinatura conferida contra a JWKS do Supabase) e a tabela `usuario` diz se ainda pode
 * entrar e com qual papel. O papel do banco vence o do token — desativar ou rebaixar alguém
 * vale na requisição seguinte, sem esperar a sessão expirar, que é o que a tela A11 promete.
 *
 * O middleware nunca barra ninguém por conta própria: token ruim, conta desativada ou perfil
 * inexistente apenas deixam a requisição sem `usuario`. Quem recusa é o Handler, que é o único
 * lugar que sabe se aquele usecase é público — por isso o mesmo middleware serve para as
 * rotas do onboarding e para as do Hub.
 *
 * A conta que existe e está desativada (task 106.9) leva, além disso, a marca `contaDesativada` (id e
 * papel do banco): a rota `publico` segue a atendendo como anônima, e a que não é `publico` nem `sistema`
 * responde 403 `CONTA_DESATIVADA`, que o site leva ao aviso da conta desativada, e não 401, que o levaria
 * ao login. O perfil inexistente não leva marca e segue no 401. A conta desativada é conferida antes do
 * segundo fator: o aviso vale em `aal1` ou `aal2`.
 *
 * Com `AUTH_EXIGIR_AAL2=true`, a sessão ativa de quem opera o Hub (pelo papel do banco) sem o segundo
 * fator (`aal2`) conta como sessão inválida: segue anônima, sem marca, e o Handler responde 401, não 403,
 * porque o site manda o 401 ao login, e o login leva ao segundo fator. O app do cliente não entra: o
 * token dele (task 52) nem passa no `verifyToken`, e quem o reconhece é o `IdentidadeDeCliente`.
 *
 * A exceção é falha que não seja de autenticação. Banco fora do ar ou segredo ausente sobem
 * e viram 500: cair para anônimo transformaria indisponibilidade em 401, que faz o usuário
 * culpar a própria senha e não acende alarme nenhum.
 */
export function criarAutenticacao(opcoes: AutenticacaoOptions = {}) {
	const verificar = opcoes.verificar ?? verifyToken
	const buscarPerfil = opcoes.buscarPerfil ?? buscarPerfilNoBanco

	return createMiddleware<HonoEnv>(async (c, next) => {
		const token = tokenDoHeader(c.req.header('authorization'))
		if (!token) return next()

		const resultado = await tryCatchAsync<Identificacao>(async () => {
			const doToken = await verificar(token)

			const perfil = await buscarPerfil(doToken.id)
			if (!perfil) return null
			if (!perfil.ativo) return { contaDesativada: { id: doToken.id, papel: perfil.papel } }
			if (exigeAal2() && operaOHub(perfil.papel) && doToken.aal !== 'aal2') return null

			// task 118, passo 3: o modo corretor da gerente sai depois das travas, que olham o papel do banco
			return { usuario: { ...doToken, ...papelEfetivo(perfil.papel, c.req.header(CABECALHO_DO_MODO)) } }
		})

		if (resultado.error) {
			const ehAutenticacao =
				resultado.error instanceof BaseError && resultado.error.code === 'NAO_AUTENTICADO'
			if (!ehAutenticacao) throw resultado.error

			return next()
		}

		if (resultado.data && 'usuario' in resultado.data) c.set('usuario', resultado.data.usuario)
		if (resultado.data && 'contaDesativada' in resultado.data) {
			c.set('contaDesativada', resultado.data.contaDesativada)
		}

		return next()
	})
}

export const authentication = criarAutenticacao()
