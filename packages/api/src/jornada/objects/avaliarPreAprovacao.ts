import type { PrimeiraLevaDoApp } from '@documento/objects'
import type { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import type { DesfechoDaPreAprovacao } from './desfechoDaPreAprovacao'

/**
 * A pré-aprovação sai da revisão da primeira leva pelo corretor (task 29, frente 4, decisão 3), e só quando nenhum
 * documento do conjunto espera a conferência dele: o corretor revisa tudo antes de a jornada mudar. Identidade
 * devolvida refaz a identidade (R4); outro devolvido volta para os documentos; tudo conferido libera a conta. Conferir
 * não é aprovar (o Gabriel, sobre a #297): o documento segue esperando o correspondente.
 */
export function avaliarPreAprovacao(
	jornada: Jornada,
	leva: PrimeiraLevaDoApp,
): DesfechoDaPreAprovacao | null {
	if (jornada.estado !== EstadoJornada.EM_ANALISE || leva.aguardandoConferencia) return null
	if (leva.identidadeDevolvida) {
		jornada.identidadeDevolvida(leva.rendaDevolvida)
		return 'IDENTIDADE_DEVOLVIDA'
	}
	if (leva.devolvidos.length > 0) {
		jornada.preAprovacaoPendente(leva.rendaDevolvida)
		return 'PENDENTE'
	}
	if (leva.todosConferidos) {
		jornada.preAprovacaoAprovada()
		return 'APROVADA'
	}
	return null
}
