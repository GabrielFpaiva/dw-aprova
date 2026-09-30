import type { Financeiro } from '@financeiro/entities'
import type { ApplicationErrors } from '@financeiro/errors'
import { alcancaFinanceiro } from '@financeiro/objects'
import type { FinanceiroRepository } from '@financeiro/repositories'
import type { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import type { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * O financeiro da negociação, com ela, filtrado pelo alcance de quem pediu. Fora do alcance, sem
 * negociação ou sem financeiro, é o mesmo `FINANCEIRO_NAO_ENCONTRADO`: 403 confirmaria que aquela
 * negociação existe para quem não a enxerga.
 *
 * `paraRegistrar` trava a negociação e depois o financeiro, e recusa a negociação cancelada: o segundo
 * clique espera o primeiro e vê a etapa já avançada, e o cancelamento simultâneo termina antes.
 *
 * Sem deadlock com quem trava o processo: o `CancelarNegociacao` trava o processo e depois a
 * negociação, e o `RegistrarRetorno` trava o processo e depois insere o financeiro, cuja FK toma
 * KEY SHARE na negociação — os dois na ordem processo → negociação. Os usecases do financeiro travam
 * negociação → financeiro e nunca o processo, e o cancelamento não toca o financeiro; nenhum ciclo
 * fecha.
 */
export async function carregarFinanceiro(
	deps: { negociacoes: NegociacaoRepository; financeiros: FinanceiroRepository },
	negociacaoId: string,
	usuario: AuthenticatedUser,
	opcoes: { tx?: Transaction; paraRegistrar?: boolean } = {},
): Promise<{ negociacao: Negociacao; financeiro: Financeiro }> {
	const { tx, paraRegistrar = false } = opcoes
	const naoEncontrado = () => new BaseError<ApplicationErrors>('FINANCEIRO_NAO_ENCONTRADO', { negociacaoId })

	const negociacao =
		paraRegistrar && tx
			? await deps.negociacoes.findByIdTravada(negociacaoId, tx)
			: await deps.negociacoes.findById(negociacaoId, tx)
	if (!negociacao || !alcancaFinanceiro(usuario, negociacao)) throw naoEncontrado()

	const financeiro =
		paraRegistrar && tx
			? await deps.financeiros.daNegociacaoTravado(negociacaoId, tx)
			: await deps.financeiros.daNegociacao(negociacaoId, tx)
	if (!financeiro) throw naoEncontrado()

	if (paraRegistrar && negociacao.etapa === EtapaNegociacao.CANCELADA) {
		throw new BaseError<ApplicationErrors>('NEGOCIACAO_ENCERRADA', { etapa: negociacao.etapa })
	}
	return { negociacao, financeiro }
}
