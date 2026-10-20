// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeiturasDaPreAprovacao } from '@jornada/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarPreAprovacoesInputSchema = z.object({})
export const ListarPreAprovacoesOutputSchema = z.object({
	itens: z.array(
		z.object({
			clienteId: z.string(),
			nome: z.string().nullable(),
			enviadaEm: z.date(),
			aguardando: z.number(),
			semCorretor: z.boolean(),
			leadId: z.string().nullable(),
		}),
	),
})

/**
 * A fila das pré-aprovações (task 29, frente 4): o corretor vê a carteira dele; o Gerente vê todas, inclusive as do
 * cliente sem corretor, que só ele resolve atribuindo um (J1).
 */
@injectable()
export class ListarPreAprovacoes extends Handler<
	typeof ListarPreAprovacoesInputSchema,
	typeof ListarPreAprovacoesOutputSchema
> {
	readonly name = 'listar_pre_aprovacoes'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = ListarPreAprovacoesInputSchema
	readonly outputSchema = ListarPreAprovacoesOutputSchema

	constructor(private readonly leituras: LeiturasDaPreAprovacao) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		return { itens: await this.leituras.fila(usuario.papel === Papel.GERENTE ? null : usuario.id) }
	}
}
