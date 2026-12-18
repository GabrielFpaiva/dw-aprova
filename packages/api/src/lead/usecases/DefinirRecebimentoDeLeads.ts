import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EsteiraRepository } from '@lead/repositories'
import type { AuthErrors } from '@shared/auth'
import { Papel } from '@shared/auth'
import { BooleanoSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DefinirRecebimentoDeLeadsInputSchema = z.object({
	/** A pessoa, pelo caminho (`/esteira/rodizio/:id`). */
	id: z.uuid(),
	recebeLeads: BooleanoSchema,
})

export const DefinirRecebimentoDeLeadsOutputSchema = z.object({ id: z.string(), recebeLeads: z.boolean() })

/**
 * Liga e desliga alguém do rodízio da esteira automática (08/12/2026): só os "disponíveis" recebem lead. O corretor
 * mexe na própria chave; a gerente, na de qualquer corretor ou gerente ativo — inclusive a dela, que entra no rodízio
 * se quiser.
 *
 * Desligar não tira o envio que já chegou: ele vale até o prazo, e o corretor ainda aceita ou recusa. Só não chega
 * outro.
 */
@injectable()
export class DefinirRecebimentoDeLeads extends Handler<
	typeof DefinirRecebimentoDeLeadsInputSchema,
	typeof DefinirRecebimentoDeLeadsOutputSchema
> {
	readonly name = 'definir_recebimento_de_leads'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = DefinirRecebimentoDeLeadsInputSchema
	readonly outputSchema = DefinirRecebimentoDeLeadsOutputSchema

	constructor(private readonly esteira: EsteiraRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const quem = ctx.usuario!
		if (quem.papel !== Papel.GERENTE && quem.id !== input.id) {
			throw new BaseError<AuthErrors>('NAO_AUTORIZADO', { usecase: this.name })
		}
		return this.withTransaction(ctx, async tx => {
			const alvo = await this.esteira.pessoaDoRodizioTravada(input.id, tx)
			if (!alvo) throw new BaseError<ApplicationErrors>('PESSOA_FORA_DO_RODIZIO')
			await this.esteira.definirRecebimento(alvo.id, input.recebeLeads, tx)
			await this.auditar(tx, ctx, {
				entidade: 'usuario',
				entidadeId: alvo.id,
				clienteId: null,
				dados: { recebeLeads: input.recebeLeads },
			})
			return { id: alvo.id, recebeLeads: input.recebeLeads }
		})
	}
}
