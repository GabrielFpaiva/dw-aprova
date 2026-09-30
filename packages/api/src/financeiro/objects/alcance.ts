import type { Negociacao } from '@negociacao/entities'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'

/**
 * A matriz do módulo (decisão 10 da supertask de 29/09, task 68): Gerente, corretor e correspondente
 * veem; registram o Gerente e o financeiro. O cliente não vê nada disto.
 */
export const QUEM_VE_O_FINANCEIRO = [
	Papel.GERENTE,
	Papel.FINANCEIRO,
	Papel.CORRETOR,
	Papel.CORRESPONDENTE,
] as const
export const QUEM_REGISTRA_O_FINANCEIRO = [Papel.GERENTE, Papel.FINANCEIRO] as const

/**
 * O financeiro desta negociação está ao alcance de quem pede? Gerente e financeiro alcançam todos; o
 * corretor, o da negociação dele; o correspondente, o da negociação atribuída a ele. O corretor segue
 * alcançando depois de a negociação acabar: o financeiro anda depois da entrega do imóvel.
 */
export function alcancaFinanceiro(usuario: AuthenticatedUser, negociacao: Negociacao): boolean {
	switch (usuario.papel) {
		case Papel.GERENTE:
		case Papel.FINANCEIRO:
			return true
		case Papel.CORRETOR:
			return negociacao.corretorId.value === usuario.id
		case Papel.CORRESPONDENTE:
			return negociacao.correspondenteId?.value === usuario.id
		case Papel.CLIENTE:
			return false
		/** Cada papel enumerado, e nada de `default`: papel novo quebra a compilação aqui. */
		default:
			return papelDesconhecido(usuario.papel)
	}
}

function papelDesconhecido(papel: never): never {
	throw new Error(`papel sem alcance no financeiro: ${String(papel)}`)
}
