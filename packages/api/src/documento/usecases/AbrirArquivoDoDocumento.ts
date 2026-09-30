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
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { StorageErrors } from '@shared/storage'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarNoAlcance } from './carregarNoAlcance'

export const AbrirArquivoDoDocumentoInputSchema = z.object({ id: z.uuid() })

export const AbrirArquivoDoDocumentoOutputSchema = z.object({
	bytes: z.instanceof(Uint8Array),
	nomeArquivo: z.string(),
	contentType: z.string(),
})

/**
 * O visualizador da C03 (e, depois, da B09): o arquivo como foi enviado, para ler na tela.
 *
 * Diferente de `BaixarDocumento`, não carimba e não pede finalidade — é leitura dentro do Hub,
 * não o arquivo saindo para a Caixa. Por isso registra `ABERTURA`, não `DOWNLOAD`, e é o registro
 * de abertura da tela: a C03 não chama mais `GET /documentos/:id` à parte.
 *
 * A ordem é a do download, pelos mesmos motivos: autoriza, busca os bytes fora de transação (é
 * rede), e só então registra — uma falha do storage não deixa na auditoria uma abertura que não
 * aconteceu.
 */
@injectable()
export class AbrirArquivoDoDocumento extends Handler<
	typeof AbrirArquivoDoDocumentoInputSchema,
	typeof AbrirArquivoDoDocumentoOutputSchema
> {
	readonly name = 'abrir_arquivo_do_documento'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = AbrirArquivoDoDocumentoInputSchema
	readonly outputSchema = AbrirArquivoDoDocumentoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly eventos: EventoDocumentoRepository,
		private readonly storage: DocumentoStorage,
		private readonly acessos: AcessoDocumentoRepository,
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
			input.id,
			usuario,
			ctx.tx,
		)
		if (!motivo.alcanca) {
			throw new BaseError<ApplicationErrors>('ACESSO_AO_DOCUMENTO_EXPIRADO', { id: input.id })
		}

		const resultado = await tryCatchAsync(() => this.storage.baixar(documento.chave))
		if (resultado.data === null) {
			const erro = resultado.error
			if (erro instanceof BaseError && (erro as BaseError<StorageErrors>).code === 'ARQUIVO_NAO_ENCONTRADO') {
				throw new BaseError<ApplicationErrors>('ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO', {
					id: documento.id.value,
				})
			}
			throw erro
		}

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

		// Mesmo cast do `BaixarDocumento`: o genérico do `Handler` não fecha sozinho com `Uint8Array`.
		return {
			bytes: resultado.data.bytes,
			nomeArquivo: documento.nomeArquivo,
			contentType: resultado.data.contentType,
		} as this['output']
	}
}
