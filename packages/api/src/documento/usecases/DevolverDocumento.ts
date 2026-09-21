// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AcessoDocumentoRepository, DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarNoAlcance } from './carregarNoAlcance'

export const DevolverDocumentoInputSchema = z.object({ id: z.uuid(), motivo: z.string() })
export const DevolverDocumentoOutputSchema = z.object({
	situacao: z.enum(SituacaoDocumento),
	motivo: z.string(),
})

/**
 * O correspondente devolve o documento, com o motivo que vira tarefa para o corretor
 * corrigir. Devolvido é terminal — ver a nota em `Documento`: o reenvio nasce como um
 * documento novo, com a tentativa incrementada, e isso já é responsabilidade de
 * `IniciarAnexo`.
 *
 * A obrigatoriedade do motivo mora só em `Documento.devolver`, não aqui — repetir a
 * validação no usecase criaria duas fontes para a mesma regra.
 */
@injectable()
export class DevolverDocumento extends Handler<
	typeof DevolverDocumentoInputSchema,
	typeof DevolverDocumentoOutputSchema
> {
	readonly name = 'devolver_documento'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.ADMIN_GERAL] as const
	readonly inputSchema = DevolverDocumentoInputSchema
	readonly outputSchema = DevolverDocumentoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly acessos: AcessoDocumentoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const { documento } = await carregarNoAlcance(
				this.documentos,
				this.negociacoes,
				this.clientes,
				this.acessos,
				input.id,
				usuario,
				transaction,
				true,
			)

			documento.devolver(usuario.id, input.motivo)
			await this.documentos.save(documento, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'documento',
				entidadeId: documento.id.value,
				clienteId: documento.clienteId.value,
				dados: {
					tipo: documento.tipo,
					situacao: documento.situacao,
					motivo: documento.motivoDevolucao as string,
				},
			})

			return { situacao: documento.situacao, motivo: documento.motivoDevolucao as string }
		})
	}
}
