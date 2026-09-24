import { EtapaNegociacao } from '@negociacao/enums'
import type { ApplicationErrors } from '@negociacao/errors'
import { BaseError } from '@shared/types/BaseError'

/**
 * Depois de `CONTRATO_ASSINADO`, o contrato é de um imóvel específico: trocar deixa de ser
 * "mudar de ideia antes de assinar" e vira, na prática, cancelar um contrato e abrir outra
 * negociação — decisão do Gabriel, 11/09.
 */
const ETAPAS_QUE_ADMITEM_TROCA: ReadonlySet<EtapaNegociacao> = new Set([
	EtapaNegociacao.INICIADA,
	EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
])

/**
 * A etapa em que a negociação ainda pode trocar de unidade.
 *
 * Mora em `negociacao` desde a fase 1A da spec `2026-09-23-hub-sem-admin-design.md`. Quem cobra
 * é a troca direta do corretor (`conducao/usecases/TrocarUnidade`) e, até a fase 2, a aprovação
 * de um pedido antigo (`AprovarSolicitacao`), que cobra de novo porque a etapa pode ter avançado
 * desde o pedido. Em `solicitacao` ela obrigaria `conducao` a importar um usecase de outro
 * módulo só para pegar a regra.
 */
export function exigirEtapaQueAdmiteTroca(etapa: EtapaNegociacao): void {
	if (!ETAPAS_QUE_ADMITEM_TROCA.has(etapa)) {
		throw new BaseError<ApplicationErrors>('ETAPA_NAO_ADMITE_TROCA', { etapa })
	}
}
