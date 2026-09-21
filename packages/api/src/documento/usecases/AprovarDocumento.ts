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

export const AprovarDocumentoInputSchema = z.object({ id: z.uuid() })
export const AprovarDocumentoOutputSchema = z.object({ situacao: z.enum(SituacaoDocumento) })

/**
 * O correspondente aprova o documento que o corretor anexou.
 *
 * Curto de propósito: `carregarNoAlcance` já resolve o alcance e barra quem está fora dele
 * com `DOCUMENTO_NAO_ENCONTRADO`, e a máquina de estados mora inteira em `Documento.aprovar`
 * — inclusive o `TRANSICAO_DE_DOCUMENTO_INVALIDA` de um documento ainda `ENVIANDO`. Que o
 * corretor não revise o próprio anexo não é regra daqui: `papeis` já barra antes de chegar
 * em `handle`, com `NAO_AUTORIZADO`.
 */
@injectable()
export class AprovarDocumento extends Handler<
	typeof AprovarDocumentoInputSchema,
	typeof AprovarDocumentoOutputSchema
> {
	readonly name = 'aprovar_documento'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.ADMIN_GERAL] as const
	readonly inputSchema = AprovarDocumentoInputSchema
	readonly outputSchema = AprovarDocumentoOutputSchema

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

		/**
		 * Sem chamada a storage nem a outro serviço aqui dentro — carrega, muda o estado na
		 * entidade e salva. A transação cobre exatamente isso, nada além.
		 */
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

			documento.aprovar(usuario.id)
			await this.documentos.save(documento, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'documento',
				entidadeId: documento.id.value,
				clienteId: documento.clienteId.value,
				dados: { tipo: documento.tipo, situacao: documento.situacao },
			})

			return { situacao: documento.situacao }
		})
	}
}
