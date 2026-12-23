import { ultimaAcaoEntre } from '@shared/auditoria'
import type { Transaction } from '@shared/types/UnitOfWork'
import { EtapaProcesso } from '../enums'

/** As voltas da gerente que deixam a simulação de antes para trás: à simulação ou antes dela. */
const VOLTAS_QUE_PEDEM_SIMULACAO_NOVA = [
	EtapaProcesso.DOCUMENTOS_RECEBIDOS,
	EtapaProcesso.ANALISE_CREDITO,
	EtapaProcesso.SIMULACAO,
] as const

/**
 * A simulação vigente ficou para trás e o aceite espera uma nova: depois dela veio o "Refazer simulação" (task 87) ou o
 * "Voltar para…" da gerente até a simulação ou antes (revisão da #441). O `RegistrarAceiteDaSimulacao` recusa com
 * `SIMULACAO_NAO_REFEITA`, e a C02 da gerente não oferece o aceite (segunda revisão da #441): é a mesma conta.
 */
export async function simulacaoPedeNova(processoId: string, tx: Transaction): Promise<boolean> {
	const ultima = await ultimaAcaoEntre(
		['refazer_simulacao', 'registrar_simulacao'],
		'processo_caixa',
		processoId,
		tx,
		VOLTAS_QUE_PEDEM_SIMULACAO_NOVA,
	)
	return ultima === 'refazer_simulacao' || ultima === 'forcar_etapa'
}
