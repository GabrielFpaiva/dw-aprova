import type { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento } from '@documento/enums'
import type { DocumentoRepository } from '@documento/repositories'
import type { ProcessoCaixaRepository } from '@financiamento/repositories'
import { EstadoJornada } from '@jornada/enums'
import type { JornadaRepository } from '@jornada/repositories'
import type { NegociacaoRepository } from '@negociacao/repositories'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { FatosDaPreAnalise } from './preAnaliseAberta'

export interface RepositoriosDosFatos {
	documentos: DocumentoRepository
	negociacoes: NegociacaoRepository
	processosCaixa: ProcessoCaixaRepository
	jornadas: JornadaRepository
}

/**
 * Documento do onboarding: o que o cliente mandou pelo app, sem negociação — o mesmo recorte da
 * `primeiraLevaDoApp`. Aqui sem a régua da leva (`exigencias`, que pede a renda): o que importa é haver um documento
 * desses esperando o correspondente, e o documento a mais que a leva não conta também espera.
 */
const doOnboardingAguardando = (d: Documento) =>
	d.negociacaoId === null &&
	d.origem === OrigemDocumento.APP &&
	d.situacao === SituacaoDocumento.AGUARDANDO_REVISAO

/**
 * O único leitor dos fatos da pré-análise (E-4). Leituras sem trava: quem chama já travou o que a ação dele decide
 * (cliente, jornada, documento), e a `pre_analise` é travada depois, por `reavaliarPreAnalise` (E-9). Ela lê os fatos
 * duas vezes: antes da trava, para decidir se escolhe alguém, e de novo depois da trava, para decidir o que grava (uma
 * escrita em outro agregado pode ter commitado no meio).
 *
 * - negociação: a ativa (`findAtivaDoCliente`); sem correspondente ela não tira a pré-análise.
 * - processo: `findAtivoDoCliente` devolve também o encerrado (para o app ver o desfecho); aberto é o vivo.
 * - jornada: sem jornada não é recusa nem análise.
 */
export async function fatosDaPreAnalise(
	repos: RepositoriosDosFatos,
	clienteId: string,
	tx: Transaction,
): Promise<FatosDaPreAnalise> {
	const documentos = await repos.documentos.findDoCliente(clienteId, tx)
	const negociacao = await repos.negociacoes.findAtivaDoCliente(clienteId, tx)
	const processo = await repos.processosCaixa.findAtivoDoCliente(clienteId, tx)
	const jornada = await repos.jornadas.findByClienteId(clienteId, tx)
	return {
		documentoAguardando: documentos.some(doOnboardingAguardando),
		negociacaoComCorrespondente: negociacao?.correspondenteId != null,
		processoAberto: processo?.estaVivo === true,
		jornadaRecusada: jornada?.estado === EstadoJornada.RECUSADA,
		jornadaEmAnalise: jornada?.estado === EstadoJornada.EM_ANALISE,
	}
}
