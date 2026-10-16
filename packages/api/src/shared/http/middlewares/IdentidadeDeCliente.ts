import { verificarClienteDaSessao } from '@shared/auth/tokenDeCliente'
import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { createMiddleware } from 'hono/factory'
import type { HonoEnv } from '../HonoEnv'

export interface IdentidadeDeClienteOptions {
	/** Trocável no teste para não precisar assinar token de verdade. */
	verificar?: (token: string) => Promise<string>
}

function tokenDoHeader(header: string | undefined): string | null {
	if (!header) return null

	const [esquema, valor] = header.split(' ')
	if (!valor || esquema?.toLowerCase() !== 'bearer') return null

	return valor
}

/**
 * Coloca no contexto de quem é a jornada, quando o Bearer é um token do app do cliente.
 *
 * Roda depois da autenticação e no mesmo header de propósito: as duas identidades chegam
 * como `Authorization: Bearer`, e o que separa uma da outra é a assinatura, não a rede. Se
 * a autenticação já reconheceu uma sessão do Hub, este middleware não faz nada — sessão de
 * funcionário não é identidade de cliente.
 *
 * Como o outro, nunca barra ninguém: token ruim segue anônimo e quem recusa é o usecase,
 * que é o único lugar que sabe se aquela chamada precisava de cliente. A exceção é a mesma:
 * falha que não seja de autenticação — segredo ausente, por exemplo — sobe e vira 500.
 */
export function criarIdentidadeDeCliente(opcoes: IdentidadeDeClienteOptions = {}) {
	const verificar = opcoes.verificar ?? verificarClienteDaSessao

	return createMiddleware<HonoEnv>(async (c, next) => {
		if (c.get('usuario')) return next()

		const token = tokenDoHeader(c.req.header('authorization'))
		if (!token) return next()

		const resultado = await tryCatchAsync(() => verificar(token))

		if (resultado.error) {
			const ehAutenticacao =
				resultado.error instanceof BaseError && resultado.error.code === 'NAO_AUTENTICADO'
			if (!ehAutenticacao) throw resultado.error

			return next()
		}

		if (resultado.data) c.set('clienteId', resultado.data)

		return next()
	})
}

export const identidadeDeCliente = criarIdentidadeDeCliente()
