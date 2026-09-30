import { EtapaFinanceiro } from '@financeiro/enums'

/**
 * O financeiro ainda tem etapa a registrar? Não quando já encerrou, nem quando a negociação foi
 * cancelada depois da conformidade (`carregarFinanceiro` recusa com `NEGOCIACAO_ENCERRADA`). É a regra
 * que as leituras do Hub (task 69) usam para oferecer o registro: a fila deixa a cancelada de fora, e
 * a A06 só oferece a ação quando ela passa.
 */
export function financeiroAnda(etapa: string, etapaDaNegociacao: string): boolean {
	return etapa !== EtapaFinanceiro.ENCERRADO && etapaDaNegociacao !== 'CANCELADA'
}
