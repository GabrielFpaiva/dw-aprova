// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes

import { SituacaoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthenticatedUser } from '@shared/auth'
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
 * A fila do correspondente: o que aguarda revisão nas negociações atribuídas a ele e, sem
 * negociação (onboarding), nos clientes com negociação ativa dele — fase 1B da spec
 * `2026-09-23-hub-sem-admin-design.md` — e nos clientes com a pré-análise aberta dele (task 106.5). Desde a
 * fase 2 a revisão é só do correspondente: o Gerente vê os documentos pelo cliente, não pela fila.
 */
@injectable()
export class ListarParaRevisao extends Handler<
	typeof ListarParaRevisaoInputSchema,
	typeof ListarParaRevisaoOutputSchema
> {
	readonly name = 'listar_para_revisao'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRESPONDENTE] as const
	readonly inputSchema = ListarParaRevisaoInputSchema
	readonly outputSchema = ListarParaRevisaoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly preAnalises: PreAnaliseRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const comNegociacaoAtiva = await this.negociacoes.findClienteIdsComNegociacaoAtiva(
			{ tipo: 'DO_CORRESPONDENTE', correspondenteId: usuario.id },
			ctx.tx,
		)
		const comPreAnalise = (await this.preAnalises.findAbertasDoCorrespondente(usuario.id, ctx.tx)).map(
			pa => pa.clienteId.value,
		)
		const recorte = {
			negociacaoIds: await this.negociacoes.findIdsDoCorrespondente(usuario.id, ctx.tx),
			clienteIdsDoOnboarding: [...new Set([...comNegociacaoAtiva, ...comPreAnalise])],
		}
		const encontrados = await this.documentos.findPorSituacao(
			[SituacaoDocumento.AGUARDANDO_REVISAO],
			input,
			ctx.tx,
			recorte,
		)

		return { documentos: encontrados.map(paraResumo), limite: input.limite, offset: input.offset }
	}
}
