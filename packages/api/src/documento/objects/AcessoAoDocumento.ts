import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'

/**
 * Trinta dias depois que a negociação é concluída ou cancelada, como a tela B09 promete e
 * como o `docs/dw-hub-infra-backlog.md` registra na decisão de 03/09/2026.
 *
 * Mudar este número muda o que o produto prometeu ao titular dos dados. Não é constante de
 * conveniência.
 */
export const DIAS_DE_ACESSO_APOS_ENCERRAMENTO = 30

/** Exportada para `AprovarSolicitacao` calcular `expiraEm` da concessão com a mesma unidade. */
export const MS_POR_DIA = 24 * 60 * 60 * 1000

export interface ContextoDoDocumento {
	clienteId: string
	/** Nulo quando a negociação está aberta, ou quando o documento não tem negociação. */
	negociacaoEncerradaEm: Date | null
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
 * **Nada disto é persistido.** A regra dos 30 dias é calculada da `negociacao.encerradaEm`
 * a cada leitura, e é por isso que a rotina diária de "expiração de acesso a documento" do
 * backlog de infra não precisa existir: o prazo ou já passou, ou não.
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

	if (contexto.negociacaoEncerradaEm === null) return SIM('NEGOCIACAO_ABERTA')

	const diasDesdeOEncerramento = (agora.getTime() - contexto.negociacaoEncerradaEm.getTime()) / MS_POR_DIA
	if (diasDesdeOEncerramento <= DIAS_DE_ACESSO_APOS_ENCERRAMENTO) return SIM('DENTRO_DO_PRAZO')

	return contexto.temConcessaoViva ? SIM('CONCESSAO') : NAO('PRAZO_EXPIRADO')
}

function papelDesconhecido(papel: never): never {
	throw new Error(`papel sem regra de acesso a documento: ${papel}`)
}
