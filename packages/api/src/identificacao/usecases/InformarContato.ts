// packages/api/src/identificacao/usecases/InformarContato.ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EnvioDeCodigo } from '@identificacao/envio'
import type { ApplicationErrors } from '@identificacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DesafioRepository } from '@identificacao/repositories'
import { EmailSchema } from '@shared/objects/Email'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { CodigoEnviadoSchema, entregarCodigo, prepararEnvioDoCodigo } from './enviarCodigoDoDesafio'

export const InformarContatoInputSchema = z.object({ desafioId: z.uuid(), email: EmailSchema })

/**
 * O e-mail do CPF desconhecido (rota 2). Só ele aceita contato do chamador: o desafio de CPF conhecido recusa
 * (`DESAFIO_INVALIDO`), porque o código nunca vai para um contato que quem digitou o CPF escolheu.
 */
@injectable()
export class InformarContato extends Handler<typeof InformarContatoInputSchema, typeof CodigoEnviadoSchema> {
	readonly name = 'informar_contato'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = InformarContatoInputSchema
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
			desafio.informarContato(input.email, agora)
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
