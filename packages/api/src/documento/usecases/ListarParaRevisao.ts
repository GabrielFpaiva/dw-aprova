// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes

import { SituacaoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { DocumentoResumoSchema, paraResumo } from './ListarDocumentosDoCliente'

export const ListarParaRevisaoInputSchema = PaginaSchema
export const ListarParaRevisaoOutputSchema = z.object({
	documentos: z.array(DocumentoResumoSchema),
	limite: z.number(),
	offset: z.number(),
})

/** A fila do correspondente contém apenas as negociações atribuídas a ele. */
@injectable()
export class ListarParaRevisao extends Handler<
	typeof ListarParaRevisaoInputSchema,
	typeof ListarParaRevisaoOutputSchema
> {
	readonly name = 'listar_para_revisao'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.ADMIN_GERAL] as const
	readonly inputSchema = ListarParaRevisaoInputSchema
	readonly outputSchema = ListarParaRevisaoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const ids =
			ctx.usuario?.papel === Papel.ADMIN_GERAL
				? undefined
				: await this.negociacoes.findIdsDoCorrespondente(ctx.usuario!.id, ctx.tx)
		const encontrados = await this.documentos.findPorSituacao(
			[SituacaoDocumento.AGUARDANDO_REVISAO],
			input,
			ctx.tx,
			ids,
		)

		return { documentos: encontrados.map(paraResumo), limite: input.limite, offset: input.offset }
	}
}
