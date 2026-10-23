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
	/** Gerente da carteira do cliente hoje. É o que rege o documento sem negociação. */
	corretorDaCarteiraId: string | null
	/**
	 * O corretor da negociação **ativa** do cliente. Só é lido para documento sem negociação
	 * (onboarding): com negociação ativa, o documento do onboarding é dele — um dono só, o mesmo que
	 * recebe o aviso da correção e a tem na fila. Nulo quando o documento tem negociação ou quando o
	 * cliente não tem negociação ativa; aí vale a carteira.
	 */
	corretorDoClienteId: string | null
	/**
	 * O correspondente da negociação **ativa** do cliente. Só é lido para documento sem negociação
	 * (onboarding), e vale o mesmo recorte de `EscopoDeClientes` (`ATRIBUIDOS`): o correspondente
	 * alcança o cliente pelas negociações ativas atribuídas a ele. Nulo quando o documento tem
	 * negociação, quando o cliente não tem negociação ativa ou quando ela ainda está sem correspondente.
	 */
	correspondenteDoClienteId: string | null
	/**
	 * O correspondente da pré-análise **aberta** do cliente (task 106.5, E-1). Só é lido para documento sem negociação
	 * (onboarding). Nulo quando o documento tem negociação, quando o cliente não tem pré-análise, quando ela está
	 * encerrada ou quando está órfã (sem correspondente).
	 */
	correspondenteDaPreAnaliseId: string | null
	temConcessaoViva: boolean
}

export type MotivoDeAcesso =
	| {
			alcanca: true
			porque:
				| 'GERENTE'
				| 'NEGOCIACAO_ABERTA'
				| 'DENTRO_DO_PRAZO'
				| 'CONCESSAO'
				| 'CARTEIRA'
				| 'ATRIBUIDO'
				| 'PRE_ANALISE'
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
 * Quem pode anexar à negociação. Anexar é escrita: o Gerente lê todo cliente (decisão 11), mas só anexa em
 * negociação viva. A encerrada é a que tem `acessoDoCorretorAte`: a `Negociacao` grava os dois juntos e
 * recusa um sem o outro. Os outros papéis anexam onde alcançam, com o prazo do corretor inclusive.
 */
export function alcancaParaAnexar(
	usuario: AuthenticatedUser,
	contexto: ContextoDoDocumento,
	agora: Date = new Date(),
): boolean {
	if (usuario.papel === Papel.GERENTE) return contexto.acessoDoCorretorAte === null
	return alcanca(usuario, contexto, agora).alcanca
}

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
		/** O Gerente vê todos os clientes, só leitura (decisão 11); o download dele segue auditado. */
		case Papel.GERENTE:
			return SIM('GERENTE')

		case Papel.CLIENTE:
			return usuario.id === contexto.clienteId ? SIM('PROPRIO') : NAO('FORA_DE_ESCOPO')

		case Papel.CORRESPONDENTE:
			return doCorrespondente(usuario, contexto)

		case Papel.CORRETOR:
			return doCorretor(usuario, contexto, agora)

		/** O financeiro registra nota e pagamento; documento do cliente não é dele (task 68). */
		case Papel.FINANCEIRO:
			return NAO('FORA_DE_ESCOPO')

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
	/**
	 * Sem negociação, o documento é do onboarding. Com negociação ativa, é do corretor dela — um dono
	 * só, o mesmo do aviso e da fila de correções. Sem negociação ativa, quem manda é a carteira:
	 * na prática só leitura, porque anexar exige negociação.
	 */
	if (contexto.corretorDaNegociacaoId === null) {
		if (contexto.corretorDoClienteId !== null) {
			return usuario.id === contexto.corretorDoClienteId ? SIM('NEGOCIACAO_ABERTA') : NAO('FORA_DE_ESCOPO')
		}
		return usuario.id === contexto.corretorDaCarteiraId ? SIM('CARTEIRA') : NAO('FORA_DE_ESCOPO')
	}

	if (usuario.id !== contexto.corretorDaNegociacaoId) return NAO('FORA_DE_ESCOPO')

	if (contexto.acessoDoCorretorAte === null) return SIM('NEGOCIACAO_ABERTA')

	/** Inclusiva, como antes: o último instante do prazo ainda alcança. */
	if (agora.getTime() <= contexto.acessoDoCorretorAte.getTime()) return SIM('DENTRO_DO_PRAZO')

	return contexto.temConcessaoViva ? SIM('CONCESSAO') : NAO('PRAZO_EXPIRADO')
}

function doCorrespondente(usuario: AuthenticatedUser, contexto: ContextoDoDocumento): MotivoDeAcesso {
	/**
	 * Sem negociação, o documento é do onboarding: revisa quem está com a negociação ativa do
	 * cliente. Antes de existir correspondente, ele espera — é a sinalização "documentação
	 * anexada" (fase 1D) que entrega a leva. Ou quem está com a pré-análise aberta do cliente (task 106.5): ela dá
	 * alcance só aos documentos do onboarding, nunca aos de negociação.
	 */
	if (contexto.corretorDaNegociacaoId === null) {
		if (usuario.id === contexto.correspondenteDoClienteId) return SIM('ATRIBUIDO')
		return usuario.id === contexto.correspondenteDaPreAnaliseId ? SIM('PRE_ANALISE') : NAO('FORA_DE_ESCOPO')
	}

	return usuario.id === contexto.correspondenteDaNegociacaoId ? SIM('ATRIBUIDO') : NAO('FORA_DE_ESCOPO')
}

function papelDesconhecido(papel: never): never {
	throw new Error(`papel sem regra de acesso a documento: ${papel}`)
}
