// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { TipoDocumento } from '@documento/enums'
import { documentosNoApp, SituacaoDoDocumentoNoApp } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import type { ApplicationErrors as NegociacaoErrors } from '@negociacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { abertasDoCliente } from './abertasDoCliente'

export const ListarMeusDocumentosInputSchema = z.object({})
export const ListarMeusDocumentosOutputSchema = z.object({
	itens: z.array(
		z.object({
			tipo: z.enum(TipoDocumento),
			situacao: z.enum(SituacaoDoDocumentoNoApp),
			documentoId: z.string().nullable(),
			enviaPeloApp: z.boolean(),
		}),
	),
})

/**
 * Meus documentos (task 31, decisão 1): o que o cliente pode fazer na negociação ativa, pela regra de
 * `documentosNoApp`. Sem o motivo da devolução, sem revisor, sem quem anexou.
 */
@injectable()
export class ListarMeusDocumentos extends Handler<
	typeof ListarMeusDocumentosInputSchema,
	typeof ListarMeusDocumentosOutputSchema
> {
	readonly name = 'listar_meus_documentos'
	readonly auditoria = 'somente-leitura'
	/** Público no sentido de não exigir conta: quem chega aqui traz o token curto do app. */
	override readonly publico = true
	readonly inputSchema = ListarMeusDocumentosInputSchema
	readonly outputSchema = ListarMeusDocumentosOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const clienteId = ctx.clienteId
		// a mesma regra do `/negociacao`: a última não cancelada, também a do imóvel entregue (review da #302)
		const ativa = await this.negociacoes.findUltimaNaoCanceladaDoCliente(clienteId, ctx.tx)
		if (!ativa) throw new BaseError<NegociacaoErrors>('NEGOCIACAO_NAO_ENCONTRADA')
		const cliente = await this.clientes.findById(clienteId, ctx.tx)
		const documentos = await this.documentos.findDoCliente(clienteId, ctx.tx)
		const abertas = await abertasDoCliente(this.documentos, clienteId, documentos, ctx.tx)
		return {
			itens: documentosNoApp({
				renda: cliente?.renda?.tipo ?? null,
				// a certidão da segunda leva sai do estado civil (task 105)
				estadoCivil: cliente?.estadoCivil ?? null,
				documentos,
				negociacaoId: ativa.id.value,
				abertas,
			}),
		}
	}
}
