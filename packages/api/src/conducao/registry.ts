import type { InstanceRegistry } from '@shared/types/Registry'
import { AvisosDeDesistencia, DrizzleAvisosDeDesistencia } from './repositories'
import {
	AvisarDesistencia,
	CancelarNegociacao,
	ForcarEtapa,
	ManterVenda,
	SinalizarDocumentacaoAnexada,
	TrocarUnidade,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AvisarDesistencia, instance: AvisarDesistencia },
	{ token: CancelarNegociacao, instance: CancelarNegociacao },
	{ token: ForcarEtapa, instance: ForcarEtapa },
	{ token: ManterVenda, instance: ManterVenda },
	/**
	 * A leitura do aviso pendente (task 35) é da trilha, que é o Postgres em todo modo: os testes de usecase
	 * já gravam o evento lá pela transação do `auditar`.
	 */
	{ token: AvisosDeDesistencia, instance: DrizzleAvisosDeDesistencia },
	{ token: SinalizarDocumentacaoAnexada, instance: SinalizarDocumentacaoAnexada },
	{ token: TrocarUnidade, instance: TrocarUnidade },
]

/**
 * Os usecases e a leitura do aviso de desistência pendente (task 35); `conducao` não tem agregado
 * próprio. Negociação, estoque, financiamento,
 * solicitação, documento e equipe vêm dos registries de origem — no teste, passando todos ao
 * `TestBed`; em produção, pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: usecases,
	integration: usecases,
	real: usecases,
}
