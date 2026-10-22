import type { ClienteRepository } from '@cliente/repositories'
import { MAXIMO_DA_DESCRICAO, MAXIMO_DO_NOME } from '@documento/entities'
import type { ApplicationErrors } from '@documento/errors'
import { alcancaParaAnexar, type ContextoDoDocumento } from '@documento/objects'
import type { Negociacao } from '@negociacao/entities'
import type { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { z } from 'zod'

/** O nome e a descrição da vaga, como a tela os manda: sem espaços nas pontas e no tamanho do `CHECK`. */
export const NomeDaVagaSchema = z.string().trim().min(1).max(MAXIMO_DO_NOME)
export const DescricaoDaVagaSchema = z.string().trim().min(1).max(MAXIMO_DA_DESCRICAO)

/**
 * A negociação onde a vaga personalizada nasce ou é preenchida (task 89), travada e no alcance de quem
 * pede: a mesma pergunta do `IniciarAnexo` (`alcancaParaAnexar`), e mais uma — só a negociação **viva**
 * (sem `acessoCorretorAte`, que a `Negociacao` grava no encerramento). O pedido de documento é para a
 * venda que anda; a encerrada não ganha vaga nova nem anexo nela.
 *
 * Fora disso, `DOCUMENTO_NAO_ENCONTRADO`, como no anexo comum: responder "não autorizado" confirmaria a
 * um estranho que a negociação existe.
 */
export async function negociacaoParaVaga(
	negociacoes: NegociacaoRepository,
	clientes: ClienteRepository,
	negociacaoId: string,
	usuario: AuthenticatedUser,
	transaction: Transaction,
): Promise<Negociacao> {
	const negociacao = await negociacoes.findByIdTravada(negociacaoId, transaction)
	const naoEncontrado = () => new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', { negociacaoId })
	if (!negociacao || negociacao.acessoCorretorAte !== null) throw naoEncontrado()

	const cliente = await clientes.findById(negociacao.clienteId.value, transaction)
	const contexto: ContextoDoDocumento = {
		clienteId: negociacao.clienteId.value,
		acessoDoCorretorAte: negociacao.acessoCorretorAte,
		corretorDaNegociacaoId: negociacao.corretorId.value,
		correspondenteDaNegociacaoId: negociacao.correspondenteId?.value ?? null,
		corretorDaCarteiraId: cliente?.corretorId?.value ?? null,
		corretorDoClienteId: null,
		correspondenteDoClienteId: null,
		// a vaga é sempre de negociação: a pré-análise só alcança o onboarding (task 106.5)
		correspondenteDaPreAnaliseId: null,
		temConcessaoViva: false,
	}
	if (!alcancaParaAnexar(usuario, contexto)) throw naoEncontrado()
	return negociacao
}
