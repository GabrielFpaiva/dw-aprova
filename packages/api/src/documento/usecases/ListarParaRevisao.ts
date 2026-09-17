import { SituacaoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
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

/**
 * A fila global do correspondente: documentos em `AGUARDANDO_REVISAO`, de qualquer
 * negociação.
 *
 * Global, e não filtrada por "atribuído a mim": a `C03` é a fila de trabalho de quem revisa,
 * não uma caixa de entrada por pessoa — o mesmo motivo de `findPorSituacao` não receber
 * escopo nenhum.
 */
@injectable()
export class ListarParaRevisao extends Handler<
	typeof ListarParaRevisaoInputSchema,
	typeof ListarParaRevisaoOutputSchema
> {
	readonly name = 'listar_para_revisao'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.ADMIN_GERAL] as const
	readonly inputSchema = ListarParaRevisaoInputSchema
	readonly outputSchema = ListarParaRevisaoOutputSchema

	constructor(private readonly documentos: DocumentoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const encontrados = await this.documentos.findPorSituacao(
			[SituacaoDocumento.AGUARDANDO_REVISAO],
			input,
			ctx.tx,
		)

		return { documentos: encontrados.map(paraResumo), limite: input.limite, offset: input.offset }
	}
}
