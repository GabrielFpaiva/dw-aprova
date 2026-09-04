import type { AuthenticatedUser } from '@shared/auth/AuthenticatedUser'
import { buscarPerfilNoBanco } from '@shared/auth/buscarPerfilNoBanco'
import type { BuscarPerfilDeAcesso } from '@shared/auth/PerfilDeAcesso'
import { verifyToken } from '@shared/auth/verifyToken'
import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { createMiddleware } from 'hono/factory'
import type { HonoEnv } from '../HonoEnv'

export interface AutenticacaoOptions {
	/** Trocável no teste para não precisar assinar token de verdade. */
	verificar?: (token: string) => Promise<AuthenticatedUser>
	buscarPerfil?: BuscarPerfilDeAcesso
}

function tokenDoHeader(header: string | undefined): string | null {
	if (!header) return null

	const [esquema, valor] = header.split(' ')
	if (!valor || esquema?.toLowerCase() !== 'bearer') return null

	return valor
}

/**
 * Coloca o usuário autenticado no contexto.
 *
 * São duas perguntas, e as duas precisam de resposta a cada requisição: o token diz quem é
 * (assinatura conferida contra a JWKS do Supabase) e a tabela `usuario` diz se ainda pode
 * entrar e com qual papel. O papel do banco vence o do token — desativar ou rebaixar alguém
 * vale na requisição seguinte, sem esperar a sessão expirar, que é o que a tela A11 promete.
 *
 * O middleware nunca barra ninguém por conta própria: token ruim, conta desativada ou perfil
 * inexistente apenas deixam a requisição anônima. Quem recusa é o Handler, que é o único
 * lugar que sabe se aquele usecase é público — por isso o mesmo middleware serve para as
 * rotas do onboarding e para as do Hub.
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

		const resultado = await tryCatchAsync<AuthenticatedUser | null>(async () => {
			const doToken = await verificar(token)

			const perfil = await buscarPerfil(doToken.id)
			if (!perfil?.ativo) return null

			return { ...doToken, papel: perfil.papel }
		})

		if (resultado.error) {
			const ehAutenticacao =
				resultado.error instanceof BaseError && resultado.error.code === 'NAO_AUTENTICADO'
			if (!ehAutenticacao) throw resultado.error

			return next()
		}

		if (resultado.data) c.set('usuario', resultado.data)

		return next()
	})
}

export const authentication = criarAutenticacao()
