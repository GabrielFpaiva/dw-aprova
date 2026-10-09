// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { ApplicationErrors } from '@documento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoPersonalizadoRepository, DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { negociacaoParaVaga } from './vagaPersonalizada'

export const CancelarPedidoDeDocumentoInputSchema = z.object({ id: z.uuid() })
export const CancelarPedidoDeDocumentoOutputSchema = z.object({ id: z.string() })

/** `foreign_key_violation` do Postgres, que o Drizzle pendura em `cause`. */
const VIOLACAO_DE_FK = '23503'
const ehViolacaoDeFk = (erro: unknown): boolean => {
	for (let atual: unknown = erro; typeof atual === 'object' && atual !== null; ) {
		const { code, cause } = atual as { code?: unknown; cause?: unknown }
		if (code === VIOLACAO_DE_FK) return true
		if (cause === atual) break
		atual = cause
	}
	return false
}

/**
 * Cancela o pedido de documento personalizado feito por engano (task 97, pedida pelo Gabriel em 09/10):
 * quem pediu, ou o Gerente, enquanto **nenhum** documento aponta para a vaga — nem um envio em andamento
 * ou abandonado. A vaga é apagada (sem migration: a tabela não tem "cancelado"), e o pedido some das
 * pendências da B09, da C02, da D05 e da fila do corretor, que leem as vagas. O histórico fica no evento.
 *
 * Trava a negociação, como o `IniciarAnexoPersonalizado` (`negociacaoParaVaga`): cancelar e anexar na
 * mesma vaga ao mesmo tempo se enfileiram, e o segundo vê o que o primeiro fez. A FK de
 * `documento.personalizado_id` é a última linha de defesa: se ainda assim um arquivo chegou, a recusa é a
 * mesma do "já tem arquivo".
 *
 * A vaga de quem o leitor não alcança, e a de negociação encerrada, respondem "não encontrado", como o
 * anexo: não confirmar a um estranho que o pedido existe.
 */
@injectable()
export class CancelarPedidoDeDocumento extends Handler<
	typeof CancelarPedidoDeDocumentoInputSchema,
	typeof CancelarPedidoDeDocumentoOutputSchema
> {
	readonly name = 'cancelar_pedido_de_documento'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = CancelarPedidoDeDocumentoInputSchema
	readonly outputSchema = CancelarPedidoDeDocumentoOutputSchema

	constructor(
		private readonly vagas: DocumentoPersonalizadoRepository,
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const naoEncontrado = () =>
			new BaseError<ApplicationErrors>('DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO', {
				personalizadoId: input.id,
			})

		return this.withTransaction(ctx, async transaction => {
			const pedida = await this.vagas.findById(input.id, transaction)
			if (!pedida) throw naoEncontrado()

			const alcance = await tryCatchAsync(() =>
				negociacaoParaVaga(this.negociacoes, this.clientes, pedida.negociacaoId.value, usuario, transaction),
			)
			if (alcance.error) {
				if ((alcance.error as BaseError).code === 'DOCUMENTO_NAO_ENCONTRADO') throw naoEncontrado()
				throw alcance.error
			}

			// relida com a negociação já travada: um cancelamento que chegou antes já a apagou
			const vaga = await this.vagas.findById(input.id, transaction)
			if (!vaga) throw naoEncontrado()
			if (vaga.criadoPor.value !== usuario.id && usuario.papel !== Papel.GERENTE) {
				throw new BaseError<ApplicationErrors>('PEDIDO_DE_OUTRA_PESSOA', { personalizadoId: input.id })
			}
			if ((await this.documentos.ultimaTentativaDaVaga(vaga.id.value, transaction)) > 0) {
				throw new BaseError<ApplicationErrors>('PEDIDO_COM_ANEXO', { personalizadoId: input.id })
			}

			const apagada = await tryCatchAsync(() => this.vagas.delete(vaga.id.value, transaction))
			if (apagada.error) {
				if (ehViolacaoDeFk(apagada.error)) {
					throw new BaseError<ApplicationErrors>('PEDIDO_COM_ANEXO', { personalizadoId: input.id })
				}
				throw apagada.error
			}

			// o nome e a descrição ficam fora do evento, como no pedido: texto livre pode trazer dado pessoal
			await this.auditar(transaction, ctx, {
				entidade: 'documento_personalizado',
				entidadeId: vaga.id.value,
				clienteId: vaga.clienteId.value,
				dados: { negociacaoId: vaga.negociacaoId.value },
			})
			return { id: vaga.id.value }
		})
	}
}
