import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { ApplicationErrors } from '../errors'
import type { ProcessoCaixaRepository } from '../repositories'

/**
 * A troca não passa por cima de um financiamento de pé.
 *
 * A troca é permitida em `FINANCIAMENTO_EM_ANDAMENTO`, e a etapa sozinha não diz se existe
 * processo aberto: depois de uma recusa da Caixa a negociação continua ali, e a troca é
 * justamente a saída prevista. O que não pode é trocar com o processo vivo — o protocolo, a
 * simulação e o contrato emitido são do imóvel antigo, e a assinatura bancária reservaria o
 * novo como se o contrato fosse dele.
 *
 * Mora em `financiamento` desde a fase 1A: a pergunta é sobre o processo, e quem pergunta são
 * `conducao` (troca direta) e `solicitacao` (aprovação de pedido antigo).
 */
export async function exigirSemFinanciamentoVivo(
	processos: ProcessoCaixaRepository,
	negociacaoId: string,
	tx: Transaction,
): Promise<void> {
	if (await processos.findVivoDaNegociacao(negociacaoId, tx)) {
		throw new BaseError<ApplicationErrors>('TROCA_COM_FINANCIAMENTO_VIVO', { negociacaoId })
	}
}
