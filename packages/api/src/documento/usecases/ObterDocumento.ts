// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { AcaoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import {
	AcessoDocumentoRepository,
	DocumentoRepository,
	EventoDocumentoRepository,
} from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarNoAlcance } from './carregarNoAlcance'
import { DocumentoResumoSchema, paraResumo } from './ListarDocumentosDoCliente'

export const ObterDocumentoInputSchema = z.object({ id: z.uuid() })
export const ObterDocumentoOutputSchema = DocumentoResumoSchema

/**
 * O detalhe da B09/C03: um documento, com quem ainda alcança já resolvido por
 * `carregarNoAlcance`.
 *
 * `PRAZO_EXPIRADO` chega inteiro de lá e só aqui vira erro — só aqui existe abertura de
 * verdade. `ACESSO_AO_DOCUMENTO_EXPIRADO`, e não `NAO_AUTORIZADO`: a B09 mostra "acesso
 * expirou em 01/09 · Pedir ao Gerente", uma tela com saída, não um 403 seco.
 *
 * "Toda abertura e todo download vão para a auditoria" — o evento só é gravado depois do
 * `alcanca`, porque uma tentativa negada não é uma abertura.
 */
@injectable()
export class ObterDocumento extends Handler<
	typeof ObterDocumentoInputSchema,
	typeof ObterDocumentoOutputSchema
> {
	readonly name = 'obter_documento'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = ObterDocumentoInputSchema
	readonly outputSchema = ObterDocumentoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly eventos: EventoDocumentoRepository,
		private readonly acessos: AcessoDocumentoRepository,
		private readonly preAnalises: PreAnaliseRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		const { documento, motivo } = await carregarNoAlcance(
			this.documentos,
			this.negociacoes,
			this.clientes,
			this.acessos,
			this.preAnalises,
			input.id,
			usuario,
			ctx.tx,
		)

		if (!motivo.alcanca) {
			throw new BaseError<ApplicationErrors>('ACESSO_AO_DOCUMENTO_EXPIRADO', { id: input.id })
		}

		// A abertura continua em `evento_documento`, que a B09 e a C03 leem; o evento de auditoria
		// vai na mesma transação curta.
		await this.withTransaction(ctx, async transaction => {
			await this.eventos.registrar(
				{
					documentoId: documento.id.value,
					usuarioId: usuario.id,
					acao: AcaoDocumento.ABERTURA,
					finalidade: null,
					descricao: null,
				},
				transaction,
			)
			await this.auditar(transaction, ctx, {
				entidade: 'documento',
				entidadeId: documento.id.value,
				clienteId: documento.clienteId.value,
				dados: { tipo: documento.tipo },
			})
		})

		return paraResumo(documento)
	}
}
