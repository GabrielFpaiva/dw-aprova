import { PreferenciaAndar } from '@estoque/enums'
import { EtapaNegociacao } from '@negociacao/enums'
import { escopoDeNegociacoes } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarNegociacoesInputSchema = PaginaSchema
export const ListarNegociacoesOutputSchema = z.object({
	negociacoes: z.array(
		z.object({
			id: z.string(),
			clienteId: z.string(),
			/** O prédio e a preferência de andar (task 93); a unidade, só a negociação de antes. */
			empreendimentoId: z.string().nullable(),
			preferenciaAndar: z.enum(PreferenciaAndar).nullable(),
			unidadeId: z.string().nullable(),
			corretorId: z.string(),
			correspondenteId: z.string().nullable(),
			etapa: z.enum(EtapaNegociacao),
		}),
	),
})

/** A lista da tela 28. O corretor vê as suas, o correspondente as atribuídas, o Gerente todas. */
@injectable()
export class ListarNegociacoes extends Handler<
	typeof ListarNegociacoesInputSchema,
	typeof ListarNegociacoesOutputSchema
> {
	readonly name = 'listar_negociacoes'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = ListarNegociacoesInputSchema
	readonly outputSchema = ListarNegociacoesOutputSchema

	constructor(private readonly negociacoes: NegociacaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const escopo = escopoDeNegociacoes(ctx.usuario as AuthenticatedUser)
		const encontradas = await this.negociacoes.findMany(escopo, input, ctx.tx)

		return {
			negociacoes: encontradas.map(negociacao => ({
				id: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				...negociacao.alvo,
				corretorId: negociacao.corretorId.value,
				correspondenteId: negociacao.correspondenteId?.value ?? null,
				etapa: negociacao.etapa,
			})),
		}
	}
}
