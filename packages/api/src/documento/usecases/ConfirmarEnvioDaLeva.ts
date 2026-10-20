import type { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import type { ApplicationErrors as NegociacaoErrors } from '@negociacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthErrors } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { verificarArquivoEnviado } from './verificarArquivoEnviado'

export const ConfirmarEnvioDaLevaInputSchema = z.object({ id: z.uuid() })
export const ConfirmarEnvioDaLevaOutputSchema = z.object({ situacao: z.enum(SituacaoDocumento) })

/** Só o documento que o próprio cliente começou pelo app, numa negociação. O resto responde como inexistente. */
function daLevaDoCliente(
	documento: Documento | null,
	clienteId: string,
): { documento: Documento; negociacaoId: string } {
	if (
		!documento ||
		documento.clienteId.value !== clienteId ||
		documento.origem !== OrigemDocumento.APP ||
		documento.negociacaoId === null
	)
		throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO')
	return { documento, negociacaoId: documento.negociacaoId.value }
}

/**
 * O envio que o anexo do Hub (outro arquivo na mesma vaga) ou o recolhimento abandonou não abre para revisão: o app
 * manda enviar de novo (I2 da revisão do plano). Responder 200 com `ABANDONADO` faria o app dar o envio por feito.
 */
function exigirNaoAbandonado(documento: Documento): void {
	if (documento.situacao === SituacaoDocumento.ABANDONADO)
		throw new BaseError<ApplicationErrors>('ENVIO_ABANDONADO', { id: documento.id.value })
}

/**
 * Segundo passo do envio do app (task 31): confere o arquivo no storage, como o `ConfirmarAnexo`, e abre o documento
 * para revisão. A negociação é travada antes do documento e precisa estar viva (Review Focus 2): o encerramento trava
 * a mesma linha. O aviso ao revisor sai da regra `documentoParaRevisar`, pela ação auditada.
 *
 * A repetição (o app que perdeu a resposta e confirma de novo) devolve a situação de agora, marcada `retomada`, sem
 * novo aviso.
 */
@injectable()
export class ConfirmarEnvioDaLeva extends Handler<
	typeof ConfirmarEnvioDaLevaInputSchema,
	typeof ConfirmarEnvioDaLevaOutputSchema
> {
	readonly name = 'confirmar_documento_da_leva'
	readonly auditoria = 'registra'
	/** Público no sentido de não exigir conta: quem chega aqui traz o token curto do app. */
	override readonly publico = true
	readonly inputSchema = ConfirmarEnvioDaLevaInputSchema
	readonly outputSchema = ConfirmarEnvioDaLevaOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const clienteId = ctx.clienteId
		const { documento, negociacaoId } = daLevaDoCliente(
			await this.documentos.findById(input.id, ctx.tx),
			clienteId,
		)
		exigirNaoAbandonado(documento)
		// fora da transação: ler os metadados do storage é rede
		await verificarArquivoEnviado(this.storage, documento)

		return this.withTransaction(ctx, async tx => {
			const negociacao = await this.negociacoes.findByIdTravada(negociacaoId, tx)
			if (!negociacao?.estaAtiva) throw new BaseError<NegociacaoErrors>('NEGOCIACAO_NAO_ENCONTRADA')
			const { documento: atual } = daLevaDoCliente(
				await this.documentos.findByIdForUpdate(input.id, tx),
				clienteId,
			)
			// relido com a trava: o anexo do Hub pode ter abandonado o envio entre a leitura de cima e aqui
			exigirNaoAbandonado(atual)
			const confirmaAgora = atual.situacao === SituacaoDocumento.ENVIANDO
			if (confirmaAgora) {
				atual.confirmarEnvio()
				await this.documentos.save(atual, tx)
			}
			await this.auditar(tx, ctx, {
				entidade: 'documento',
				entidadeId: atual.id.value,
				clienteId,
				dados: { tipo: atual.tipo, situacao: atual.situacao, retomada: !confirmaAgora },
			})
			return { situacao: atual.situacao }
		})
	}
}
