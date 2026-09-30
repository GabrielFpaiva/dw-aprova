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
	/** O correspondente alcança o cliente **através** da negociação atribuída a ele. */
	| { tipo: 'ATRIBUIDOS'; correspondenteId: string }
	| { tipo: 'NENHUM' }

export function escopoDe(usuario: AuthenticatedUser): EscopoDeClientes {
	switch (usuario.papel) {
		case Papel.GERENTE:
			return { tipo: 'TODOS' }
		case Papel.CORRETOR:
			return { tipo: 'CARTEIRA', corretorId: usuario.id }
		/**
		 * O correspondente enxerga o cliente dentro dos processos atribuídos a ele, e quem
		 * define "atribuído" é a negociação. Quem responde a pergunta é o repositório, que
		 * sabe consultar a tabela — aqui o escopo só carrega de quem é o processo.
		 */
		case Papel.CORRESPONDENTE:
			return { tipo: 'ATRIBUIDOS', correspondenteId: usuario.id }
		/** O cliente usa o app, não opera carteira. */
		case Papel.CLIENTE:
			return { tipo: 'NENHUM' }
		/**
		 * O financeiro opera o pós-conformidade no módulo `financeiro`, que tem o próprio alcance
		 * (`alcancaFinanceiro`); carteira de cliente ele não tem (task 68).
		 */
		case Papel.FINANCEIRO:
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
		/**
		 * A pergunta desta função é sobre carteira, e o correspondente não alcança por
		 * carteira: quem responde por ele é o repositório, que sabe consultar a negociação.
		 * Responder `true` aqui abriria todo cliente a todo correspondente.
		 */
		case 'ATRIBUIDOS':
			return false
		/** Enumerado pelo mesmo motivo de `escopoDe`: escopo novo tem que quebrar aqui. */
		case 'NENHUM':
			return false
	}
}
