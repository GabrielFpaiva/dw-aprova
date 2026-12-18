// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EsteiraRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { BooleanoSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DefinirEsteiraInputSchema = z.object({ ligada: BooleanoSchema })
export const DefinirEsteiraOutputSchema = z.object({ ligada: z.boolean(), ligadaEm: z.date().nullable() })

/**
 * O botão da gerente que liga e desliga a esteira automática dos leads (08/12/2026). A esteira nasce desligada e liga
 * com o ok do Gabriel, depois de avisar os corretores.
 *
 * Ligar marca a hora: só o lead que nascer depois entra (o que já está na fila não sai sozinho). Desligar não desfaz
 * nada: o envio que está correndo segue até o prazo dele, e daí o lead fica com a gerente; a cobrança do primeiro
 * contato para enquanto estiver desligada.
 */
@injectable()
export class DefinirEsteira extends Handler<
	typeof DefinirEsteiraInputSchema,
	typeof DefinirEsteiraOutputSchema
> {
	readonly name = 'definir_esteira'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = DefinirEsteiraInputSchema
	readonly outputSchema = DefinirEsteiraOutputSchema

	constructor(private readonly esteira: EsteiraRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			await this.esteira.definirChave(input.ligada, ctx.usuario!.id, new Date(), tx)
			const { ligada, ligadaEm } = await this.esteira.regras(tx)
			await this.auditar(tx, ctx, {
				entidade: 'esteira_de_leads',
				entidadeId: ESTEIRA_DE_LEADS_ID,
				clienteId: null,
				dados: { ligada },
			})
			return { ligada, ligadaEm }
		})
	}
}

/** O evento de auditoria pede uuid, e a linha única da esteira tem `id = 1`: o evento aponta este uuid fixo. */
export const ESTEIRA_DE_LEADS_ID = '00000000-0000-4000-8000-000000000002'
