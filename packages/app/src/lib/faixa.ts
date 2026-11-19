import { EstadoJornada } from '../../../api/src/jornada/enums/EstadoJornada'
import { TelaId } from '../../../api/src/jornada/enums/TelaId'

/** A faixa do 13 (o `Faixa` de `api/tipos.ts` é outra coisa: a de quartos e metragem da vitrine). */
export type FaixaDoExplorar =
	| 'IDENTIDADE_EM_BREVE'
	| 'CONFIRME_A_IDENTIDADE'
	| 'CONTINUE_A_PREAPROVACAO'
	| 'EM_ANALISE'
	| 'RECUSADA'
	| 'COMPLETE_OS_DADOS'

export const TEXTO_DA_FAIXA: Record<FaixaDoExplorar, string> = {
	COMPLETE_OS_DADOS: 'Complete seus dados',
	IDENTIDADE_EM_BREVE: 'Em breve você confirma sua identidade por aqui. Enquanto isso, veja os imóveis.',
	CONFIRME_A_IDENTIDADE: 'Confirme sua identidade para continuar.',
	CONTINUE_A_PREAPROVACAO: 'Continue sua pré-aprovação.',
	EM_ANALISE: 'Estamos analisando seus documentos. A gente avisa por e-mail quando sair.',
	RECUSADA: 'Por enquanto não conseguimos concluir a sua pré-aprovação. Sua corretora vai falar com você.',
}

/** A pré-aprovação começada e não mandada (o devolvido volta a `DOCUMENTOS_PENDENTES`). */
const NA_PREAPROVACAO = new Set<string>([
	EstadoJornada.IDENTIDADE_CONFIRMADA,
	EstadoJornada.TIPO_RENDA_ESCOLHIDO,
	EstadoJornada.DOCUMENTOS_PENDENTES,
])

const ESPERAM_IDENTIDADE = new Set<string>([
	EstadoJornada.PODE_CONTINUAR,
	EstadoJornada.DOCUMENTO_ENVIADO,
	EstadoJornada.FACE_FALHOU,
])

/**
 * A faixa do explorar sai do `estado` do `GET /jornada` (task 85; frente 4). Para quem espera a identidade:
 * - com a identidade desligada, a API manda o explorar no lugar da 04A (`telaNoApp`): "Em breve";
 * - ligada, a tela é a 04A (ou a 04H), e o explorar só abre pela seta delas: a faixa chama de volta à identidade
 *   (ruling do coordenador de 20/10).
 */
export function faixaDoExplorar(j: { estado: string; telaAtual: string }): FaixaDoExplorar | null {
	// antes de tudo: sem nome ou WhatsApp a tela é a do contato em qualquer estado (task 119, D-2), e a faixa chama a ela
	if (j.telaAtual === TelaId.DADOS_DE_CONTATO) return 'COMPLETE_OS_DADOS'
	if (ESPERAM_IDENTIDADE.has(j.estado))
		return j.telaAtual === TelaId.EXPLORAR ? 'IDENTIDADE_EM_BREVE' : 'CONFIRME_A_IDENTIDADE'
	// a seta da 05A leva aos imóveis: a faixa traz de volta ao passo de agora (o Gabriel, 20/10, `t29Pre`)
	if (NA_PREAPROVACAO.has(j.estado)) return 'CONTINUE_A_PREAPROVACAO'
	if (j.estado === EstadoJornada.EM_ANALISE) return 'EM_ANALISE'
	if (j.estado === EstadoJornada.RECUSADA) return 'RECUSADA'
	return null
}
