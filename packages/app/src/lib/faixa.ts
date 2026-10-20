import { EstadoJornada } from '../../../api/src/jornada/enums/EstadoJornada'
import { TelaId } from '../../../api/src/jornada/enums/TelaId'

/** A faixa do 13 (o `Faixa` de `api/tipos.ts` é outra coisa: a de quartos e metragem da vitrine). */
export type FaixaDoExplorar = 'IDENTIDADE_EM_BREVE' | 'CONFIRME_A_IDENTIDADE' | 'EM_ANALISE' | 'RECUSADA'

export const TEXTO_DA_FAIXA: Record<FaixaDoExplorar, string> = {
	IDENTIDADE_EM_BREVE: 'Em breve você confirma sua identidade por aqui. Enquanto isso, veja os imóveis.',
	CONFIRME_A_IDENTIDADE: 'Confirme sua identidade para continuar.',
	EM_ANALISE: 'Estamos analisando seus documentos. A gente avisa por e-mail quando sair.',
	RECUSADA: 'Por enquanto não conseguimos concluir a sua pré-aprovação. Sua corretora vai falar com você.',
}

const ESPERAM_IDENTIDADE = new Set<string>([
	EstadoJornada.PODE_CONTINUAR,
	EstadoJornada.DOCUMENTO_ENVIADO,
	EstadoJornada.FACE_FALHOU,
])

/**
 * A faixa do explorar sai do `estado` do `GET /jornada` (task 85; frente 4). Para quem espera a identidade:
 * - sem a Didit, a API manda o explorar no lugar da 04A (`telaNoApp`): "Em breve";
 * - com ela, a tela é a 04A (ou a 04H), e o explorar só abre pela seta delas: a faixa chama de volta à identidade
 *   (ruling do coordenador de 20/10).
 */
export function faixaDoExplorar(j: { estado: string; telaAtual: string }): FaixaDoExplorar | null {
	if (ESPERAM_IDENTIDADE.has(j.estado))
		return j.telaAtual === TelaId.EXPLORAR ? 'IDENTIDADE_EM_BREVE' : 'CONFIRME_A_IDENTIDADE'
	if (j.estado === EstadoJornada.EM_ANALISE) return 'EM_ANALISE'
	if (j.estado === EstadoJornada.RECUSADA) return 'RECUSADA'
	return null
}
