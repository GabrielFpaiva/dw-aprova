import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'

/**
 * Quem cada papel alcança na lista de negociações.
 *
 * Existe separado de `EscopoDeClientes` porque as duas perguntas são diferentes: lá o
 * correspondente alcança clientes **através** das negociações atribuídas; aqui ele alcança
 * as negociações direto, pelo próprio campo. Unificar os dois faria um escopo com duas
 * leituras conforme o chamador, que é a forma mais discreta de vazar dado.
 */
export type EscopoDeNegociacoes =
	| { tipo: 'TODAS' }
	| { tipo: 'DO_CORRETOR'; corretorId: string }
	| { tipo: 'DO_CORRESPONDENTE'; correspondenteId: string }
	| { tipo: 'NENHUMA' }

export function escopoDeNegociacoes(usuario: AuthenticatedUser): EscopoDeNegociacoes {
	switch (usuario.papel) {
		case Papel.ADMIN_GERAL:
			return { tipo: 'TODAS' }
		case Papel.CORRETOR:
			return { tipo: 'DO_CORRETOR', corretorId: usuario.id }
		case Papel.CORRESPONDENTE:
			return { tipo: 'DO_CORRESPONDENTE', correspondenteId: usuario.id }
		/** O de imóveis cuida do estoque; o cliente usa o app, e lê a dele por outra rota. */
		case Papel.ADMIN_IMOVEIS:
		case Papel.CLIENTE:
			return { tipo: 'NENHUMA' }
		/**
		 * Cada papel enumerado, e nada de `default`: papel novo quebra a compilação aqui em
		 * vez de estrear com a lista vazia, que é falha difícil de ler como bug.
		 */
		default:
			return papelDesconhecido(usuario.papel)
	}
}

function papelDesconhecido(papel: never): never {
	throw new Error(`papel sem escopo de negociações: ${String(papel)}`)
}
