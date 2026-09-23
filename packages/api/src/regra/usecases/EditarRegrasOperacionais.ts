// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RegrasOperacionais } from '@regra/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { REGRA_OPERACIONAL_ID } from '../entities'
import type { ApplicationErrors } from '../errors'
import { PrazosSchema, paraTela, RegrasOperacionaisSchema } from './VerRegrasOperacionais'

export const EditarRegrasOperacionaisInputSchema = PrazosSchema.extend({
	/** A `atualizadaEm` que a tela leu; nula se leu os padrões. É o que detecta o Salvar atrasado. */
	atualizadaEm: z.coerce.date().nullable(),
})

/**
 * O "Salvar" da `G05`. Só o administrador geral, e cada mudança vai para a auditoria com o antes e
 * o depois dos prazos que mudaram. Vale daqui para frente: os prazos são limiares de detecção,
 * lidos a cada rodada — o que já foi sinalizado continua sinalizado.
 */
@injectable()
export class EditarRegrasOperacionais extends Handler<
	typeof EditarRegrasOperacionaisInputSchema,
	typeof RegrasOperacionaisSchema
> {
	readonly name = 'editar_regras_operacionais'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.ADMIN_GERAL]
	readonly inputSchema = EditarRegrasOperacionaisInputSchema
	readonly outputSchema = RegrasOperacionaisSchema

	constructor(private readonly regras: RegrasOperacionais) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const { atualizadaEm: lida, ...novos } = input
		const usuario = ctx.usuario!

		return this.withTransaction(ctx, async tx => {
			const { regra } = await this.regras.buscar(tx, true)
			const criar = regra.atualizadaEm === null
			if ((regra.atualizadaEm?.getTime() ?? null) !== (lida?.getTime() ?? null)) {
				throw new BaseError<ApplicationErrors>('REGRAS_ALTERADAS_POR_OUTRO')
			}

			const mudanca = regra.alterar(novos, usuario.id, new Date())
			const gravou = await this.regras.salvar(regra, criar, tx)
			if (!gravou) throw new BaseError<ApplicationErrors>('REGRAS_ALTERADAS_POR_OUTRO')

			await this.auditar(tx, ctx, {
				entidade: 'regra_operacional',
				entidadeId: REGRA_OPERACIONAL_ID,
				clienteId: null,
				dados: mudanca,
			})
			const { atualizadaPorNome } = await this.regras.buscar(tx)
			return paraTela(regra, atualizadaPorNome)
		})
	}
}
