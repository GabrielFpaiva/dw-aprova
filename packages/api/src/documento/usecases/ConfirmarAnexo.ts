// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AcessoDocumentoRepository, DocumentoRepository } from '@documento/repositories'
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

export const ConfirmarAnexoInputSchema = z.object({ id: z.uuid() })
export const ConfirmarAnexoOutputSchema = z.object({ situacao: z.enum(SituacaoDocumento) })

/**
 * Segundo dos dois passos do anexo, e por que são dois: o arquivo vai direto ao storage, sem
 * passar pela API — `IniciarAnexo` só grava a linha em `ENVIANDO` e devolve a URL assinada de
 * envio. Quando o Hub confirma que o upload terminou, aqui é onde se confere que o objeto
 * está mesmo lá antes de abrir o documento para revisão.
 *
 * Uma linha presa em `ENVIANDO` é upload que o navegador não terminou — a mesma janela que o
 * `AceitarConvite` documenta para convite, e menos danosa aqui: o corretor tenta de novo.
 */
@injectable()
export class ConfirmarAnexo extends Handler<
	typeof ConfirmarAnexoInputSchema,
	typeof ConfirmarAnexoOutputSchema
> {
	readonly name = 'confirmar_anexo'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = ConfirmarAnexoInputSchema
	readonly outputSchema = ConfirmarAnexoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly storage: DocumentoStorage,
		private readonly acessos: AcessoDocumentoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		/**
		 * `carregarNoAlcance` e a sondagem do storage ficam fora da transação, de propósito:
		 * a primeira é só leitura, e a segunda é uma chamada HTTP ao Supabase Storage — presa
		 * a uma transação, ela mantém uma conexão do Postgres reservada pela duração de uma
		 * rede externa. Se o storage soluçar, o pool esvazia e derruba endpoint que não tem
		 * nada a ver com anexo. Uma sondagem que falha não deveria escrever nada de qualquer
		 * jeito, então tirar isso da transação não muda o resultado — só o quanto tempo a
		 * conexão fica presa esperando.
		 *
		 * `motivo` não interessa aqui: `carregarNoAlcance` já lança em `FORA_DE_ESCOPO`, e
		 * `PRAZO_EXPIRADO` não se aplica — quem confirma é a mesma sessão que acabou de
		 * chamar `IniciarAnexo` com a negociação aberta, não um acesso posterior.
		 */
		const { documento } = await carregarNoAlcance(
			this.documentos,
			this.negociacoes,
			this.clientes,
			this.acessos,
			input.id,
			usuario,
		)

		const resultado = await tryCatchAsync(() => this.storage.signedDownloadUrl(documento.chave, 60))

		/**
		 * Narrow por `data`, não por `error`: o discriminante `null` de `TryCatchResult`
		 * fica no lado de `data` no caminho feliz, e `error: unknown` não é literal o
		 * bastante para o TypeScript eliminar o outro ramo checando o `error`.
		 */
		if (resultado.data === null) {
			const erro = resultado.error
			if (erro instanceof BaseError && (erro as BaseError<StorageErrors>).code === 'ARQUIVO_NAO_ENCONTRADO') {
				throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENVIADO', { id: documento.id.value })
			}
			throw erro
		}

		return this.withTransaction(ctx, async transaction => {
			/**
			 * Recarrega dentro da transação: o documento acima foi lido fora dela, e a sondagem
			 * do storage pode ter levado tempo — reler evita gravar em cima de um estado que já
			 * mudou entre a sondagem e o commit.
			 */
			const atual = await this.documentos.findById(documento.id.value, transaction)
			if (!atual) {
				throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', { id: documento.id.value })
			}

			atual.confirmarEnvio()
			await this.documentos.save(atual, transaction)

			return { situacao: atual.situacao }
		})
	}
}
