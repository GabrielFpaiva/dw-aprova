import { alcanca, escopoDe } from '@cliente/objects'
import type { ClienteRepository } from '@cliente/repositories'
import type { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento } from '@documento/enums'
import type { ApplicationErrors as ErrosDoDocumento } from '@documento/errors'
import { primeiraLevaDoApp } from '@documento/objects'
import type { DocumentoRepository } from '@documento/repositories'
import { EstadoJornada } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
import { avaliarPreAprovacao, type DesfechoDaPreAprovacao } from '@jornada/objects'
import type { JornadaRepository } from '@jornada/repositories'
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
}

/**
 * O miolo da revisão da pré-aprovação (R1): o documento do app, sem negociação, de um cliente da carteira, com a
 * jornada em análise e dentro do conjunto vigente. Fora do alcance responde como não existe. Travas na ordem das
 * outras escritas do cliente (J2): o documento, o cliente (sem chave: a FK do documento toma KEY SHARE nele) e a
 * jornada.
 */
export async function revisarNaPreAprovacao(
	repos: { documentos: DocumentoRepository; clientes: ClienteRepository; jornadas: JornadaRepository },
	documentoId: string,
	usuario: AuthenticatedUser,
	revisar: (documento: Documento) => void,
	tx: Transaction,
): Promise<Revisado> {
	const documento = await repos.documentos.findByIdForUpdate(documentoId, tx)
	const cliente = documento ? await repos.clientes.findById(documento.clienteId.value, tx) : null
	if (
		!documento ||
		!cliente ||
		documento.negociacaoId !== null ||
		documento.origem !== OrigemDocumento.APP ||
		!alcanca(escopoDe(usuario), cliente.corretorId?.value ?? null)
	)
		throw new BaseError<ErrosDoDocumento>('DOCUMENTO_NAO_ENCONTRADO')
	await repos.clientes.travarSemChave(cliente.id.value, tx)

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
	return { documento, desfecho, email: cliente.email }
}
