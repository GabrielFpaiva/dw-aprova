// packages/api/src/identificacao/usecases/ReenviarCodigo.ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EnvioDeCodigo } from '@identificacao/envio'
import type { ApplicationErrors } from '@identificacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DesafioRepository } from '@identificacao/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { CodigoEnviadoSchema, entregarCodigo, prepararEnvioDoCodigo } from './enviarCodigoDoDesafio'

export const ReenviarCodigoInputSchema = z.object({ desafioId: z.uuid() })

/**
 * Código novo no mesmo desafio e ao mesmo destino (rota 4). O anterior deixa de valer; conta nos 3 por hora.
 *
 * Auditoria: o `Handler` não tem opção "não registra" (só `registra` e `somente-leitura`), então o envio deixa um
 * evento sem `clienteId` (o desconhecido ainda não existe). Nunca o e-mail, o código ou o CPF.
 */
@injectable()
export class ReenviarCodigo extends Handler<typeof ReenviarCodigoInputSchema, typeof CodigoEnviadoSchema> {
	readonly name = 'reenviar_codigo'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = ReenviarCodigoInputSchema
	readonly outputSchema = CodigoEnviadoSchema

	constructor(
		private readonly desafios: DesafioRepository,
		private readonly envio: EnvioDeCodigo,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = new Date()
		const { resposta, entrega } = await this.withTransaction(ctx, async tx => {
			const desafio = await this.desafios.findByIdForUpdate(input.desafioId, tx)
			if (!desafio) throw new BaseError<ApplicationErrors>('DESAFIO_INVALIDO')
			const preparado = await prepararEnvioDoCodigo(desafio, this.desafios, agora, tx)
			await this.auditar(tx, ctx, {
				entidade: 'desafio_de_identificacao',
				entidadeId: desafio.id.value,
				clienteId: null,
				dados: { desafioId: desafio.id.value, canal: desafio.canal },
			})
			return preparado
		})
		await entregarCodigo(this.envio, entrega)
		return resposta
	}
}
