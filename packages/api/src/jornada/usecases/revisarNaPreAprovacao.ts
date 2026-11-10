import { alcanca, escopoDe } from '@cliente/objects'
import type { ClienteRepository } from '@cliente/repositories'
import type { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento } from '@documento/enums'
import type { ApplicationErrors as ErrosDoDocumento } from '@documento/errors'
import { primeiraLevaDoApp } from '@documento/objects'
import { EstadoJornada } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
import { avaliarPreAprovacao, type DesfechoDaPreAprovacao } from '@jornada/objects'
import {
	type RepositoriosDaReavaliacao,
	reavaliarPreAnalise,
	type TrocaNaTrilha,
	trocaNaTrilha,
} from '@pre-analise/objects'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { z } from 'zod'
import { DESFECHOS_DA_PRE_APROVACAO } from '../objects/desfechoDaPreAprovacao'

export const RevisaoDaPreAprovacaoOutputSchema = z.object({
	situacao: z.enum(SituacaoDocumento),
	/** Conferido pelo corretor: conta para a pré-aprovação, e o documento segue esperando o correspondente. */
	conferido: z.boolean(),
	desfecho: z.enum(DESFECHOS_DA_PRE_APROVACAO).nullable(),
})

export interface Revisado {
	documento: Documento
	desfecho: DesfechoDaPreAprovacao | null
	email: string | null
	/** Quem tinha e quem ficou com o acesso da pré-análise (task 106.5, E-12): vai aos `dados` da auditoria. */
	preAnalise: TrocaNaTrilha
}

/**
 * O miolo da revisão da pré-aprovação (R1): o documento do app, sem negociação, de um cliente da carteira, com a
 * jornada em análise e dentro do conjunto vigente. Fora do alcance responde como não existe. Travas na ordem das
 * outras escritas do cliente (J2): o documento, o cliente (sem chave: a FK do documento toma KEY SHARE nele) e a
 * jornada. O cliente é lido depois da trava dele: a renda que decide a leva é a de agora, e a troca de renda que já
 * segurava o cliente chega aqui (#297).
 *
 * Depois da revisão, reavalia a pré-análise do correspondente (task 106.5, E-4), por último na ordem das travas
 * (E-9: documento → cliente → jornada → `pre_analise`; `usuario` só na reabertura com escolha, antes da
 * `pre_analise`). Conferir não é aprovar: o documento conferido segue aguardando o correspondente, e a pré-análise
 * segue aberta (C-E4). Sem linha, a reavaliação a cria (o cliente em análise de antes do deploy, E-13).
 */
export async function revisarNaPreAprovacao(
	repos: RepositoriosDaReavaliacao & { clientes: ClienteRepository },
	documentoId: string,
	usuario: AuthenticatedUser,
	revisar: (documento: Documento) => void,
	tx: Transaction,
): Promise<Revisado> {
	const documento = await repos.documentos.findByIdForUpdate(documentoId, tx)
	if (!documento || documento.negociacaoId !== null || documento.origem !== OrigemDocumento.APP)
		throw new BaseError<ErrosDoDocumento>('DOCUMENTO_NAO_ENCONTRADO')
	await repos.clientes.travarSemChave(documento.clienteId.value, tx)
	const cliente = await repos.clientes.findById(documento.clienteId.value, tx)
	if (!cliente || !alcanca(escopoDe(usuario), cliente.corretorId?.value ?? null))
		throw new BaseError<ErrosDoDocumento>('DOCUMENTO_NAO_ENCONTRADO')

	const jornada = await repos.jornadas.findByClienteIdForUpdate(cliente.id.value, tx)
	if (!jornada || jornada.estado !== EstadoJornada.EM_ANALISE)
		throw new BaseError<ApplicationErrors>('PRE_APROVACAO_NAO_ESTA_EM_ANALISE')
	const renda = cliente.renda?.tipo ?? null
	const antes = primeiraLevaDoApp(await repos.documentos.findDoCliente(cliente.id.value, tx), renda)
	if (!antes.vigentes.some(d => d.id.value === documento.id.value))
		throw new BaseError<ApplicationErrors>('DOCUMENTO_FORA_DA_PRE_APROVACAO')

	revisar(documento)
	await repos.documentos.save(documento, tx)
	const depois = primeiraLevaDoApp(await repos.documentos.findDoCliente(cliente.id.value, tx), renda)
	const desfecho = avaliarPreAprovacao(jornada, depois)
	if (desfecho) await repos.jornadas.save(jornada, tx)
	// a jornada estava em EM_ANALISE antes da revisão (conferido acima): o dado velho sem linha nasce mesmo quando esta
	// revisão fecha a leva e tira a jornada de EM_ANALISE (E-13)
	const troca = await reavaliarPreAnalise(repos, cliente.id.value, tx, new Date(), {
		jornadaEstavaEmAnalise: true,
	})
	return { documento, desfecho, email: cliente.email, preAnalise: trocaNaTrilha(troca) }
}
