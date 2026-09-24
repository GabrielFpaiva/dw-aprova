import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'

/** Exportada para `ConcessoesDeAcessoAoDocumento` calcular `expiraEm` com a mesma unidade. */
export const MS_POR_DIA = 24 * 60 * 60 * 1000

export interface ContextoDoDocumento {
	clienteId: string
	/**
	 * Até quando o corretor da negociação alcança o documento depois do fim — gravado na
	 * negociação no encerramento, com o prazo da `G05` que valia ali (`negociacao.acessoCorretorAte`).
	 * Nulo quando a negociação está aberta, ou quando o documento não tem negociação.
	 */
	acessoDoCorretorAte: Date | null
	/** Nulo quando o documento é do onboarding, antes de existir negociação. */
	corretorDaNegociacaoId: string | null
	correspondenteDaNegociacaoId: string | null
	/** Dono da carteira do cliente hoje. É o que rege o documento sem negociação. */
	corretorDaCarteiraId: string | null
	temConcessaoViva: boolean
}

export type MotivoDeAcesso =
	| {
			alcanca: true
			porque:
				| 'ADMIN'
				| 'NEGOCIACAO_ABERTA'
				| 'DENTRO_DO_PRAZO'
				| 'CONCESSAO'
				| 'CARTEIRA'
				| 'ATRIBUIDO'
				| 'PROPRIO'
	  }
	| { alcanca: false; porque: 'PRAZO_EXPIRADO' | 'FORA_DE_ESCOPO' }

const SIM = (porque: Extract<MotivoDeAcesso, { alcanca: true }>['porque']): MotivoDeAcesso => ({
	alcanca: true,
	porque,
})
const NAO = (porque: Extract<MotivoDeAcesso, { alcanca: false }>['porque']): MotivoDeAcesso => ({
	alcanca: false,
	porque,
})

/**
 * Quem ainda pode ver este documento, e por quê.
 *
 * Devolve o motivo em vez de um booleano porque a tela B09 precisa da diferença: *"acesso
 * expirou em 01/09 · Pedir ao admin"* é uma tela com saída, e não o mesmo que "você não tem
 * nada a ver com este cliente". Um `boolean` colapsaria as duas num 403 só.
 *
 * O prazo do corretor é uma **data gravada** no encerramento (`acessoDoCorretorAte`), não uma
 * conta feita aqui: se fosse calculado a cada leitura a partir do prazo atual, baixar o prazo na
 * `G05` cortaria na hora o acesso de quem já estava dentro dele. Continua sem rotina de
 * "expiração" — a data ou já passou, ou não.
 */
export function alcanca(
	usuario: AuthenticatedUser,
	contexto: ContextoDoDocumento,
	agora: Date = new Date(),
): MotivoDeAcesso {
	switch (usuario.papel) {
		case Papel.ADMIN_GERAL:
			return SIM('ADMIN')

		/** O de imóveis cuida do estoque. O backlog de infra é explícito. */
		case Papel.ADMIN_IMOVEIS:
			return NAO('FORA_DE_ESCOPO')

		case Papel.CLIENTE:
			return usuario.id === contexto.clienteId ? SIM('PROPRIO') : NAO('FORA_DE_ESCOPO')

		case Papel.CORRESPONDENTE:
			return usuario.id === contexto.correspondenteDaNegociacaoId ? SIM('ATRIBUIDO') : NAO('FORA_DE_ESCOPO')

		case Papel.CORRETOR:
			return doCorretor(usuario, contexto, agora)

		/**
		 * Enumerado e sem `default`, pelo mesmo motivo de `escopoDe` em `EscopoDeClientes`:
		 * papel novo tem que quebrar a compilação aqui. Com `default`, um papel que deveria
		 * enxergar documento estrearia sem enxergar nada — falha difícil de ler como bug.
		 */
		default:
			return papelDesconhecido(usuario.papel)
	}
}

function doCorretor(usuario: AuthenticatedUser, contexto: ContextoDoDocumento, agora: Date): MotivoDeAcesso {
	/** Sem negociação, o documento é do onboarding e quem manda é a carteira. */
	if (contexto.corretorDaNegociacaoId === null) {
		return usuario.id === contexto.corretorDaCarteiraId ? SIM('CARTEIRA') : NAO('FORA_DE_ESCOPO')
	}

	if (usuario.id !== contexto.corretorDaNegociacaoId) return NAO('FORA_DE_ESCOPO')

	if (contexto.acessoDoCorretorAte === null) return SIM('NEGOCIACAO_ABERTA')

	/** Inclusiva, como antes: o último instante do prazo ainda alcança. */
	if (agora.getTime() <= contexto.acessoDoCorretorAte.getTime()) return SIM('DENTRO_DO_PRAZO')

	return contexto.temConcessaoViva ? SIM('CONCESSAO') : NAO('PRAZO_EXPIRADO')
}

function papelDesconhecido(papel: never): never {
	throw new Error(`papel sem regra de acesso a documento: ${papel}`)
}
