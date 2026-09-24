import type { ApplicationErrors } from '@conducao/errors'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { TipoSolicitacao } from '@solicitacao/enums'
import type { SolicitacaoRepository } from '@solicitacao/repositories'

/**
 * A troca e o cancelamento diretos recusam quando há pedido antigo de troca ou cancelamento
 * esperando o admin na mesma negociação. Sem isto, o admin aprova o antigo depois e desfaz a
 * escolha do corretor, ou age sobre a unidade já trocada (`AprovarSolicitacao` move a unidade
 * que a negociação aponta na hora da decisão). O admin zera a fila antiga durante a fase 1; a
 * migração da fase 2 recusa se sobrar alguma.
 *
 * Liberação de acesso não conta: só existe em negociação encerrada, e as ações diretas só agem
 * sobre negociação ativa.
 */
export async function exigirSemPedidoAntigo(
	solicitacoes: SolicitacaoRepository,
	negociacaoId: string,
	tx: Transaction,
): Promise<void> {
	const pendente = await solicitacoes.findPendenteDaNegociacao(negociacaoId, tx)
	if (pendente && pendente.tipo !== TipoSolicitacao.LIBERACAO_DE_ACESSO) {
		throw new BaseError<ApplicationErrors>('PEDIDO_ANTIGO_PENDENTE', {
			solicitacaoId: pendente.id.value,
			tipo: pendente.tipo,
			mensagem: 'há um pedido antigo esperando o admin',
		})
	}
}
