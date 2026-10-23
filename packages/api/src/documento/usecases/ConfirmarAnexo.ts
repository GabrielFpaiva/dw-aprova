// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
import { alcancaParaAnexar } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AcessoDocumentoRepository, DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarNoAlcance } from './carregarNoAlcance'
import { verificarArquivoEnviado } from './verificarArquivoEnviado'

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
	readonly auditoria = 'registra'
	/** O correspondente confirma só o documento personalizado, o único que ele anexa (task 89). */
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE, Papel.CORRESPONDENTE] as const
	readonly inputSchema = ConfirmarAnexoInputSchema
	readonly outputSchema = ConfirmarAnexoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly storage: DocumentoStorage,
		private readonly acessos: AcessoDocumentoRepository,
		private readonly preAnalises: PreAnaliseRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		const { documento, contexto } = await carregarNoAlcance(
			this.documentos,
			this.negociacoes,
			this.clientes,
			this.acessos,
			this.preAnalises,
			input.id,
			usuario,
		)

		const anexaEste = usuario.papel !== Papel.CORRESPONDENTE || documento.tipo === TipoDocumento.PERSONALIZADO
		if (!anexaEste || !alcancaParaAnexar(usuario, contexto) || documento.negociacaoId === null)
			throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', { id: input.id })
		const negociacaoId = documento.negociacaoId.value
		await verificarArquivoEnviado(this.storage, documento)

		return this.withTransaction(ctx, async transaction => {
			/**
			 * A negociação travada antes do documento (review da #201): quem pode anexar depende de ela estar
			 * viva, e o encerramento (`AvancarEtapa`) trava a mesma linha. Sem isso, a confirmação lia "viva",
			 * o encerramento entrava, e o documento abria para revisão numa negociação já encerrada. A ordem
			 * negociação → documento é a do `IniciarAnexo`; ninguém trava o documento antes da negociação.
			 */
			await this.negociacoes.findByIdTravada(negociacaoId, transaction)
			const { documento: atual, contexto: contextoAtual } = await carregarNoAlcance(
				this.documentos,
				this.negociacoes,
				this.clientes,
				this.acessos,
				this.preAnalises,
				input.id,
				usuario,
				transaction,
				true,
			)
			if (!alcancaParaAnexar(usuario, contextoAtual))
				throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', { id: input.id })
			/**
			 * O personalizado só se anexa na negociação viva (`negociacaoParaVaga`), e a confirmação confere de
			 * novo, com a linha travada (Codex na #222): o correspondente alcança o documento para sempre, e o
			 * corretor durante o prazo de acesso, então só o `alcancaParaAnexar` deixava entrar para revisão o
			 * envio aberto antes do encerramento.
			 */
			if (atual.tipo === TipoDocumento.PERSONALIZADO && contextoAtual.acessoDoCorretorAte !== null)
				throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO', { id: input.id })

			atual.confirmarEnvio()
			await this.documentos.save(atual, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'documento',
				entidadeId: atual.id.value,
				clienteId: atual.clienteId.value,
				dados: { tipo: atual.tipo, situacao: atual.situacao },
			})

			return { situacao: atual.situacao }
		})
	}
}
