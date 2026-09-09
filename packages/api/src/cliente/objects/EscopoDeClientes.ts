import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'

/**
 * Quem cada papel alcança na carteira.
 *
 * Fica num lugar só para `Interesse` e `Negociacao` reusarem em vez de recopiar o `if`, e
 * mora aqui — e não em policy SQL — porque a autorização do projeto tem uma fonte da
 * verdade só, que é o usecase.
 */
export type EscopoDeClientes =
	| { tipo: 'TODOS' }
	| { tipo: 'CARTEIRA'; corretorId: string }
	| { tipo: 'NENHUM' }

export function escopoDe(usuario: AuthenticatedUser): EscopoDeClientes {
	switch (usuario.papel) {
		case Papel.ADMIN_GERAL:
			return { tipo: 'TODOS' }
		case Papel.CORRETOR:
			return { tipo: 'CARTEIRA', corretorId: usuario.id }
		/**
		 * O correspondente deveria enxergar o cliente dentro dos processos atribuídos, e os
		 * agregados que definem "atribuído" — Negociacao e ProcessoCaixa — ainda não
		 * existem. Até lá alcança ninguém, em vez de a gente inventar a regra de outra task.
		 * É aqui que a mudança entra quando eles nascerem.
		 */
		case Papel.CORRESPONDENTE:
			return { tipo: 'NENHUM' }
		/** Nenhum dos dois opera carteira: o de imóveis cuida do estoque, o cliente usa o app. */
		case Papel.ADMIN_IMOVEIS:
		case Papel.CLIENTE:
			return { tipo: 'NENHUM' }
		/**
		 * Cada papel enumerado, e nada de `default`: papel novo passa a quebrar a compilação
		 * aqui. Com `default`, ele cairia calado em NENHUM — e um papel que deveria enxergar
		 * a carteira estrearia com a lista vazia, que é falha difícil de ler como bug.
		 */
		default:
			return papelDesconhecido(usuario.papel)
	}
}

function papelDesconhecido(papel: never): never {
	throw new Error(`papel sem escopo definido: ${papel}`)
}

/**
 * O escopo alcança um cliente com essa carteira?
 *
 * Mora junto do escopo para que `ObterCliente` e `AbrirLead` façam a mesma pergunta com o
 * mesmo código: dois `if` escritos à mão é como um deles acaba mais permissivo que o outro.
 */
export function alcanca(escopo: EscopoDeClientes, corretorId: string | null): boolean {
	switch (escopo.tipo) {
		case 'TODOS':
			return true
		case 'CARTEIRA':
			return corretorId !== null && corretorId === escopo.corretorId
		/** Enumerado pelo mesmo motivo de `escopoDe`: escopo novo tem que quebrar aqui. */
		case 'NENHUM':
			return false
	}
}
