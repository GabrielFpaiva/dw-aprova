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
		case Papel.GERENTE:
			return { tipo: 'TODAS' }
		case Papel.CORRETOR:
			return { tipo: 'DO_CORRETOR', corretorId: usuario.id }
		case Papel.CORRESPONDENTE:
			return { tipo: 'DO_CORRESPONDENTE', correspondenteId: usuario.id }
		/** O cliente usa o app, e lê a dele por outra rota. */
		case Papel.CLIENTE:
			return { tipo: 'NENHUMA' }
		/**
		 * O financeiro alcança a negociação só pelo registro financeiro dela (`alcancaFinanceiro`), e
		 * não pela lista e pelas telas da negociação (task 68).
		 */
		case Papel.FINANCEIRO:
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
