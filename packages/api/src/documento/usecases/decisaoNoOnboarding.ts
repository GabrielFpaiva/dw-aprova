import type { ClienteRepository } from '@cliente/repositories'
import type { Documento } from '@documento/entities'
import { primeiraLevaDoApp } from '@documento/objects'
import { EstadoJornada } from '@jornada/enums'
import { avaliarPreAprovacao, type DesfechoDaPreAprovacao } from '@jornada/objects'
import {
	type RepositoriosDaReavaliacao,
	reavaliarPreAnalise,
	type TrocaNaTrilha,
	trocaNaTrilha,
} from '@pre-analise/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export interface RepositoriosDaDecisao extends RepositoriosDaReavaliacao {
	clientes: ClienteRepository
}

/** O desfecho da pré-aprovação que a decisão deu, e para quem vai o aviso dele (depois do commit). */
export interface DecididoNoOnboarding {
	desfecho: DesfechoDaPreAprovacao | null
	email: string | null
	/** Quem tinha e quem ficou com o acesso da pré-análise (E-12): vai aos `dados` da auditoria. Só no onboarding. */
	preAnalise?: TrocaNaTrilha
}

/**
 * O que a aprovação e a devolução do correspondente fazem depois de gravar o documento do onboarding (task 106.5,
 * E-8), dentro da transação delas e antes do `auditar`:
 *
 * 1. com a jornada em EM_ANALISE, decide a pré-aprovação como a conferência do corretor (`avaliarPreAprovacao`, a
 *    mesma regra de `revisarNaPreAprovacao`): aprovado conta como conferido, e o devolvido devolve a leva. Fora de
 *    EM_ANALISE, a jornada fica como está;
 * 2. reavalia a pré-análise (`reavaliarPreAnalise`, E-4): a decisão do último documento aguardando a encerra.
 *
 * Travas na ordem do caminho do corretor e da E-9: o documento (já travado por quem chama), o cliente sem chave, a
 * jornada, e a pré-análise por último. O cliente é lido depois da trava dele: a renda que decide a leva é a de agora, e
 * a troca de renda do corretor (`DeclararRenda`) que já segurava o cliente chega aqui (#297). Documento de negociação
 * não passa por aqui: a pré-aprovação e a pré-análise são do onboarding.
 */
export async function depoisDaDecisaoNoOnboarding(
	repos: RepositoriosDaDecisao,
	documento: Documento,
	tx: Transaction,
): Promise<DecididoNoOnboarding> {
	if (documento.negociacaoId !== null) return { desfecho: null, email: null }
	const clienteId = documento.clienteId.value
	await repos.clientes.travarSemChave(clienteId, tx)
	const cliente = await repos.clientes.findById(clienteId, tx)

	const jornada = await repos.jornadas.findByClienteIdForUpdate(clienteId, tx)
	let desfecho: DesfechoDaPreAprovacao | null = null
	// lido antes de decidir: a decisão pode tirar a jornada de EM_ANALISE, e a pré-análise que ainda não existe (E-13)
	// nasce pelo estado em que o cliente estava quando a decisão chegou
	const jornadaEstavaEmAnalise = jornada?.estado === EstadoJornada.EM_ANALISE
	if (jornada && jornadaEstavaEmAnalise) {
		const leva = primeiraLevaDoApp(
			await repos.documentos.findDoCliente(clienteId, tx),
			cliente?.renda?.tipo ?? null,
		)
		desfecho = avaliarPreAprovacao(jornada, leva)
		if (desfecho) await repos.jornadas.save(jornada, tx)
	}

	const troca = await reavaliarPreAnalise(repos, clienteId, tx, new Date(), { jornadaEstavaEmAnalise })
	return { desfecho, email: cliente?.email ?? null, preAnalise: trocaNaTrilha(troca) }
}
